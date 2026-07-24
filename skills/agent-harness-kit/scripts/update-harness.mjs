#!/usr/bin/env node

import { lstat, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { applyHarness } from './apply-harness.mjs';
import { OPENCODE_LSP_CONFIG_PATH, OPENCODE_LSP_CONFIG_TEMPLATE_PATH } from './lib/opencode-config.mjs';
import { createInstallPlan } from './plan-install.mjs';
import { renderPlan } from './render-templates.mjs';
import { validateHarness } from './validate-harness.mjs';
import { expectedOwnership, SEEDED_MUTABLE, SEEDED_MUTABLE_PATHS } from './lib/manifest-ownership.mjs';
import { classifyActions, exitCodeForResult } from './lib/operation-result.mjs';
import { renderInstallReport, writeReportAndManifest } from './lib/install-report.mjs';

const USAGE = 'Usage: node scripts/update-harness.mjs --repo <path> [--config <approved-config.json>] [--add-skill <name> ...] [--repair-missing-seeded <repo-relative-path> ...] [--mode dry-run|apply] [--allow-partial] [--json]';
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
  if (parsed.manifest_version !== 1 && parsed.manifest_version !== 2) throw new Error('Existing harness manifest_version must equal 1 or 2.');
  if (!parsed.files || typeof parsed.files !== 'object' || Array.isArray(parsed.files)) throw new Error('Existing harness manifest files must be a JSON object.');

  return {
    configuration: parsed.configuration ?? null,
    enable_opencode_lsp: hasManagedOpenCodeLspConfig(parsed.files),
    files: parsed.files,
    manifest_version: parsed.manifest_version,
    provider: normalizeString(parsed.provider, 'Existing manifest provider'),
    repo_type: normalizeString(parsed.repo_type, 'Existing manifest repo_type'),
    installed_skills: normalizeInstalledSkills(parsed.installed_skills, 'Existing manifest installed_skills'),
    use_feature_list: parsed.use_feature_list === undefined
      ? true
      : normalizeBoolean(parsed.use_feature_list, 'Existing manifest use_feature_list'),
    variant: normalizeString(parsed.variant, 'Existing manifest variant'),
  };
}

