#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { applyHarness } from './apply-harness.mjs';
import { createInstallPlan } from './plan-install.mjs';
import { renderPlan } from './render-templates.mjs';
import { renderInstallReport, writeReportAndManifest } from './lib/install-report.mjs';
import { classifyActions, createBaseResult, exitCodeForResult } from './lib/operation-result.mjs';
import { validateHarness } from './validate-harness.mjs';

const USAGE = 'Usage: node scripts/install-harness.mjs --repo <path> --config <approved-config.json> --mode dry-run|apply [--allow-partial] [--json]';
const WORKSPACE_PREFIX = 'agent-harness-kit-install-';
const OWNERSHIP_MARKER = '.agent-harness-workspace-owner';

async function getPathKind(path) {
  try {
    const stats = await lstat(path);
    if (stats.isDirectory()) return 'directory';
    if (stats.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function parseCliArgs(argv) {
  const args = { allowPartial: false, config: null, json: false, mode: null, repo: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--allow-partial') {
      args.allowPartial = true;
      continue;
    }
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (['--config', '--mode', '--repo'].includes(value)) {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) throw new Error(`Missing required ${value} <value> argument.`);
      args[value.slice(2)] = nextValue;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }
  if (!args.repo) throw new Error('Missing required --repo <path> argument.');
  if (!args.config) throw new Error('Missing required --config <approved-config.json> argument.');
  if (!args.mode) throw new Error('Missing required --mode <dry-run|apply> argument.');
  if (args.mode !== 'dry-run' && args.mode !== 'apply') throw new Error(`Unsupported mode: ${args.mode}`);
  return args;
}

async function loadConfiguration(path) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('must contain a JSON object');
    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Installation configuration file is not valid JSON: ${path}`);
    if (error?.code === 'ENOENT') throw new Error(`Installation configuration file does not exist: ${path}`);
    if (error.message === 'must contain a JSON object') throw new Error(`Installation configuration file ${error.message}: ${path}`);
    throw error;
  }
}

async function createOwnedWorkspace(dependencies) {
  const path = await dependencies.mkdtemp(join(dependencies.tmpdir(), WORKSPACE_PREFIX));
  const token = randomUUID();
  await dependencies.writeFile(join(path, OWNERSHIP_MARKER), `${token}\n`, { flag: 'wx' });
  return { path, token };
}

async function cleanupOwnedWorkspace(workspace, dependencies) {
  if (!workspace) return { status: 'not_created' };
  const markerPath = join(workspace.path, OWNERSHIP_MARKER);
  let marker;
  try {
    marker = await dependencies.readFile(markerPath, 'utf8');
  } catch (error) {
    throw new Error(`Owned temporary workspace marker could not be read at ${workspace.path}: ${error.message}`);
  }
  if (marker !== `${workspace.token}\n`) throw new Error(`Owned temporary workspace marker mismatch at ${workspace.path}`);
  try {
    await dependencies.rm(workspace.path, { force: true, recursive: true });
  } catch (error) {
    throw new Error(`Owned temporary workspace cleanup failed at ${workspace.path}: ${error.message}`);
  }
  return { status: 'complete' };
}

function resultFromClassification({ applyReport, classification, operationMode, plan, result }) {
  result.status = classification.status;
  result.authorized_partial = classification.authorized_partial;
  result.conflicts = classification.conflicts;
  result.pending_decisions = [...(plan.pending_decisions ?? [])];
  result.actions = classification.actions;
  result.summary = {
    applied: operationMode === 'apply' ? applyReport.summary.applied : 0,
    repaired: (operationMode === 'apply' ? applyReport.applied : applyReport.would_apply).filter((entry) => entry.repair === true).length,
    skipped: classification.actions.filter((entry) => entry.outcome === 'skipped' || entry.outcome === 'accepted').length,
    blocked: classification.actions.filter((entry) => entry.outcome === 'blocked').length,
    failed: classification.status === 'failed' ? Math.max(1, classification.actions.filter((entry) => entry.required && ['blocked', 'incomplete'].includes(entry.outcome)).length) : 0,
  };
  result.mutated = operationMode === 'apply' && applyReport.summary.applied > 0;
}

function hasOpenCodeConfigTimeChange(actions, operationMode) {
  if (operationMode !== 'apply') return false;
  return actions.some((entry) => entry.outcome === 'applied' && (entry.path.startsWith('.opencode/agents/') || entry.path.startsWith('.opencode/agent/') || entry.path === 'opencode.json' || entry.path === 'opencode.jsonc'));
}

function markGeneratedActionsApplied(actions) {
  return actions.map((entry) => (
    entry.path === '.agent-harness/manifest.json' || entry.path === '.agent-harness/install-report.md'
      ? { ...entry, outcome: 'applied' }
      : entry
  ));
}

function completeHandoff(result) {
  result.reload_required = hasOpenCodeConfigTimeChange(result.actions ?? [], result.operation_mode);
  if (result.operation_mode === 'apply' && (result.status === 'complete' || result.authorized_partial)) {
    result.handoff = {
      required: true,
      target: 'named_harness_agents',
      next_agent: 'none',
      reason: 'Harness maintenance is complete; no project task was requested by this command.',
    };
  }
}

function sanitizeValidation(report) {
  return {
    valid: report.valid,
    errors: report.errors.map((entry) => ({ ...entry })),
    warnings: report.warnings.map((entry) => ({ ...entry })),
  };
}

const DEFAULT_DEPENDENCIES = {
  applyHarness,
  createInstallPlan,
  mkdtemp,
  readFile,
  renderPlan,
  rm,
  tmpdir,
  validateHarness,
  writeFile,
  writeReportAndManifest,
};

export async function installHarness({ allowPartial = false, configurationPath, operationMode, repoPath }, dependencyOverrides = {}) {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...dependencyOverrides };
  const result = createBaseResult({ allowPartial, operationMode });
  let workspace = null;
  let cleanup = { status: 'pending' };
  let plan = null;
  let applyReport = null;

  try {
    workspace = await createOwnedWorkspace(dependencies);
    const configuration = await loadConfiguration(configurationPath);
    plan = await dependencies.createInstallPlan({ configuration, provider: configuration.ai_provider ?? 'opencode', repoPath, variant: 'auto' });
    result.pending_decisions = [...(plan.pending_decisions ?? [])];
    if (plan.plan_status !== 'ready') {
      result.failure_kind = 'operational';
      result.summary.failed = 1;
      result.validation.errors.push({ path: 'configuration', message: `Pending decisions: ${result.pending_decisions.join(', ')}` });
      return result;
    }

    const renderedPath = join(workspace.path, 'rendered');
    await dependencies.renderPlan({ outPath: renderedPath, plan, repoPath });
    const preflight = await dependencies.applyHarness({ mode: 'dry-run', plan, renderedPath, repoPath });
    const preflightClassification = classifyActions({ allowPartial, applyReport: preflight, operationMode: 'dry-run', plan });
    resultFromClassification({ applyReport: preflight, classification: preflightClassification, operationMode: 'dry-run', plan, result });
    if (preflightClassification.status === 'failed' || (preflightClassification.status === 'partial' && !allowPartial)) {
      result.failure_kind = preflightClassification.status === 'partial' ? 'partial' : 'operational';
      result.validation.errors = preflightClassification.actions
        .filter((entry) => !['accepted', 'would_apply'].includes(entry.outcome))
        .map((entry) => ({ path: entry.path, message: entry.outcome }));
      return result;
    }

    if (operationMode === 'dry-run') {
      result.validation = { valid: true, errors: [], warnings: [] };
      return result;
    }

    applyReport = await dependencies.applyHarness({ mode: 'apply', plan, renderedPath, repoPath });
    const classification = classifyActions({ allowPartial, applyReport, operationMode, plan });
    resultFromClassification({ applyReport, classification, operationMode, plan, result });
    if (classification.status === 'failed' || (classification.status === 'partial' && !allowPartial)) {
      result.failure_kind = classification.status === 'partial' ? 'partial' : 'operational';
      return result;
    }

    const preliminaryValidation = await dependencies.validateHarness(repoPath, { requireInstallReport: false });
    result.validation = sanitizeValidation(preliminaryValidation);
    if (!preliminaryValidation.valid) {
      result.status = 'failed';
      result.authorized_partial = false;
      result.failure_kind = 'validation';
      result.summary.failed = Math.max(1, preliminaryValidation.errors.length);
    }
  } catch (error) {
    if (error.applyReport && plan) {
      applyReport = error.applyReport;
      const classification = classifyActions({ allowPartial, applyReport, operationMode, plan });
      resultFromClassification({ applyReport, classification, operationMode, plan, result });
    }
    result.status = 'failed';
    result.authorized_partial = false;
    result.failure_kind = 'operational';
    result.summary.failed = Math.max(1, result.summary.failed);
    result.validation.valid = false;
    result.validation.errors.push({ path: 'operation', message: error.message });
  } finally {
    if (workspace) {
      try {
        cleanup = await cleanupOwnedWorkspace(workspace, dependencies);
        workspace = null;
      } catch (error) {
        cleanup = { status: 'failed', error: error.message, path: workspace.path };
        result.status = 'failed';
        result.authorized_partial = false;
        result.failure_kind = 'operational';
        result.summary.failed = Math.max(1, result.summary.failed);
        result.warnings.push(error.message);
      }
    }
    result.temporary_workspace = { cleanup: cleanup.status, ...(cleanup.error ? { error: cleanup.error, path: cleanup.path } : {}) };
  }

  if (operationMode === 'apply' && result.mutated && plan && applyReport) {
    try {
      result.actions = markGeneratedActionsApplied(result.actions ?? []);
      result.summary.applied = result.actions.filter((entry) => entry.outcome === 'applied').length;
      completeHandoff(result);
      const reportContents = renderInstallReport({
        actions: result.actions,
        cleanup,
        conflicts: result.conflicts,
        migration: applyReport.migration,
        plan,
        repairs: result.actions.filter((entry) => entry.repair === true),
        result,
      });
      await dependencies.writeReportAndManifest({ repoPath, reportContents });
      const finalValidation = await dependencies.validateHarness(repoPath, { requireInstallReport: true });
      result.validation = sanitizeValidation(finalValidation);
      if (!finalValidation.valid) {
        result.status = 'failed';
        result.authorized_partial = false;
        result.failure_kind = 'validation';
        result.summary.failed = Math.max(1, finalValidation.errors.length);
        completeHandoff(result);
        const failedReport = renderInstallReport({ actions: result.actions, cleanup, conflicts: result.conflicts, migration: applyReport.migration, plan, repairs: [], result });
        await dependencies.writeReportAndManifest({ repoPath, reportContents: failedReport });
        const failedReportValidation = await dependencies.validateHarness(repoPath, { requireInstallReport: true });
        if (!failedReportValidation.valid) {
          result.validation.errors.push(...failedReportValidation.errors.map((entry) => ({ ...entry })));
          result.validation.warnings.push(...failedReportValidation.warnings.map((entry) => ({ ...entry })));
        }
      }
    } catch (error) {
      result.status = 'failed';
      result.authorized_partial = false;
      result.failure_kind = 'operational';
      result.summary.failed = Math.max(1, result.summary.failed);
      result.validation.valid = false;
      result.validation.errors.push({ path: result.report_path, message: error.message });
    }
  } else {
    completeHandoff(result);
  }

  return result;
}

function formatResult(result) {
  const lines = [
    `Install mode: ${result.operation_mode}`,
    `Status: ${result.status}`,
    `Mutated: ${result.mutated ? 'yes' : 'no'}`,
    `Applied: ${result.summary.applied}`,
    `Blocked: ${result.summary.blocked}`,
    `Failed: ${result.summary.failed}`,
    `Validation: ${result.validation.valid ? 'valid' : 'invalid'}`,
    `Temporary cleanup: ${result.temporary_workspace.cleanup}`,
    `Reload required: ${result.reload_required ? 'yes' : 'no'}`,
    `Handoff: ${result.handoff.required ? `${result.handoff.target} (${result.handoff.next_agent})` : 'not yet required'}`,
  ];
  for (const conflict of result.conflicts) lines.push(`  conflict ${conflict.path}: ${conflict.reason}`);
  for (const error of result.validation.errors) lines.push(`  error ${error.path}: ${error.message}`);
  for (const warning of result.warnings) lines.push(`  warning ${warning}`);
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
  if ((await getPathKind(repoPath)) !== 'directory') {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }
  const result = await installHarness({
    allowPartial: args.allowPartial,
    configurationPath: resolve(args.config),
    operationMode: args.mode,
    repoPath,
  });
  process.stdout.write(args.json ? `${JSON.stringify(result, null, 2)}\n` : `${formatResult(result)}\n`);
  process.exitCode = exitCodeForResult(result);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
