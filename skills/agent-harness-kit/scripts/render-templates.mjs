#!/usr/bin/env node

import { lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizeAgentModelAssignment } from './lib/agent-model-assignment.mjs';
import { inspectRepository } from './inspect-repo.mjs';
import { buildRenderContext, parseRequiredPlaceholders, renderTemplate } from './lib/template-engine.mjs';

const USAGE = 'Usage: node scripts/render-templates.mjs --repo <path> --plan <path> --out <path> [--json]';
const APPROVED_TEMPLATE_ROOTS = ['templates/base/', 'templates/providers/'];

async function getPathKind(targetPath) {
  try {
    const stats = await lstat(targetPath);
    if (stats.isDirectory()) return 'directory';
    if (stats.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function normalizeRelativePath(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string.`);
  const normalized = value.replace(/\\/g, '/').replace(/^\.\//, '');
  if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('/') || normalized === '.' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new Error(`Unsafe ${label}: ${value}`);
  }
  return normalized;
}

function parseCliArgs(argv) {
  const args = { json: false, out: null, plan: null, repo: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (['--out', '--plan', '--repo'].includes(value)) {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) throw new Error(`Missing required ${value} <value> argument.`);
      args[value.slice(2)] = nextValue;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }
  if (!args.repo) throw new Error('Missing required --repo <path> argument.');
  if (!args.plan) throw new Error('Missing required --plan <path> argument.');
  if (!args.out) throw new Error('Missing required --out <path> argument.');
  return args;
}

function validatePlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('Plan must be a JSON object.');
  if (plan.plan_status === 'blocked') throw new Error('Blocked plans cannot be rendered. Resolve every pending decision first.');
  if (plan.plan_status !== undefined && plan.plan_status !== 'ready') throw new Error(`Unsupported plan_status: ${plan.plan_status}`);
  if (typeof plan.mode !== 'string' || plan.mode.trim() === '') throw new Error('Plan must include a string mode.');
  if (!Array.isArray(plan.actions)) throw new Error('Plan must include an actions array.');
  if (!plan.configuration?.architecture_context && plan.architecture_context_status !== 'legacy_absent') {
    throw new Error('Ready plans require approved architecture_context or explicit legacy_absent compatibility status.');
  }
  if (plan.agent_model_assignment !== undefined) {
    plan.agent_model_assignment = normalizeAgentModelAssignment(plan.agent_model_assignment, {
      agentRoles: plan.generated_agents,
      provider: plan.provider,
    });
  }
}

function validateTemplatePath(templatePath) {
  const normalized = normalizeRelativePath(templatePath, 'template path');
  if (!normalized.endsWith('.tmpl') || !APPROVED_TEMPLATE_ROOTS.some((root) => normalized.startsWith(root))) {
    throw new Error(`Unsafe template path: ${templatePath}`);
  }
  return normalized;
}

function isInsideDirectory(directoryPath, targetPath) {
  const relativePath = relative(directoryPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && relativePath !== '..');
}

function createReport(plan, outPath) {
  return {
    mode: 'render',
    out: outPath,
    plan_mode: plan.mode,
    provider: plan.provider ?? null,
    repo_type: plan.repo_type ?? null,
    rendered: [],
    not_rendered: [],
    summary: { rendered: 0, not_rendered: 0 },
    variant: plan.variant ?? null,
    warnings: [],
  };
}

async function loadPlan(planPath) {
  let parsed;
  try {
    parsed = JSON.parse(await readFile(planPath, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Plan file is not valid JSON: ${planPath}`);
    if (error?.code === 'ENOENT') throw new Error(`Plan file does not exist: ${planPath}`);
    throw error;
  }
  validatePlan(parsed);
  return parsed;
}

async function prepareOutputs({ actions, context, outPath, packageRoot, repoPath, requiredPlaceholders, report }) {
  const prepared = [];
  const seenOutputs = new Set();

  for (const action of actions) {
    if (!action || typeof action !== 'object' || Array.isArray(action)) throw new Error('Plan actions must be JSON objects.');
    const relativePath = normalizeRelativePath(action.path, 'planned target path');
    if (action.type !== 'create' && action.type !== 'update') {
      report.not_rendered.push({ path: relativePath, reason: action.reason ?? `action_${action.type ?? 'unknown'}_not_rendered` });
      continue;
    }
    if (action.generator) {
      report.not_rendered.push({ path: relativePath, reason: 'generator_not_rendered' });
      continue;
    }
    if (!action.template) {
      report.not_rendered.push({ path: relativePath, reason: action.reason ?? 'missing_template' });
      continue;
    }

    const templatePath = validateTemplatePath(action.template);
    const templateFilePath = resolve(packageRoot, templatePath);
    if (!isInsideDirectory(packageRoot, templateFilePath)) throw new Error(`Unsafe template path: ${action.template}`);
    if ((await getPathKind(templateFilePath)) !== 'file') throw new Error(`Template file does not exist: ${templatePath}`);

    const outputPath = resolve(outPath, relativePath);
    const finalTargetPath = resolve(repoPath, relativePath);
    if (!isInsideDirectory(outPath, outputPath)) throw new Error(`Unsafe output path for ${relativePath}`);
    if (outputPath === finalTargetPath) throw new Error(`Output path collides with final target path: ${relativePath}`);
    if (seenOutputs.has(outputPath)) throw new Error(`Duplicate render target path: ${relativePath}`);
    seenOutputs.add(outputPath);

    const existingKind = await getPathKind(outputPath);
    if (existingKind !== null) throw new Error(`Refusing to overwrite existing output path: ${outputPath}`);

    const templateText = await readFile(templateFilePath, 'utf8');
    prepared.push({
      outputPath,
      path: relativePath,
      renderedText: renderTemplate({ context, requiredPlaceholders, templatePath, templateText }),
      template: templatePath,
    });
  }

  report.not_rendered.sort((left, right) => left.path.localeCompare(right.path));
  return prepared.sort((left, right) => left.path.localeCompare(right.path));
}

async function writePreparedOutputs(prepared) {
  for (const entry of prepared) {
    await mkdir(dirname(entry.outputPath), { recursive: true });
    const tempPath = `${entry.outputPath}.tmp-${process.pid}`;
    await writeFile(tempPath, entry.renderedText);
    await rename(tempPath, entry.outputPath);
  }
}

function formatReport(report) {
  const lines = [
    `Rendered ${report.summary.rendered} file(s) to ${report.out}`,
    `Skipped ${report.summary.not_rendered} plan action(s).`,
  ];
  for (const entry of report.rendered) lines.push(`  rendered ${entry.path}`);
  for (const entry of report.not_rendered) lines.push(`  not rendered ${entry.path}: ${entry.reason}`);
  return lines.join('\n');
}

export async function renderPlan({ outPath, plan, repoPath }) {
  validatePlan(plan);
  const packageRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const report = createReport(plan, outPath);
  const contractPath = resolve(packageRoot, 'templates/PLACEHOLDER_CONTRACT.md');
  const requiredPlaceholders = parseRequiredPlaceholders(await readFile(contractPath, 'utf8'));
  const inspection = await inspectRepository(repoPath);
  const context = buildRenderContext({ inspection, plan, repoPath });
  const prepared = await prepareOutputs({ actions: plan.actions, context, outPath, packageRoot, repoPath, requiredPlaceholders, report });
  await mkdir(outPath, { recursive: true });
  await writePreparedOutputs(prepared);

  report.rendered = prepared.map((entry) => ({ path: entry.path, template: entry.template, output: entry.outputPath }));
  report.summary = { rendered: report.rendered.length, not_rendered: report.not_rendered.length };
  return report;
}

export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const repoPath = resolve(args.repo);
  const outPath = resolve(args.out);
  const planPath = resolve(args.plan);

  if ((await getPathKind(repoPath)) !== 'directory') {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }

  const outKind = await getPathKind(outPath);
  if (outKind && outKind !== 'directory') {
    console.error(`Output path is not a directory: ${outPath}`);
    process.exitCode = 1;
    return;
  }

  let report;
  try {
    const plan = await loadPlan(planPath);
    report = await renderPlan({ outPath, plan, repoPath });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  process.stdout.write(args.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatReport(report)}\n`);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
