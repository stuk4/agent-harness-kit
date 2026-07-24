#!/usr/bin/env node

import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getBaseOpenCodeRoleForPath,
  normalizeAgentModelAssignment,
  serializeAgentModelAssignment,
  summarizeAgentModelAssignment,
} from './lib/agent-model-assignment.mjs';
import { isChecksum, sha256 } from './lib/checksum.mjs';
import { normalizeInstallationConfiguration } from './lib/installation-configuration.mjs';
import {
  expectedOwnership,
  MANAGED_STATIC,
  MANIFEST_VERSION,
  OWNERSHIP_CLASSES,
  SEEDED_MUTABLE,
} from './lib/manifest-ownership.mjs';

const USAGE = 'Usage: node scripts/apply-harness.mjs --repo <path> --plan <path> --rendered <path> --mode dry-run|apply [--json]';
const GENERATED_BY = 'skill-create-harness';
const HARNESS_VERSION = '0.1.0';
const MANIFEST_PATH = '.agent-harness/manifest.json';
const WRITE_ACTION_TYPES = new Set(['create', 'update']);
const SKIP_ACTION_TYPES = new Set(['conflict', 'generator', 'skip']);

async function getPathKind(targetPath) {
  try {
    const stats = await lstat(targetPath);
    if (stats.isSymbolicLink()) return 'symlink';
    if (stats.isFile()) return 'file';
    if (stats.isDirectory()) return 'directory';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function normalizeRelativePath(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string.`);
  const normalized = posix.normalize(value.replace(/\\/g, '/').replace(/^\.\//, ''));
  if (
    normalized === '.'
    || normalized === ''
    || /^[A-Za-z]:\//.test(normalized)
    || normalized.startsWith('/')
    || normalized.startsWith('../')
    || normalized.includes('/../')
  ) {
    throw new Error(`Unsafe ${label}: ${value}`);
  }
  return normalized;
}

function isInsideDirectory(directoryPath, targetPath) {
  const relativePath = relative(directoryPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && relativePath !== '..');
}

async function findNearestExistingPath(targetPath, rootPath) {
  let currentPath = targetPath;
  while (true) {
    if ((await getPathKind(currentPath)) !== null) return currentPath;
    if (currentPath === rootPath) return rootPath;
    const parentPath = dirname(currentPath);
    if (parentPath === currentPath) return currentPath;
    currentPath = parentPath;
  }
}

async function resolveSafePath({ checkParentOnly = false, label, relativePath, rootPath, rootRealPath }) {
  const absolutePath = resolve(rootPath, relativePath);
  if (!isInsideDirectory(rootPath, absolutePath)) throw new Error(`Unsafe ${label}: ${relativePath}`);
  const safetyPath = checkParentOnly ? dirname(absolutePath) : absolutePath;
  const nearestExistingPath = await findNearestExistingPath(safetyPath, rootPath);
  const nearestRealPath = await realpath(nearestExistingPath);
  if (!isInsideDirectory(rootRealPath, nearestRealPath)) throw new Error(`Unsafe ${label}: ${relativePath}`);
  return absolutePath;
}

function normalizeWarnings(warnings) {
  if (!Array.isArray(warnings)) return [];
  return [...new Set(warnings.filter((warning) => typeof warning === 'string'))].sort((left, right) => left.localeCompare(right));
}

function normalizeNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string.`);
  return value;
}

function normalizeTemplatePath(value, label) {
  const normalized = normalizeRelativePath(normalizeNonEmptyString(value, label), label);
  if (!normalized.startsWith('templates/') || !normalized.endsWith('.tmpl')) {
    throw new Error(`${label} must reference a templates/*.tmpl source.`);
  }
  return normalized;
}

function normalizeInstalledSkills(value, label) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array.`);
  const skills = value.map((skill, index) => normalizeNonEmptyString(skill, `${label}[${index}]`));
  return [...new Set(skills)].sort((left, right) => left.localeCompare(right));
}

function normalizeBoolean(value, label) {
  if (typeof value !== 'boolean') throw new Error(`${label} must be a boolean.`);
  return value;
}

function sortObjectByKeys(object) {
  return Object.fromEntries(Object.entries(object).sort(([left], [right]) => left.localeCompare(right)));
}

function normalizeChecksum(value, label) {
  if (value === undefined) return undefined;
  if (!isChecksum(value)) throw new Error(`${label} must be a sha256 checksum.`);
  return value;
}

function normalizeManifestFileEntry(path, entry, manifestVersion) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error(`Manifest entry for ${path} must be a JSON object.`);
  }

  if (entry.checksum === undefined) throw new Error(`Manifest entry for ${path} must include checksum.`);
  const checksum = normalizeChecksum(entry.checksum, `Manifest checksum for ${path}`);
  const ownership = manifestVersion === 1 ? expectedOwnership(path) : entry.ownership;
  if (!OWNERSHIP_CLASSES.includes(ownership)) throw new Error(`Manifest entry for ${path} must include a valid ownership class.`);
  if (ownership !== expectedOwnership(path)) throw new Error(`Manifest ownership for ${path} must be ${expectedOwnership(path)}.`);
  const normalized = { checksum, ownership };

  if (entry.template !== undefined) normalized.template = normalizeTemplatePath(entry.template, `Manifest template for ${path}`);
  if (entry.generator !== undefined) normalized.generator = normalizeNonEmptyString(entry.generator, `Manifest generator for ${path}`);
  if (!normalized.template && !normalized.generator) {
    throw new Error(`Manifest entry for ${path} must include template or generator metadata.`);
  }

  return normalized;
}

function normalizeManifestFiles(files, manifestVersion) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('Manifest files must be a JSON object.');

  const normalizedFiles = {};
  const seenPaths = new Set();

  for (const [rawPath, entry] of Object.entries(files)) {
    const path = normalizeRelativePath(rawPath, 'manifest file path');
    if (path === MANIFEST_PATH) throw new Error('Manifest files must not include .agent-harness/manifest.json.');
    if (seenPaths.has(path)) throw new Error(`Duplicate manifest file path after normalization: ${path}`);
    seenPaths.add(path);
    normalizedFiles[path] = normalizeManifestFileEntry(path, entry, manifestVersion);
  }

  return sortObjectByKeys(normalizedFiles);
}

function normalizeExistingManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Existing manifest must be a JSON object.');
  }

  if (manifest.manifest_version !== 1 && manifest.manifest_version !== 2) {
    throw new Error('Existing manifest manifest_version must equal 1 or 2.');
  }

  return {
    ...(manifest.configuration === undefined ? {} : { configuration: manifest.configuration }),
    ...(manifest.agent_model_assignment == null
      ? {}
      : {
        agent_model_assignment: normalizeAgentModelAssignment({ ...manifest.agent_model_assignment, approved: true }, {
          provider: normalizeNonEmptyString(manifest.provider, 'Existing manifest provider'),
        }),
      }),
    manifest_version: manifest.manifest_version,
    harness_version: normalizeNonEmptyString(manifest.harness_version, 'Existing manifest harness_version'),
    provider: normalizeNonEmptyString(manifest.provider, 'Existing manifest provider'),
    repo_type: normalizeNonEmptyString(manifest.repo_type, 'Existing manifest repo_type'),
    variant: normalizeNonEmptyString(manifest.variant, 'Existing manifest variant'),
    use_feature_list: normalizeBoolean(manifest.use_feature_list, 'Existing manifest use_feature_list'),
    generated_by: normalizeNonEmptyString(manifest.generated_by, 'Existing manifest generated_by'),
    files: normalizeManifestFiles(manifest.files, manifest.manifest_version),
    installed_skills: normalizeInstalledSkills(manifest.installed_skills, 'Existing manifest installed_skills'),
  };
}

function hasManifestCandidateActions(actions) {
  return actions.some((action) => WRITE_ACTION_TYPES.has(action.type) && typeof action.template === 'string' && !action.generator);
}

function hasManifestMetadataCandidate(plan) {
  return plan.installed_skills !== undefined || plan.agent_model_assignment !== undefined || plan.configuration !== undefined;
}

function resolveManifestMetadata(plan, existingManifest) {
  const provider = plan.provider ?? existingManifest?.provider;
  const repoType = plan.repo_type ?? existingManifest?.repo_type;
  const variant = plan.variant ?? existingManifest?.variant;
  const installedSkills = plan.installed_skills !== undefined
    ? normalizeInstalledSkills(plan.installed_skills, 'Plan installed_skills')
    : (existingManifest?.installed_skills ?? []);

  const configuration = plan.configuration ?? existingManifest?.configuration ?? null;
  if (!configuration) throw new Error('Manifest version 2 requires an explicitly approved normalized configuration.');
  const generatedAgents = [...new Set([
    ...(plan.generated_agents ?? []),
    ...Object.keys(existingManifest?.files ?? {})
      .map((path) => path.match(/^\.opencode\/agents\/([a-z0-9-]+)\.md$/u)?.[1] ?? null)
      .filter(Boolean),
  ])].sort((left, right) => left.localeCompare(right));
  const normalizedConfiguration = normalizeInstallationConfiguration(configuration, { generatedAgents });
  if (!normalizedConfiguration.ready) {
    throw new Error(`Manifest version 2 configuration has pending decisions: ${normalizedConfiguration.pending_decisions.join(', ')}`);
  }
  return {
    configuration: normalizedConfiguration.configuration,
    agent_model_assignment: plan.agent_model_assignment ?? existingManifest?.agent_model_assignment ?? null,
    manifest_version: MANIFEST_VERSION,
    harness_version: HARNESS_VERSION,
    provider: normalizeNonEmptyString(provider, 'Manifest provider'),
    repo_type: normalizeNonEmptyString(repoType, 'Manifest repo_type'),
    variant: normalizeNonEmptyString(variant, 'Manifest variant'),
    use_feature_list: normalizeBoolean(plan.use_feature_list ?? existingManifest?.use_feature_list ?? true, 'Manifest use_feature_list'),
    generated_by: GENERATED_BY,
    installed_skills: [...installedSkills],
  };
}

function normalizePlanAction(action) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) throw new Error('Plan actions must be JSON objects.');
  const path = normalizeRelativePath(action.path, 'planned target path');
  const type = typeof action.type === 'string' ? action.type : null;
  if (!type) throw new Error(`Planned action for ${path} must include a string type.`);
  if (!WRITE_ACTION_TYPES.has(type) && !SKIP_ACTION_TYPES.has(type) && !action.generator) {
    throw new Error(`Unsupported action type for ${path}: ${type}`);
  }
  const ownership = action.ownership ?? expectedOwnership(path);
  if (!OWNERSHIP_CLASSES.includes(ownership)) throw new Error(`Invalid ownership for ${path}: ${ownership}`);
  if (ownership !== expectedOwnership(path)) throw new Error(`Ownership for ${path} must be ${expectedOwnership(path)}.`);
  return {
    ...action,
    current_checksum: normalizeChecksum(action.current_checksum, `current_checksum for ${path}`),
    ...(action.template !== undefined ? { template: normalizeTemplatePath(action.template, `template for ${path}`) } : {}),
    manifest_checksum: normalizeChecksum(action.manifest_checksum, `manifest_checksum for ${path}`),
    path,
    ownership,
    type,
  };
}

function validatePlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error('Plan must be a JSON object.');
  if (plan.plan_status === 'blocked') throw new Error('Blocked plans cannot be applied. Resolve every pending decision first.');
  if (plan.plan_status !== undefined && plan.plan_status !== 'ready') throw new Error(`Unsupported plan_status: ${plan.plan_status}`);
  if (typeof plan.mode !== 'string' || plan.mode.trim() === '') throw new Error('Plan must include a string mode.');
  if (!Array.isArray(plan.actions)) throw new Error('Plan must include an actions array.');
  if (plan.configuration && !plan.configuration.architecture_context && plan.architecture_context_status !== 'legacy_absent') {
    throw new Error('Ready plans require approved architecture_context or explicit legacy_absent compatibility status.');
  }
  if (plan.configuration !== undefined) {
    const normalized = normalizeInstallationConfiguration(plan.configuration, { generatedAgents: plan.generated_agents ?? [] });
    if (!normalized.ready) throw new Error(`Plan configuration has pending decisions: ${normalized.pending_decisions.join(', ')}`);
    plan.configuration = normalized.configuration;
  }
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

  const seenPaths = new Set();
  const actions = parsed.actions.map(normalizePlanAction).sort((left, right) => left.path.localeCompare(right.path));
  for (const action of actions) {
    if (seenPaths.has(action.path)) throw new Error(`Duplicate planned target path after normalization: ${action.path}`);
    seenPaths.add(action.path);
  }

  return {
    ...parsed,
    ...(parsed.agent_model_assignment !== undefined
      ? {
        agent_model_assignment: normalizeAgentModelAssignment(parsed.agent_model_assignment, {
          agentRoles: parsed.generated_agents,
          provider: parsed.provider,
        }),
      }
      : {}),
    actions,
    warnings: normalizeWarnings(parsed.warnings),
  };
}

async function loadExistingManifest(repoRoot) {
  const manifestAbsolutePath = await resolveSafePath({
    checkParentOnly: true,
    label: 'manifest path',
    relativePath: MANIFEST_PATH,
    rootPath: repoRoot.path,
    rootRealPath: repoRoot.realPath,
  });
  const kind = await getPathKind(manifestAbsolutePath);
  if (kind === null) return { absolutePath: manifestAbsolutePath, manifest: null };
  if (kind !== 'file') throw new Error(`Existing manifest path is not a regular file: ${MANIFEST_PATH}`);

  let parsed;
  try {
    parsed = JSON.parse(await readFile(manifestAbsolutePath, 'utf8'));
  } catch (error) {
    throw new Error(`Existing manifest is not valid JSON: ${MANIFEST_PATH}`);
  }

  let manifest;
  try {
    manifest = normalizeExistingManifest(parsed);
  } catch (error) {
    throw new Error(`Existing manifest is invalid: ${error.message}`);
  }

  return { absolutePath: manifestAbsolutePath, manifest };
}

function createReport({ mode, plan, renderedPath, repoPath }) {
  const modelAssignment = summarizeAgentModelAssignment(plan.agent_model_assignment ?? null);
  return {
    applied: [],
    agent_model_assignment: modelAssignment,
    blocked: [],
    manifest: { path: MANIFEST_PATH, written: false },
    mode,
    plan_mode: plan.mode,
    provider: plan.provider ?? null,
    rendered: renderedPath,
    repo: repoPath,
    skipped: [],
    summary: { applied: 0, blocked: 0, skipped: 0, would_apply: 0 },
    warnings: normalizeWarnings(plan.warnings),
    migration: { from: null, planned: false, persisted: false, to: MANIFEST_VERSION },
    would_apply: [],
  };
}

function finalizeReport(report) {
  report.applied.sort((left, right) => left.path.localeCompare(right.path));
  report.blocked.sort((left, right) => left.path.localeCompare(right.path));
  report.skipped.sort((left, right) => left.path.localeCompare(right.path));
  report.would_apply.sort((left, right) => left.path.localeCompare(right.path));
  report.summary = {
    applied: report.applied.length,
    blocked: report.blocked.length,
    skipped: report.skipped.length,
    would_apply: report.would_apply.length,
  };
  return report;
}

function addBlocked(report, entry) {
  report.blocked.push(entry);
}

function addSkipped(report, entry) {
  report.skipped.push(entry);
}

function addWriteResult(report, mode, entry) {
  if (mode === 'apply') {
    report.applied.push(entry);
    return;
  }
  report.would_apply.push(entry);
}

async function loadRenderedFile(action, renderedRoot) {
  const absolutePath = await resolveSafePath({
    label: 'rendered path',
    relativePath: action.path,
    rootPath: renderedRoot.path,
    rootRealPath: renderedRoot.realPath,
  });
  const kind = await getPathKind(absolutePath);
  if (kind === null) return null;
  if (kind !== 'file') throw new Error(`Rendered path is not a regular file: ${action.path}`);
  return { absolutePath, contents: await readFile(absolutePath) };
}

function expectedChecksumsForAction(action) {
  return [...new Set([action.current_checksum, action.manifest_checksum].filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

async function writeAtomically(targetPath, contents) {
  const tempPath = `${targetPath}.tmp-${process.pid}`;
  try {
    await writeFile(tempPath, contents);
    await rename(tempPath, targetPath);
  } catch (error) {
    try {
      await unlink(tempPath);
    } catch (cleanupError) {
      if (cleanupError?.code !== 'ENOENT') throw cleanupError;
    }
    throw error;
  }
}

async function collectManifestEntries(report, repoRoot) {
  const entries = {};

  for (const applied of report.applied) {
    if (typeof applied.template !== 'string') continue;
    if (applied.path === MANIFEST_PATH) continue;

    const targetPath = await resolveSafePath({
      checkParentOnly: true,
      label: 'manifest target path',
      relativePath: applied.path,
      rootPath: repoRoot.path,
      rootRealPath: repoRoot.realPath,
    });

    entries[applied.path] = {
      checksum: sha256(await readFile(targetPath)),
      ownership: applied.ownership,
      template: normalizeTemplatePath(applied.template, `Applied template for ${applied.path}`),
    };
  }

  return sortObjectByKeys(entries);
}

async function preflightLegacyStaticEntries({ manifest, report, repoRoot }) {
  for (const [path, entry] of Object.entries(manifest.files)) {
    if (entry.ownership !== MANAGED_STATIC) continue;
    const targetPath = await resolveSafePath({
      label: 'legacy managed target path',
      relativePath: path,
      rootPath: repoRoot.path,
      rootRealPath: repoRoot.realPath,
    });
    const kind = await getPathKind(targetPath);
    if (kind !== 'file') {
      addBlocked(report, {
        ...(kind === null ? {} : { current_kind: kind }),
        path,
        reason: kind === null ? 'managed_static_missing' : 'managed_static_not_regular_file',
        type: 'migration',
      });
      continue;
    }
    const currentChecksum = sha256(await readFile(targetPath));
    if (currentChecksum !== entry.checksum) {
      addBlocked(report, {
        current_checksum: currentChecksum,
        expected_checksum: entry.checksum,
        path,
        reason: 'managed_checksum_mismatch',
        type: 'migration',
      });
    }
  }
}

function buildManifest({ existingManifest, metadata, appliedEntries }) {
  const files = sortObjectByKeys({
    ...(existingManifest?.files ?? {}),
    ...appliedEntries,
  });

  delete files[MANIFEST_PATH];

  return {
    ...(metadata.configuration ? { configuration: metadata.configuration } : {}),
    ...(metadata.agent_model_assignment ? { agent_model_assignment: metadata.agent_model_assignment } : {}),
    manifest_version: metadata.manifest_version,
    harness_version: metadata.harness_version,
    provider: metadata.provider,
    repo_type: metadata.repo_type,
    variant: metadata.variant,
    use_feature_list: metadata.use_feature_list,
    generated_by: metadata.generated_by,
    files,
    installed_skills: metadata.installed_skills,
  };
}

function mergeAppliedAgentModelAssignment({ existingManifest, metadata, report }) {
  const priorAgents = { ...(existingManifest?.agent_model_assignment?.agents ?? {}) };
  const selectedAgents = metadata.agent_model_assignment?.agents ?? {};

  for (const entry of report.applied) {
    const role = getBaseOpenCodeRoleForPath(entry.path);
    if (!role) continue;
    if (Object.hasOwn(selectedAgents, role)) priorAgents[role] = selectedAgents[role];
    else delete priorAgents[role];
  }

  const normalizedAgents = Object.fromEntries(Object.entries(priorAgents).sort(([left], [right]) => left.localeCompare(right)));
  if (Object.keys(normalizedAgents).length === 0) return null;
  return {
    agents: normalizedAgents,
    profile: metadata.agent_model_assignment?.profile ?? existingManifest?.agent_model_assignment?.profile ?? 'balanced',
    provider: metadata.provider,
    source: metadata.agent_model_assignment?.source ?? existingManifest?.agent_model_assignment?.source ?? 'manual_user',
  };
}

async function writeManifest({ existingManifestState, plan, report, repoRoot }) {
  const appliedEntries = await collectManifestEntries(report, repoRoot);
  const appliedEntryCount = Object.keys(appliedEntries).length;
  if (appliedEntryCount === 0 && !hasManifestMetadataCandidate(plan)) return;

  const metadata = resolveManifestMetadata(plan, existingManifestState?.manifest ?? null);
  metadata.agent_model_assignment = mergeAppliedAgentModelAssignment({
    existingManifest: existingManifestState?.manifest ?? null,
    metadata,
    report,
  });

  const manifest = buildManifest({
    existingManifest: existingManifestState?.manifest ?? null,
    metadata,
    appliedEntries,
  });
  if (appliedEntryCount === 0 && !existingManifestState?.manifest) return;
  if (appliedEntryCount === 0 && existingManifestState?.manifest && JSON.stringify(manifest) === JSON.stringify(existingManifestState.manifest)) {
    return;
  }
  const manifestContents = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  const manifestAbsolutePath = existingManifestState?.absolutePath ?? await resolveSafePath({
    checkParentOnly: true,
    label: 'manifest path',
    relativePath: MANIFEST_PATH,
    rootPath: repoRoot.path,
    rootRealPath: repoRoot.realPath,
  });

  await mkdir(dirname(manifestAbsolutePath), { recursive: true });
  await writeAtomically(manifestAbsolutePath, manifestContents);
  if (report.migration.planned) report.migration.persisted = true;
  report.manifest = {
    entry_count: Object.keys(manifest.files).length,
    path: MANIFEST_PATH,
    written: true,
    checksum: sha256(await readFile(manifestAbsolutePath)),
  };
}

async function evaluateWriteAction({ action, mode, renderedRoot, report, repoRoot }) {
  const renderedFile = await loadRenderedFile(action, renderedRoot);
  if (!renderedFile) {
    addBlocked(report, { path: action.path, reason: 'missing_rendered_file', type: action.type });
    return;
  }

  const targetPath = await resolveSafePath({
    checkParentOnly: true,
    label: 'target path',
    relativePath: action.path,
    rootPath: repoRoot.path,
    rootRealPath: repoRoot.realPath,
  });
  const targetKind = await getPathKind(targetPath);

  if (action.type === 'create') {
    if (targetKind !== null) {
      addBlocked(report, { current_kind: targetKind, path: action.path, reason: 'target_exists_at_apply', type: action.type });
      return;
    }
  }

  if (action.type === 'update') {
    if (action.ownership === SEEDED_MUTABLE) {
      addBlocked(report, { path: action.path, reason: 'seeded_mutable_update_forbidden', type: action.type });
      return;
    }
    if (targetKind === null) {
      addBlocked(report, { path: action.path, reason: 'target_missing_at_apply', type: action.type });
      return;
    }
    if (targetKind !== 'file') {
      addBlocked(report, { current_kind: targetKind, path: action.path, reason: 'target_not_regular_file', type: action.type });
      return;
    }

    const expectedChecksums = expectedChecksumsForAction(action);
    if (expectedChecksums.length > 0) {
      const currentChecksum = sha256(await readFile(targetPath));
      if (expectedChecksums.some((checksum) => checksum !== currentChecksum)) {
        addBlocked(report, {
          current_checksum: currentChecksum,
          expected_checksums: expectedChecksums,
          path: action.path,
          reason: 'runtime_checksum_mismatch',
          type: action.type,
        });
        return;
      }
    }
  }

  const entry = {
    bytes: renderedFile.contents.byteLength,
    path: action.path,
    ownership: action.ownership,
    ...(action.repair === true ? { repair: true } : {}),
    ...(typeof action.template === 'string' ? { template: action.template } : {}),
    type: action.type,
  };
  if (mode === 'apply') {
    try {
      await mkdir(dirname(targetPath), { recursive: true });
      await writeAtomically(targetPath, renderedFile.contents);
    } catch (error) {
      throw new Error(`Failed to write ${action.path}: ${error.message}`);
    }
  }
  addWriteResult(report, mode, entry);
}

export async function applyHarness({ mode, plan, renderedPath, repoPath }) {
  const repoRoot = { path: repoPath, realPath: await realpath(repoPath) };
  const renderedRoot = { path: renderedPath, realPath: await realpath(renderedPath) };
  const report = createReport({ mode, plan, renderedPath, repoPath });
  const manifestCandidateActions = hasManifestCandidateActions(plan.actions) || hasManifestMetadataCandidate(plan);
  const existingManifestState = manifestCandidateActions
    ? await loadExistingManifest(repoRoot)
    : null;

  if (existingManifestState?.manifest?.manifest_version === 1) {
    report.migration = { from: 1, planned: true, persisted: false, to: MANIFEST_VERSION };
  }

  if (mode === 'apply' && manifestCandidateActions) {
    resolveManifestMetadata(plan, existingManifestState?.manifest ?? null);
  }

  if (report.migration.planned) {
    await preflightLegacyStaticEntries({ manifest: existingManifestState.manifest, report, repoRoot });
  }

  try {
    for (const action of report.migration.planned && report.blocked.length > 0 ? [] : plan.actions) {
      if (action.generator || action.type === 'generator') {
        if (mode !== 'apply' || action.path !== MANIFEST_PATH) {
          addSkipped(report, { path: action.path, reason: 'generator_not_applied', type: action.type });
        }
        continue;
      }
      if (action.type === 'conflict' || action.type === 'skip') {
        addSkipped(report, { path: action.path, reason: action.reason ?? `${action.type}_not_applied`, type: action.type });
        continue;
      }
      await evaluateWriteAction({ action, mode, renderedRoot, report, repoRoot });
    }
  } catch (error) {
    if (mode === 'apply' && report.applied.length > 0 && manifestCandidateActions) {
      try {
        await writeManifest({ existingManifestState, plan, report, repoRoot });
      } catch (manifestError) {
        report.warnings.push(`Could not persist manifest after apply failure: ${manifestError.message}`);
      }
    }
    error.applyReport = finalizeReport(report);
    throw error;
  }

  if (mode === 'apply') {
    const migrationBlocked = report.migration.planned
      && (
        report.blocked.length > 0
        || plan.actions.some((action) => action.type === 'conflict' || action.reason === 'seeded_mutable_missing_requires_repair')
      );
    if (!migrationBlocked) await writeManifest({ existingManifestState, plan, report, repoRoot });
  }

  return finalizeReport(report);
}

function parseCliArgs(argv) {
  const args = { json: false, mode: null, plan: null, rendered: null, repo: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (['--mode', '--plan', '--rendered', '--repo'].includes(value)) {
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
  if (!args.rendered) throw new Error('Missing required --rendered <path> argument.');
  if (!args.mode) throw new Error('Missing required --mode <dry-run|apply> argument.');
  if (args.mode !== 'dry-run' && args.mode !== 'apply') throw new Error(`Unsupported mode: ${args.mode}`);
  return args;
}

function formatReport(report) {
  const lines = [
    `Mode: ${report.mode}`,
    `Plan mode: ${report.plan_mode}`,
    `Applied: ${report.summary.applied}`,
    `Blocked: ${report.summary.blocked}`,
    `Skipped: ${report.summary.skipped}`,
    `Would apply: ${report.summary.would_apply}`,
    `Models: ${report.agent_model_assignment.summary}`,
    `Manifest: ${report.manifest.written ? `wrote ${report.manifest.path} (${report.manifest.entry_count} entries)` : `not written (${report.manifest.path})`}`,
  ];
  for (const entry of report.agent_model_assignment.agents) lines.push(`  model ${entry.agent}: ${entry.model}`);
  for (const entry of report.applied) lines.push(`  applied ${entry.path}`);
  for (const entry of report.would_apply) lines.push(`  would apply ${entry.path}`);
  for (const entry of report.blocked) lines.push(`  blocked ${entry.path}: ${entry.reason}`);
  for (const entry of report.skipped) lines.push(`  skipped ${entry.path}: ${entry.reason}`);
  for (const warning of report.warnings) lines.push(`  warning ${warning}`);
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
  const renderedPath = resolve(args.rendered);
  const planPath = resolve(args.plan);

  if ((await getPathKind(repoPath)) !== 'directory') {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }
  if ((await getPathKind(renderedPath)) !== 'directory') {
    console.error(`Rendered path is not a directory: ${renderedPath}`);
    process.exitCode = 1;
    return;
  }

  let report;
  try {
    const plan = await loadPlan(planPath);
    report = await applyHarness({ mode: args.mode, plan, renderedPath, repoPath });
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
