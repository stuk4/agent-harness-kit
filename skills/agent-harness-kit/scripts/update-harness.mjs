#!/usr/bin/env node

import { lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { applyHarness } from './apply-harness.mjs';
import { normalizeAgentModelAssignment } from './lib/agent-model-assignment.mjs';
import { OPENCODE_LSP_CONFIG_PATH, OPENCODE_LSP_CONFIG_TEMPLATE_PATH } from './lib/opencode-config.mjs';
import { createInstallPlan } from './plan-install.mjs';
import { renderPlan } from './render-templates.mjs';
import { validateHarness } from './validate-harness.mjs';

const USAGE = 'Usage: node scripts/update-harness.mjs --repo <path> [--add-skill <name> ...] [--agent-model-assignment <path>] [--mode dry-run|apply] [--json]';
const MANIFEST_PATH = '.agent-harness/manifest.json';
const SKILL_REGISTRY_PATH = '.agents/skill-registry.md';
const SKILL_REGISTRY_ROW_PATTERN = /^\|\s*`([^`]+)`\s*\|\s*((?:\\\||[^|])*)\|\s*((?:\\\||[^|])*)\|\s*`([^`]+)`\s*\|$/;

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

function normalizeString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function normalizeBoolean(value, label) {
  if (typeof value !== 'boolean') throw new Error(`${label} must be a boolean.`);
  return value;
}

function normalizeInstalledSkills(value, label) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`);
  const skills = value.map((skill, index) => normalizeString(skill, `${label}[${index}]`));
  return [...new Set(skills)].sort((left, right) => left.localeCompare(right));
}

function hasManagedOpenCodeLspConfig(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) return false;
  const entry = files[OPENCODE_LSP_CONFIG_PATH];
  return Boolean(entry && typeof entry === 'object' && !Array.isArray(entry) && entry.template === OPENCODE_LSP_CONFIG_TEMPLATE_PATH);
}

function normalizeSkillRegistryCell(value) {
  return value.replace(/\\\|/g, '|').trim();
}

function parseSkillRegistry(source) {
  const skills = [];
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(SKILL_REGISTRY_ROW_PATTERN);
    if (!match) continue;
    skills.push({
      description: normalizeSkillRegistryCell(match[2]),
      name: normalizeSkillRegistryCell(match[1]),
      path: normalizeSkillRegistryCell(match[4]),
      scope: normalizeSkillRegistryCell(match[3]),
    });
  }

  return skills
    .sort((left, right) => left.name.localeCompare(right.name))
    .filter((entry, index, entries) => index === 0 || entry.name !== entries[index - 1].name);
}

async function loadSkillRegistry(repoPath) {
  const registryAbsolutePath = join(repoPath, SKILL_REGISTRY_PATH);
  const registryKind = await getPathKind(registryAbsolutePath);

  if (registryKind === null) {
    return { entries: [], path: SKILL_REGISTRY_PATH, status: 'missing' };
  }
  if (registryKind !== 'file') {
    return { entries: [], path: SKILL_REGISTRY_PATH, status: 'unreadable' };
  }

  try {
    return {
      entries: parseSkillRegistry(await readFile(registryAbsolutePath, 'utf8')),
      path: SKILL_REGISTRY_PATH,
      status: 'available',
    };
  } catch {
    return { entries: [], path: SKILL_REGISTRY_PATH, status: 'unreadable' };
  }
}

function resolveSkillState({ existingSkills, requestedSkills, registry }) {
  const existingSet = new Set(existingSkills);
  const registryEntriesByName = new Map(registry.entries.map((entry) => [entry.name, entry]));
  const addedSkills = [];
  const alreadyPresentSkills = [];
  const verifiedSkills = [];
  const warnings = [];

  for (const skill of requestedSkills) {
    if (existingSet.has(skill)) {
      alreadyPresentSkills.push(skill);
    } else {
      addedSkills.push(skill);
    }

    const verified = registryEntriesByName.get(skill);
    if (verified) {
      verifiedSkills.push({ name: verified.name, path: verified.path, scope: verified.scope });
      continue;
    }

    warnings.push({
      code: 'skill_not_verified',
      path: registry.path,
      reason: registry.status === 'missing'
        ? 'registry_missing'
        : registry.status === 'unreadable'
          ? 'registry_unreadable'
          : 'not_found_in_registry',
      skill,
    });
  }

  return {
    added: addedSkills.sort((left, right) => left.localeCompare(right)),
    already_present: alreadyPresentSkills.sort((left, right) => left.localeCompare(right)),
    final_installed: normalizeInstalledSkills([...existingSkills, ...requestedSkills], 'Merged installed_skills'),
    registry: { path: registry.path, status: registry.status },
    requested: [...requestedSkills],
    verified: verifiedSkills.sort((left, right) => left.name.localeCompare(right.name)),
    warnings,
  };
}

async function loadInstalledManifest(repoPath) {
  const manifestAbsolutePath = join(repoPath, MANIFEST_PATH);
  const manifestKind = await getPathKind(manifestAbsolutePath);
  if (manifestKind === null) {
    throw new Error(`Existing harness manifest not found: ${MANIFEST_PATH}`);
  }
  if (manifestKind !== 'file') {
    throw new Error(`Existing harness manifest is not a file: ${MANIFEST_PATH}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(await readFile(manifestAbsolutePath, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Existing harness manifest is not valid JSON: ${MANIFEST_PATH}`);
    }
    throw error;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Existing harness manifest must be a JSON object: ${MANIFEST_PATH}`);
  }

  return {
    agent_model_assignment: parsed.agent_model_assignment == null
      ? null
      : normalizeAgentModelAssignment({ ...parsed.agent_model_assignment, approved: true }, { provider: normalizeString(parsed.provider, 'Existing manifest provider') }),
    enable_opencode_lsp: hasManagedOpenCodeLspConfig(parsed.files),
    provider: normalizeString(parsed.provider, 'Existing manifest provider'),
    repo_type: normalizeString(parsed.repo_type, 'Existing manifest repo_type'),
    installed_skills: normalizeInstalledSkills(parsed.installed_skills, 'Existing manifest installed_skills'),
    use_feature_list: parsed.use_feature_list === undefined
      ? true
      : normalizeBoolean(parsed.use_feature_list, 'Existing manifest use_feature_list'),
    variant: normalizeString(parsed.variant, 'Existing manifest variant'),
  };
}

async function loadAgentModelAssignment(path, provider) {
  if (!path) return null;
  let parsed;
  try {
    parsed = JSON.parse(await readFile(resolve(path), 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Agent model assignment file is not valid JSON: ${path}`);
    if (error?.code === 'ENOENT') throw new Error(`Agent model assignment file does not exist: ${path}`);
    throw error;
  }
  return normalizeAgentModelAssignment(parsed, { provider });
}

function parseCliArgs(argv) {
  const args = { add_skills: [], agent_model_assignment: null, json: false, mode: 'dry-run', repo: null };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (value === '--add-skill') {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing required --add-skill <name> argument.');
      }
      args.add_skills.push(normalizeString(nextValue, '--add-skill'));
      index += 1;
      continue;
    }
    if (value === '--agent-model-assignment') {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing required --agent-model-assignment <path> argument.');
      }
      args.agent_model_assignment = nextValue;
      index += 1;
      continue;
    }
    if (value === '--mode' || value === '--repo') {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error(`Missing required ${value} <value> argument.`);
      }
      args[value.slice(2)] = nextValue;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }

  if (!args.repo) throw new Error('Missing required --repo <path> argument.');
  if (args.mode !== 'dry-run' && args.mode !== 'apply') {
    throw new Error(`Unsupported mode: ${args.mode}`);
  }
  args.add_skills = [...new Set(args.add_skills)].sort((left, right) => left.localeCompare(right));
  return args;
}

function sanitizePlan(plan) {
  return {
    ...(plan.agent_model_assignment ? { agent_model_assignment: { ...plan.agent_model_assignment, agents: { ...plan.agent_model_assignment.agents } } } : {}),
    actions: plan.actions.map((action) => ({ ...action })),
    installed_skills: [...(plan.installed_skills ?? [])],
    model_assignment_status: plan.model_assignment_status,
    provider: plan.provider,
    project_name: plan.project_name,
    repo_type: plan.repo_type,
    summary: { ...plan.summary },
    unknowns: [...plan.unknowns],
    use_feature_list: plan.use_feature_list,
    variant: plan.variant,
    warnings: [...plan.warnings],
  };
}

function sanitizeRenderReport(report) {
  return {
    rendered: report.rendered.map((entry) => ({ path: entry.path, template: entry.template })),
    not_rendered: report.not_rendered.map((entry) => ({ path: entry.path, reason: entry.reason })),
    summary: { ...report.summary },
  };
}

function sanitizeApplyReport(report) {
  return {
    applied: report.applied.map((entry) => ({ ...entry })),
    agent_model_assignment: {
      ...report.agent_model_assignment,
      agents: report.agent_model_assignment.agents.map((entry) => ({ ...entry })),
    },
    blocked: report.blocked.map((entry) => ({ ...entry })),
    manifest: { ...report.manifest },
    skipped: report.skipped.map((entry) => ({ ...entry })),
    summary: { ...report.summary },
    warnings: [...report.warnings],
    would_apply: report.would_apply.map((entry) => ({ ...entry })),
  };
}

function sanitizeValidationReport(report) {
  return {
    errors: report.errors.map((issue) => ({ ...issue })),
    summary: { ...report.summary },
    valid: report.valid,
    warnings: report.warnings.map((issue) => ({ ...issue })),
  };
}

function sanitizeSkillsReport(report) {
  return {
    added: [...report.added],
    already_present: [...report.already_present],
    final_installed: [...report.final_installed],
    registry: { ...report.registry },
    requested: [...report.requested],
    verified: report.verified.map((entry) => ({ ...entry })),
    warnings: report.warnings.map((entry) => ({ ...entry })),
  };
}

export async function updateHarness({ addSkills = [], agentModelAssignmentPath = null, mode, repoPath }) {
  const manifest = await loadInstalledManifest(repoPath);
  const skillState = resolveSkillState({
    existingSkills: manifest.installed_skills,
    registry: await loadSkillRegistry(repoPath),
    requestedSkills: normalizeInstalledSkills(addSkills, 'Requested add_skills'),
  });
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-'));

  try {
    const agentModelAssignment = await loadAgentModelAssignment(agentModelAssignmentPath, manifest.provider)
      ?? manifest.agent_model_assignment;
    const installPlan = await createInstallPlan({
      agentModelAssignment,
      enableOpencodeLsp: manifest.enable_opencode_lsp,
      provider: manifest.provider,
      repoPath,
      variant: manifest.variant,
    });

    const plan = {
      ...installPlan,
      installed_skills: skillState.final_installed,
      mode: 'update',
      repo_type: manifest.repo_type,
      use_feature_list: manifest.use_feature_list,
    };

    const renderReport = await renderPlan({
      outPath: join(tempRoot, 'rendered'),
      plan,
      repoPath,
    });
    const applyReport = await applyHarness({
      mode,
      plan,
      renderedPath: join(tempRoot, 'rendered'),
      repoPath,
    });

    const report = {
      apply: sanitizeApplyReport(applyReport),
      mode,
      plan: sanitizePlan(plan),
      render: sanitizeRenderReport(renderReport),
      repo: repoPath,
      skills: sanitizeSkillsReport(skillState),
      validation: null,
    };

    if (mode === 'apply') {
      report.validation = sanitizeValidationReport(await validateHarness(repoPath));
    }

    return report;
  } finally {
    await rm(tempRoot, { force: true, recursive: true });
  }
}

function formatActionList(label, entries, formatter) {
  if (entries.length === 0) return [`${label}: none`];
  return [`${label}:`, ...entries.map((entry) => `  - ${formatter(entry)}`)];
}

function formatReport(report) {
  const installedSkills = report.skills.final_installed.length > 0
    ? report.skills.final_installed.join(', ')
    : 'none';
  const lines = [
    `Update mode: ${report.mode}`,
    `Repo: ${report.repo}`,
    `Provider: ${report.plan.provider}`,
    `Variant: ${report.plan.variant}`,
    `Repo type: ${report.plan.repo_type}`,
    `Requested skills: ${report.skills.requested.length > 0 ? report.skills.requested.join(', ') : 'none'}`,
    `Added skills: ${report.skills.added.length > 0 ? report.skills.added.join(', ') : 'none'}`,
    `Already present skills: ${report.skills.already_present.length > 0 ? report.skills.already_present.join(', ') : 'none'}`,
    `Installed skills after merge: ${installedSkills}`,
    `Skill registry: ${report.skills.registry.status} (${report.skills.registry.path})`,
    `Model assignment: ${report.apply.agent_model_assignment.summary}`,
    `Plan summary: create=${report.plan.summary.create}, update=${report.plan.summary.update}, skip=${report.plan.summary.skip}, conflict=${report.plan.summary.conflict}`,
    `Render summary: rendered=${report.render.summary.rendered}, not_rendered=${report.render.summary.not_rendered}`,
    `Apply summary: applied=${report.apply.summary.applied}, blocked=${report.apply.summary.blocked}, skipped=${report.apply.summary.skipped}, would_apply=${report.apply.summary.would_apply}`,
    `Manifest: ${report.apply.manifest.written ? `wrote ${report.apply.manifest.path}` : `not written (${report.apply.manifest.path})`}`,
  ];

  lines.push(...formatActionList('Plan conflicts', report.plan.actions.filter((action) => action.type === 'conflict'), (entry) => `${entry.path}: ${entry.reason}`));
  lines.push(...formatActionList('Selected models', report.apply.agent_model_assignment.agents, (entry) => `${entry.agent}: ${entry.model}`));
  lines.push(...formatActionList('Apply blocked', report.apply.blocked, (entry) => `${entry.path}: ${entry.reason}`));
  lines.push(...formatActionList('Apply skipped', report.apply.skipped, (entry) => `${entry.path}: ${entry.reason}`));
  lines.push(...formatActionList('Skill warnings', report.skills.warnings, (entry) => `${entry.skill}: ${entry.code} (${entry.reason})`));

  if (report.validation) {
    lines.push(`Validation: ${report.validation.valid ? 'valid' : 'invalid'} (${report.validation.summary.errors} errors, ${report.validation.summary.warnings} warnings)`);
    lines.push(...formatActionList('Validation errors', report.validation.errors, (entry) => `${entry.path}: ${entry.message}`));
  } else {
    lines.push('Validation: not run in dry-run mode');
  }

  if (report.plan.warnings.length > 0) {
    lines.push('Plan warnings:');
    for (const warning of report.plan.warnings) lines.push(`  - ${warning}`);
  }
  if (report.plan.unknowns.length > 0) {
    lines.push('Plan unknowns:');
    for (const unknown of report.plan.unknowns) lines.push(`  - ${unknown}`);
  }

  return lines.join('\n');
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
  const repoKind = await getPathKind(repoPath);
  if (repoKind === null) {
    console.error(`Repository path does not exist: ${repoPath}`);
    process.exitCode = 1;
    return;
  }
  if (repoKind !== 'directory') {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }

  let report;
  try {
    report = await updateHarness({ addSkills: args.add_skills, agentModelAssignmentPath: args.agent_model_assignment, mode: args.mode, repoPath });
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