async function loadConfiguration(path) {
  if (!path) return null;
  let parsed;
  try {
    parsed = JSON.parse(await readFile(resolve(path), 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Installation configuration file is not valid JSON: ${path}`);
    if (error?.code === 'ENOENT') throw new Error(`Installation configuration file does not exist: ${path}`);
    throw error;
  }
  return parsed;
}

function normalizeRepairPath(value) {
  if (typeof value !== 'string' || value.trim() === '' || value !== value.trim() || value.includes('\\')) {
    throw new Error(`Unsafe repair path: ${value}`);
  }
  const normalized = posix.normalize(value);
  if (normalized !== value || normalized.startsWith('/') || normalized.startsWith('../') || normalized.includes('/../') || /^[A-Za-z]:\//.test(normalized)) {
    throw new Error(`Unsafe repair path: ${value}`);
  }
  if (!SEEDED_MUTABLE_PATHS.includes(normalized)) throw new Error(`Unknown seeded-mutable repair path: ${normalized}`);
  return normalized;
}

function parseCliArgs(argv) {
  const args = { add_skills: [], allow_partial: false, config: null, json: false, mode: 'dry-run', repair_missing_seeded: [], repo: null };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (value === '--allow-partial') {
      args.allow_partial = true;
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
    if (value === '--repair-missing-seeded') {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error('Missing required --repair-missing-seeded <repo-relative-path> argument.');
      }
      args.repair_missing_seeded.push(normalizeRepairPath(nextValue));
      index += 1;
      continue;
    }
    if (value === '--config' || value === '--mode' || value === '--repo') {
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
  args.repair_missing_seeded = [...new Set(args.repair_missing_seeded)].sort((left, right) => left.localeCompare(right));
  return args;
}

function sanitizePlan(plan) {
  return {
    ...(plan.agent_model_assignment ? { agent_model_assignment: { ...plan.agent_model_assignment, agents: { ...plan.agent_model_assignment.agents } } } : {}),
    actions: plan.actions.map((action) => ({ ...action })),
    ...(plan.configuration ? { configuration: plan.configuration } : {}),
    architecture_context_status: plan.architecture_context_status,
    detected: plan.detected ? { ...plan.detected, commands: { ...plan.detected.commands } } : null,
    generated_agents: [...(plan.generated_agents ?? [])],
    installed_skills: [...(plan.installed_skills ?? [])],
    model_assignment_status: plan.model_assignment_status,
    model_policy: plan.model_policy ?? null,
    pending_decisions: [...(plan.pending_decisions ?? [])],
    plan_status: plan.plan_status,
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
    migration: { ...report.migration },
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

export async function updateHarness({ addSkills = [], allowPartial = false, configurationPath = null, mode, repairMissingSeeded = [], repoPath }) {
  const manifest = await loadInstalledManifest(repoPath);
  const skillState = resolveSkillState({
    existingSkills: manifest.installed_skills,
    registry: await loadSkillRegistry(repoPath),
    requestedSkills: normalizeInstalledSkills(addSkills, 'Requested add_skills'),
  });
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-'));

  try {
    const replacementConfiguration = await loadConfiguration(configurationPath);
    const configuration = replacementConfiguration ?? manifest.configuration;
    if (!configuration) throw new Error('Update requires an explicitly approved model policy; supply --config <approved-config.json>.');
    const installPlan = await createInstallPlan({
      allowLegacyArchitectureContext: replacementConfiguration === null && !configuration.architecture_context,
      configuration,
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

    const repairs = [];
    for (const rawPath of repairMissingSeeded) {
      const path = normalizeRepairPath(rawPath);
      const manifestEntry = manifest.files?.[path];
      if (!manifestEntry || expectedOwnership(path) !== SEEDED_MUTABLE) throw new Error(`Repair path is not owned by the installed harness as seeded_mutable: ${path}`);
      const ownership = manifest.manifest_version === 1 ? expectedOwnership(path) : manifestEntry.ownership;
      if (ownership !== SEEDED_MUTABLE) throw new Error(`Repair path is not owned by the installed harness as seeded_mutable: ${path}`);
      if ((await getPathKind(join(repoPath, path))) !== null) throw new Error(`Repair path already exists and will not be overwritten: ${path}`);
      const actionIndex = plan.actions.findIndex((action) => action.path === path);
      if (
        actionIndex < 0
        || typeof manifestEntry.template !== 'string'
        || plan.actions[actionIndex].template !== manifestEntry.template
      ) {
        throw new Error(`No approved seed is available for repair path: ${path}`);
      }
      plan.actions[actionIndex] = {
        ...plan.actions[actionIndex],
        ownership: SEEDED_MUTABLE,
        reason: 'explicit_missing_seeded_repair',
        repair: true,
        type: 'create',
      };
      repairs.push({ path, status: 'pending' });
    }
    plan.summary = plan.actions.reduce((summary, action) => ({ ...summary, [action.type]: summary[action.type] + 1 }), { create: 0, update: 0, skip: 0, conflict: 0 });

    const renderReport = await renderPlan({
      outPath: join(tempRoot, 'rendered'),
      plan,
      repoPath,
    });
    const preflightReport = await applyHarness({
      mode: 'dry-run',
      plan,
      renderedPath: join(tempRoot, 'rendered'),
      repoPath,
    });
    const preflightClassification = classifyActions({ allowPartial, applyReport: preflightReport, operationMode: 'dry-run', plan });
    const preflightBlocked = preflightClassification.status === 'failed'
      || (preflightClassification.status === 'partial' && !allowPartial);
    const applyReport = mode === 'apply' && !preflightBlocked
      ? await applyHarness({ mode, plan, renderedPath: join(tempRoot, 'rendered'), repoPath })
      : preflightReport;
    const classification = classifyActions({ allowPartial, applyReport, operationMode: mode, plan });
    if (manifest.manifest_version === 1 && mode === 'dry-run') {
      applyReport.migration = { from: 1, planned: true, persisted: false, to: 2 };
    }
    for (const repair of repairs) {
      repair.status = mode === 'dry-run'
        ? (applyReport.would_apply.some((entry) => entry.path === repair.path && entry.repair === true) ? 'would_repair' : 'blocked')
        : (applyReport.applied.some((entry) => entry.path === repair.path && entry.repair === true) ? 'repaired' : 'blocked');
    }

    const report = {
      apply: sanitizeApplyReport(applyReport),
      mode: 'update',
      operation_mode: mode,
      plan: sanitizePlan(plan),
      render: sanitizeRenderReport(renderReport),
      repo: repoPath,
      repairs,
      skills: sanitizeSkillsReport(skillState),
      status: classification.status,
      authorized_partial: classification.authorized_partial,
      mutated: mode === 'apply' && applyReport.summary.applied > 0,
      summary: {
        applied: mode === 'apply' ? applyReport.summary.applied : 0,
        repaired: repairs.filter((entry) => entry.status === 'repaired').length,
        skipped: classification.actions.filter((entry) => entry.outcome === 'skipped' || entry.outcome === 'accepted').length,
        blocked: classification.actions.filter((entry) => entry.outcome === 'blocked').length,
        failed: classification.status === 'failed' ? 1 : 0,
      },
      pending_decisions: [...(plan.pending_decisions ?? [])],
      conflicts: classification.conflicts,
      validation: { valid: mode === 'dry-run' && classification.status !== 'failed', errors: [], warnings: [] },
      reload_required: mode === 'apply' && applyReport.applied.some((entry) => entry.path.startsWith('.opencode/agents/') || entry.path === 'opencode.json'),
      handoff: {
        required: mode === 'apply' && (classification.status === 'complete' || classification.authorized_partial),
        target: 'named_harness_agents',
        next_agent: 'none',
        reason: mode === 'apply' && (classification.status === 'complete' || classification.authorized_partial)
          ? 'Harness maintenance is complete; no project task was requested by this command.'
          : '',
      },
      report_path: '.agent-harness/install-report.md',
    };

    if (mode === 'apply' && !preflightBlocked) {
      report.validation = sanitizeValidationReport(await validateHarness(repoPath, { requireInstallReport: false }));
      if (!report.validation.valid) {
        report.status = 'failed';
        report.authorized_partial = false;
        report.failure_kind = 'validation';
        report.summary.failed = Math.max(1, report.validation.errors.length);
      }
      if (report.mutated) {
        const reportActions = classification.actions.map((entry) => (
          entry.path === '.agent-harness/manifest.json' || entry.path === '.agent-harness/install-report.md'
            ? { ...entry, outcome: 'applied' }
            : entry
        ));
        report.summary.applied = reportActions.filter((entry) => entry.outcome === 'applied').length;
        const reportContents = renderInstallReport({
          actions: reportActions,
          cleanup: { status: 'complete' },
          conflicts: report.conflicts,
          migration: applyReport.migration,
          operation: 'update',
          plan,
          repairs: repairs.filter((entry) => entry.status === 'repaired'),
          result: report,
        });
        await writeReportAndManifest({ repoPath, reportContents });
        const coherentValidation = sanitizeValidationReport(await validateHarness(repoPath, { requireInstallReport: true }));
        if (!coherentValidation.valid) {
          report.status = 'failed';
          report.authorized_partial = false;
          report.failure_kind = 'validation';
          report.summary.failed = Math.max(1, coherentValidation.errors.length);
        }
        report.validation = coherentValidation;
      }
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
    `Update mode: ${report.operation_mode}`,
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
    `Manifest migration: ${report.apply.migration.planned ? `v${report.apply.migration.from} -> v${report.apply.migration.to} (${report.apply.migration.persisted ? 'persisted' : 'planned'})` : 'none'}`,
  ];

  lines.push(...formatActionList('Plan conflicts', report.plan.actions.filter((action) => action.type === 'conflict'), (entry) => `${entry.path}: ${entry.reason}`));
  lines.push(...formatActionList('Selected models', report.apply.agent_model_assignment.agents, (entry) => `${entry.agent}: ${entry.model}`));
  lines.push(...formatActionList('Apply blocked', report.apply.blocked, (entry) => `${entry.path}: ${entry.reason}`));
  lines.push(...formatActionList('Apply skipped', report.apply.skipped, (entry) => `${entry.path}: ${entry.reason}`));
  lines.push(...formatActionList('Repairs', report.repairs, (entry) => `${entry.path}: ${entry.status}`));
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
    report = await updateHarness({ addSkills: args.add_skills, allowPartial: args.allow_partial, configurationPath: args.config, mode: args.mode, repairMissingSeeded: args.repair_missing_seeded, repoPath });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  process.stdout.write(args.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatReport(report)}\n`);
  process.exitCode = exitCodeForResult(report);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
