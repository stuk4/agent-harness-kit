#!/usr/bin/env node

import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isChecksum, sha256 } from './lib/checksum.mjs';
import { expectedOwnership, MANIFEST_VERSION, OWNERSHIP_CLASSES, SEEDED_MUTABLE } from './lib/manifest-ownership.mjs';
import { normalizeInstallationConfiguration } from './lib/installation-configuration.mjs';
import { configurationChecksum, INSTALL_REPORT_PATH } from './lib/install-report.mjs';
import {
  OPENCODE_LSP_CONFIG_PATH,
  OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
  parseOpenCodeConfig,
  validateMinimalOpenCodeLspConfig,
} from './lib/opencode-config.mjs';

const USAGE = 'Usage: node scripts/validate-harness.mjs --repo <path> [--json]';
const MANIFEST_PATH = '.agent-harness/manifest.json';
const FEATURE_LIST_PATH = 'feature_list.json';
const REQUIRED_FILES = [
  'AGENTS.md',
  'feature_list.json',
  'CHECKPOINTS.md',
  'docs/architecture.md',
  'docs/conventions.md',
  'docs/verification.md',
  'progress/current.md',
  'progress/history.md',
  '.agents/scripts/refresh-skill-registry.mjs',
  '.agents/skill-registry.md',
  MANIFEST_PATH,
];
const REQUIRED_DIRECTORIES = ['progress/archive'];
const REQUIRED_BASE_ROLES = ['explorer', 'implementer', 'leader', 'repository-steward', 'reviewer', 'spec-builder'];
const EXPECTED_TEMPERATURES = { explorer: '0.0', implementer: '0.2', leader: '0.3', 'repository-steward': '0.1', reviewer: '0.0', 'spec-builder': '0.3' };
const MANIFEST_REQUIRED_FIELDS = [
  'manifest_version',
  'harness_version',
  'provider',
  'repo_type',
  'variant',
  'use_feature_list',
  'generated_by',
  'files',
  'installed_skills',
  'configuration',
];
const TEMPLATE_PATTERN = /^templates\/(base|providers)\/.+\.tmpl$/;
const GENERATOR_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const PHASE_ORDER = { required: 0, feature_list: 1, manifest: 2, provider: 3, content: 4, registry: 5, progress: 6, report: 7 };
const REPORT_METADATA_PATTERN = /<!-- agent-harness-install-report: (\{[^\n]+\}) -->/u;
const REPORT_REQUIRED_SECTIONS = [
  'Tool And Harness Versions', 'Operation And Final Status', 'Approved Decisions',
  'Command States', 'Model Policy', 'Detection Replacements', 'Unresolved Decisions',
  'Actions', 'Conflicts', 'Repairs', 'Manifest Migration', 'Temporary Workspace Cleanup',
  'Validation', 'Applied Before Later Failure', 'Reload Required', 'Named-Agent Handoff',
  'Next Safe Step',
];

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function compareIssues(left, right) {
  return (PHASE_ORDER[left.phase] - PHASE_ORDER[right.phase])
    || left.path.localeCompare(right.path)
    || left.code.localeCompare(right.code)
    || left.message.localeCompare(right.message);
}

function createIssue({ code, message, path, phase, severity }) {
  return { code, message, path, phase, severity };
}

function stripPhase(issue) {
  return {
    code: issue.code,
    path: issue.path,
    message: issue.message,
  };
}

function addIssue(collection, issue) {
  collection.push(issue);
}

async function getPathKind(targetPath) {
  try {
    const stats = await lstat(targetPath);
    if (stats.isFile()) return 'file';
    if (stats.isDirectory()) return 'directory';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function readUtf8File(absolutePath, relativePath) {
  try {
    return await readFile(absolutePath, 'utf8');
  } catch (error) {
    throw new Error(`Could not read ${relativePath}: ${error.message}`);
  }
}

async function readBinaryFile(absolutePath, relativePath) {
  try {
    return await readFile(absolutePath);
  } catch (error) {
    throw new Error(`Could not read ${relativePath}: ${error.message}`);
  }
}

function normalizeManagedPath(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Managed file path must be a non-empty string.');
  }

  if (value !== value.trim() || value.includes('\\') || value.startsWith('./')) {
    throw new Error(`Unsafe managed file path: ${value}`);
  }

  const normalized = posix.normalize(value);
  if (
    normalized !== value
    || normalized === ''
    || normalized === '.'
    || normalized.endsWith('/')
    || /^[A-Za-z]:\//.test(normalized)
    || normalized.startsWith('/')
    || normalized.startsWith('../')
    || normalized.includes('/../')
  ) {
    throw new Error(`Unsafe managed file path: ${value}`);
  }

  return normalized;
}

function parseCliArgs(argv) {
  const args = { json: false, repo: null };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (value === '--repo') {
      const repoValue = argv[index + 1] ?? null;
      if (!repoValue || repoValue.startsWith('--')) {
        throw new Error('Missing required --repo <path> argument.');
      }
      args.repo = repoValue;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }

  if (!args.repo) throw new Error('Missing required --repo <path> argument.');
  return args;
}

async function validateRequiredFiles({ errors, repoPath, requireInstallReport }) {
  const requiredKinds = new Map();

  for (const relativePath of [...REQUIRED_FILES, ...(requireInstallReport ? [INSTALL_REPORT_PATH] : [])]) {
    const absolutePath = join(repoPath, relativePath);
    const kind = await getPathKind(absolutePath);
    requiredKinds.set(relativePath, kind);

    if (kind === null) {
      addIssue(errors, createIssue({
        code: 'required_file_missing',
        message: 'Required harness file is missing.',
        path: relativePath,
        phase: 'required',
        severity: 'error',
      }));
      continue;
    }

    if (kind !== 'file') {
      addIssue(errors, createIssue({
        code: 'required_file_not_file',
        message: `Required harness path exists as ${kind}, not a file.`,
        path: relativePath,
        phase: 'required',
        severity: 'error',
      }));
    }
  }

  for (const relativePath of REQUIRED_DIRECTORIES) {
    const kind = await getPathKind(join(repoPath, relativePath));
    requiredKinds.set(relativePath, kind);
    if (kind !== 'directory') {
      addIssue(errors, createIssue({
        code: kind === null ? 'required_directory_missing' : 'required_directory_not_directory',
        message: kind === null ? 'Required harness directory is missing.' : `Required harness path exists as ${kind}, not a directory.`,
        path: relativePath,
        phase: 'required',
        severity: 'error',
      }));
    }
  }

  return requiredKinds;
}

async function validateFeatureList({ errors, repoPath, warnings }) {
  const absolutePath = join(repoPath, FEATURE_LIST_PATH);
  if ((await getPathKind(absolutePath)) !== 'file') return null;

  let parsed;
  try {
    parsed = JSON.parse(await readUtf8File(absolutePath, FEATURE_LIST_PATH));
  } catch (error) {
    if (error instanceof SyntaxError) {
      addIssue(errors, createIssue({
        code: 'feature_list_invalid_json',
        message: 'feature_list.json is not valid JSON.',
        path: FEATURE_LIST_PATH,
        phase: 'feature_list',
        severity: 'error',
      }));
      return null;
    }
    throw error;
  }

  if (!isPlainObject(parsed)) {
    addIssue(errors, createIssue({
      code: 'feature_list_invalid_shape',
      message: 'feature_list.json top-level value must be an object.',
      path: FEATURE_LIST_PATH,
      phase: 'feature_list',
      severity: 'error',
    }));
    return null;
  }

  if (!Array.isArray(parsed.features)) {
    addIssue(errors, createIssue({
      code: 'feature_list_missing_features',
      message: 'feature_list.json must contain a features array.',
      path: `${FEATURE_LIST_PATH}#features`,
      phase: 'feature_list',
      severity: 'error',
    }));
    return null;
  }

  const validStatuses = Array.isArray(parsed?._meta?.rules?.valid_status)
    ? new Set(parsed._meta.rules.valid_status.filter((status) => typeof status === 'string'))
    : null;
  let inProgressCount = 0;

  for (const [index, feature] of parsed.features.entries()) {
    const pointer = `${FEATURE_LIST_PATH}#features[${index}]`;
    if (!isPlainObject(feature)) {
      addIssue(errors, createIssue({
        code: 'feature_list_invalid_feature',
        message: 'Feature entries must be JSON objects.',
        path: pointer,
        phase: 'feature_list',
        severity: 'error',
      }));
      continue;
    }

    if (feature.status === 'in_progress') inProgressCount += 1;

    if (!Object.hasOwn(feature, 'status') || !validStatuses || !validStatuses.has(feature.status)) {
      addIssue(errors, createIssue({
        code: 'feature_status_invalid',
        message: `Status ${JSON.stringify(feature.status)} is not listed in _meta.rules.valid_status.`,
        path: `${pointer}.status`,
        phase: 'feature_list',
        severity: 'error',
      }));
    }
  }

  if (inProgressCount > 1) {
    addIssue(errors, createIssue({
      code: 'feature_list_multiple_in_progress',
      message: `feature_list.json contains ${inProgressCount} features with status "in_progress".`,
      path: FEATURE_LIST_PATH,
      phase: 'feature_list',
      severity: 'error',
    }));
  }
  return parsed;
}

function validateManifestScalarFields({ errors, manifest }) {
  for (const field of MANIFEST_REQUIRED_FIELDS) {
    if (!Object.hasOwn(manifest, field)) {
      addIssue(errors, createIssue({
        code: 'manifest_missing_field',
        message: `Manifest is missing required field ${field}.`,
        path: `${MANIFEST_PATH}#${field}`,
        phase: 'manifest',
        severity: 'error',
      }));
    }
  }

  if (Object.hasOwn(manifest, 'manifest_version') && manifest.manifest_version !== MANIFEST_VERSION) {
    addIssue(errors, createIssue({
      code: 'manifest_invalid_manifest_version',
      message: `manifest_version must equal ${MANIFEST_VERSION}.`,
      path: `${MANIFEST_PATH}#manifest_version`,
      phase: 'manifest',
      severity: 'error',
    }));
  }

  for (const field of ['harness_version', 'provider', 'repo_type', 'variant', 'generated_by']) {
    if (Object.hasOwn(manifest, field) && (typeof manifest[field] !== 'string' || manifest[field].trim() === '')) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_string_field',
        message: `${field} must be a non-empty string.`,
        path: `${MANIFEST_PATH}#${field}`,
        phase: 'manifest',
        severity: 'error',
      }));
    }
  }

  if (Object.hasOwn(manifest, 'use_feature_list') && typeof manifest.use_feature_list !== 'boolean') {
    addIssue(errors, createIssue({
      code: 'manifest_invalid_use_feature_list',
      message: 'use_feature_list must be a boolean.',
      path: `${MANIFEST_PATH}#use_feature_list`,
      phase: 'manifest',
      severity: 'error',
    }));
  }

  if (manifest.provider !== 'opencode') {
    addIssue(errors, createIssue({ code: 'manifest_unsupported_provider', message: 'Installed harness provider must equal opencode.', path: `${MANIFEST_PATH}#provider`, phase: 'manifest', severity: 'error' }));
  }
  if (!['backend', 'frontend', 'fullstack', 'generic'].includes(manifest.repo_type) || manifest.variant !== manifest.repo_type) {
    addIssue(errors, createIssue({ code: 'manifest_variant_mismatch', message: 'Manifest repo_type and variant must be the same supported repository type.', path: MANIFEST_PATH, phase: 'manifest', severity: 'error' }));
  }
  if (manifest.generated_by !== 'skill-create-harness' || manifest.use_feature_list !== true) {
    addIssue(errors, createIssue({ code: 'manifest_identity_invalid', message: 'Manifest generated_by and use_feature_list fields do not match the installed harness contract.', path: MANIFEST_PATH, phase: 'manifest', severity: 'error' }));
  }

  if (Object.hasOwn(manifest, 'installed_skills')) {
    if (!Array.isArray(manifest.installed_skills)) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_installed_skills',
        message: 'installed_skills must be an array.',
        path: `${MANIFEST_PATH}#installed_skills`,
        phase: 'manifest',
        severity: 'error',
      }));
    } else {
      for (const [index, skill] of manifest.installed_skills.entries()) {
        if (typeof skill !== 'string' || skill.trim() === '') {
          addIssue(errors, createIssue({
            code: 'manifest_invalid_installed_skill',
            message: 'installed_skills entries must be non-empty strings.',
            path: `${MANIFEST_PATH}#installed_skills[${index}]`,
            phase: 'manifest',
            severity: 'error',
          }));
        }
      }
    }
  }
}

async function validateManifest({ errors, repoPath, requireInstallReport, summary }) {
  const absolutePath = join(repoPath, MANIFEST_PATH);
  if ((await getPathKind(absolutePath)) !== 'file') return null;

  let manifest;
  try {
    manifest = JSON.parse(await readUtf8File(absolutePath, MANIFEST_PATH));
  } catch (error) {
    if (error instanceof SyntaxError) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_json',
        message: 'Manifest is not valid JSON.',
        path: MANIFEST_PATH,
        phase: 'manifest',
        severity: 'error',
      }));
      return null;
    }
    throw error;
  }

  if (!isPlainObject(manifest)) {
    addIssue(errors, createIssue({
      code: 'manifest_invalid_shape',
      message: 'Manifest top-level value must be an object.',
      path: MANIFEST_PATH,
      phase: 'manifest',
      severity: 'error',
    }));
    return null;
  }

  validateManifestScalarFields({ errors, manifest });

  if (Object.hasOwn(manifest, 'configuration')) {
    try {
      const generatedAgents = isPlainObject(manifest.files)
        ? Object.keys(manifest.files)
          .map((path) => path.match(/^\.opencode\/agents\/([a-z0-9-]+)\.md$/u)?.[1] ?? null)
          .filter(Boolean)
        : [];
      const normalized = normalizeInstallationConfiguration(manifest.configuration, { generatedAgents });
      if (!normalized.ready) throw new Error(`pending decisions: ${normalized.pending_decisions.join(', ')}`);
      if (normalized.configuration.ai_provider !== manifest.provider || normalized.configuration.repo_type !== manifest.repo_type) {
        throw new Error('configuration provider/repo_type must match manifest provider/repo_type');
      }
    } catch (error) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_configuration',
        message: `Manifest configuration is not a complete approved configuration: ${error.message}`,
        path: `${MANIFEST_PATH}#configuration`,
        phase: 'manifest',
        severity: 'error',
      }));
    }
  }

  if (!Object.hasOwn(manifest, 'files')) return manifest;
  if (!isPlainObject(manifest.files)) {
    addIssue(errors, createIssue({
      code: 'manifest_invalid_files',
      message: 'Manifest files must be a JSON object.',
      path: `${MANIFEST_PATH}#files`,
      phase: 'manifest',
      severity: 'error',
    }));
    return manifest;
  }

  const seenPaths = new Set();
  const managedEntries = [];
  for (const rawPath of Object.keys(manifest.files).sort((left, right) => left.localeCompare(right))) {
    const entry = manifest.files[rawPath];
    let normalizedPath;

    try {
      normalizedPath = normalizeManagedPath(rawPath);
    } catch {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_managed_path',
        message: `Managed file path ${JSON.stringify(rawPath)} is not a normalized repository-relative path.`,
        path: `${MANIFEST_PATH}#files`,
        phase: 'manifest',
        severity: 'error',
      }));
      continue;
    }

    if (normalizedPath === MANIFEST_PATH) {
      addIssue(errors, createIssue({
        code: 'manifest_manages_itself',
        message: 'Manifest files must not include .agent-harness/manifest.json.',
        path: MANIFEST_PATH,
        phase: 'manifest',
        severity: 'error',
      }));
      continue;
    }

    if (seenPaths.has(normalizedPath)) {
      addIssue(errors, createIssue({
        code: 'manifest_duplicate_managed_path',
        message: `Multiple manifest entries normalize to ${normalizedPath}.`,
        path: `${MANIFEST_PATH}#files`,
        phase: 'manifest',
        severity: 'error',
      }));
      continue;
    }
    seenPaths.add(normalizedPath);

    const normalizedEntry = { checksum: null, checksumValid: false, ownership: null, path: normalizedPath };
    managedEntries.push(normalizedEntry);

    if (!isPlainObject(entry)) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_file_entry',
        message: 'Managed file entries must be JSON objects.',
        path: normalizedPath,
        phase: 'manifest',
        severity: 'error',
      }));
      continue;
    }

    if (!isChecksum(entry.checksum)) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_checksum',
        message: 'Manifest entry checksum must use the canonical sha256 format.',
        path: normalizedPath,
        phase: 'manifest',
        severity: 'error',
      }));
    } else {
      normalizedEntry.checksum = entry.checksum;
      normalizedEntry.checksumValid = true;
    }

    if (!OWNERSHIP_CLASSES.includes(entry.ownership) || entry.ownership !== expectedOwnership(normalizedPath)) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_ownership',
        message: `Manifest entry ownership must equal ${expectedOwnership(normalizedPath)}.`,
        path: normalizedPath,
        phase: 'manifest',
        severity: 'error',
      }));
    } else {
      normalizedEntry.ownership = entry.ownership;
    }

    if (entry.template !== undefined && (typeof entry.template !== 'string' || !TEMPLATE_PATTERN.test(entry.template))) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_template',
        message: 'Manifest template must reference templates/base or templates/providers and end with .tmpl.',
        path: normalizedPath,
        phase: 'manifest',
        severity: 'error',
      }));
    }

    if (entry.generator !== undefined && (typeof entry.generator !== 'string' || !GENERATOR_PATTERN.test(entry.generator))) {
      addIssue(errors, createIssue({
        code: 'manifest_invalid_generator',
        message: 'Manifest generator must be a lowercase slug.',
        path: normalizedPath,
        phase: 'manifest',
        severity: 'error',
      }));
    }

    if (entry.template === undefined && entry.generator === undefined) {
      addIssue(errors, createIssue({
        code: 'manifest_missing_entry_source',
        message: 'Manifest entries must include template or generator metadata.',
        path: normalizedPath,
        phase: 'manifest',
        severity: 'error',
      }));
    }
  }

  managedEntries.sort((left, right) => left.path.localeCompare(right.path));
  summary.managed_files_checked = managedEntries.length;

  const requiredManagedPaths = [
    'AGENTS.md', 'feature_list.json', 'CHECKPOINTS.md', 'docs/architecture.md',
    'docs/conventions.md', 'docs/verification.md', 'progress/current.md',
    'progress/history.md', 'progress/archive/.gitkeep',
    '.agents/scripts/refresh-skill-registry.mjs', '.agents/skill-registry.md',
    ...(requireInstallReport ? [INSTALL_REPORT_PATH] : []),
  ];
  for (const path of requiredManagedPaths) {
    if (!Object.hasOwn(manifest.files, path)) {
      addIssue(errors, createIssue({ code: 'manifest_required_entry_missing', message: 'Installer-owned required artifact is missing from the manifest.', path, phase: 'manifest', severity: 'error' }));
    }
  }
  for (const role of REQUIRED_BASE_ROLES) {
    const path = `.opencode/agents/${role}.md`;
    if (!Object.hasOwn(manifest.files, path)) {
      addIssue(errors, createIssue({ code: 'manifest_required_agent_missing', message: 'Required OpenCode agent is missing from the manifest.', path, phase: 'manifest', severity: 'error' }));
    }
  }

  for (const entry of managedEntries) {
    const absoluteManagedPath = join(repoPath, entry.path);
    const kind = await getPathKind(absoluteManagedPath);
    if (kind === null) {
      addIssue(errors, createIssue({
        code: 'managed_file_missing',
        message: 'Managed file listed in manifest is missing.',
        path: entry.path,
        phase: 'manifest',
        severity: 'error',
      }));
      continue;
    }

    if (kind !== 'file') {
      addIssue(errors, createIssue({
        code: 'managed_file_not_file',
        message: `Managed path exists as ${kind}, not a file.`,
        path: entry.path,
        phase: 'manifest',
        severity: 'error',
      }));
      continue;
    }

    if (!entry.checksumValid) continue;

    const currentBytes = await readBinaryFile(absoluteManagedPath, entry.path);
    const currentChecksum = sha256(currentBytes);
    if (currentChecksum !== entry.checksum && entry.ownership !== SEEDED_MUTABLE) {
      addIssue(errors, createIssue({
        code: 'managed_checksum_mismatch',
        message: 'Current checksum does not match manifest checksum.',
        path: entry.path,
        phase: 'manifest',
        severity: 'error',
      }));
    }

    if (entry.path === OPENCODE_LSP_CONFIG_PATH) {
      const manifestEntry = manifest.files[entry.path];
      if (manifestEntry?.template === OPENCODE_LSP_CONFIG_TEMPLATE_PATH) {
        const parsedConfig = parseOpenCodeConfig(currentBytes.toString('utf8'), entry.path);
        if (parsedConfig.errors.length > 0) {
          addIssue(errors, createIssue({
            code: 'opencode_config_invalid_json',
            message: parsedConfig.errors[0],
            path: entry.path,
            phase: 'manifest',
            severity: 'error',
          }));
          continue;
        }

        for (const message of validateMinimalOpenCodeLspConfig(parsedConfig.value, entry.path)) {
          addIssue(errors, createIssue({
            code: 'opencode_config_invalid',
            message,
            path: entry.path,
            phase: 'manifest',
            severity: 'error',
          }));
        }
      }
    }
  }
  return manifest;
}

function addSimpleError(errors, phase, code, path, message) {
  addIssue(errors, createIssue({ code, message, path, phase, severity: 'error' }));
}

function parseAgentFrontmatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u);
  if (!match) return null;
  const fields = {};
  let section = null;
  for (const line of match[1].split(/\r?\n/u)) {
    const top = line.match(/^([a-z_]+):(?:\s*(.*))?$/u);
    if (top) {
      section = top[1];
      if (top[2]) fields[section] = top[2].trim();
      else fields[section] = {};
      continue;
    }
    const nested = line.match(/^\s{2}([a-z_]+):\s*(\S+)\s*$/u);
    if (nested && section && isPlainObject(fields[section])) fields[section][nested[1]] = nested[2];
    else if (line.trim() && !line.trim().startsWith('#')) return null;
  }
  return fields;
}

async function validateOpenCode({ errors, manifest, repoPath }) {
  if (!manifest || !isPlainObject(manifest.files) || !isPlainObject(manifest.configuration)) return;
  const directory = join(repoPath, '.opencode/agents');
  if (await getPathKind(directory) !== 'directory') {
    addSimpleError(errors, 'provider', 'opencode_agent_directory_missing', '.opencode/agents', 'Required OpenCode agent directory is missing.');
    return;
  }
  const diskRoles = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name.slice(0, -3))
    .sort((left, right) => left.localeCompare(right));
  const manifestRoles = Object.keys(manifest.files)
    .map((path) => path.match(/^\.opencode\/agents\/([a-z0-9-]+)\.md$/u)?.[1] ?? null)
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
  if (JSON.stringify(diskRoles) !== JSON.stringify(manifestRoles)) {
    addSimpleError(errors, 'provider', 'opencode_inventory_manifest_mismatch', '.opencode/agents', 'OpenCode disk inventory must exactly match manifest agent inventory.');
  }
  for (const role of REQUIRED_BASE_ROLES) {
    if (!diskRoles.includes(role)) addSimpleError(errors, 'provider', 'opencode_required_role_missing', `.opencode/agents/${role}.md`, 'Required base OpenCode role is missing.');
  }
  const policy = manifest.configuration.model_policy;
  const assignedRoles = policy?.mode === 'per_agent' ? Object.keys(policy.agents ?? {}).sort((a, b) => a.localeCompare(b)) : [];
  if (policy?.mode === 'per_agent' && JSON.stringify(assignedRoles) !== JSON.stringify(diskRoles)) {
    addSimpleError(errors, 'provider', 'opencode_model_inventory_mismatch', `${MANIFEST_PATH}#configuration.model_policy.agents`, 'Per-agent model policy must exactly cover the installed agent inventory.');
  }
  const roleClauses = {
    leader: [/Never implement product files/u, /Close only after reviewer `APPROVED` and explicit user approval/u],
    reviewer: [/Never edit product files/u, /APPROVED \| CHANGES_REQUESTED/u],
    explorer: [/read-only evidence/iu, /Never edit product files/u],
    'repository-steward': [/Editable Allowlist/u, /Everything else is read-only/u],
    'spec-builder': [/only this named role may create feature entries/iu, /Do not implement/u],
    implementer: [/Implement exactly one/u, /Do not mark the feature `done`/u],
  };
  for (const role of diskRoles) {
    const path = `.opencode/agents/${role}.md`;
    const source = await readUtf8File(join(repoPath, path), path);
    const frontmatter = parseAgentFrontmatter(source);
    if (!frontmatter || !['primary', 'subagent'].includes(frontmatter.mode)) {
      addSimpleError(errors, 'provider', 'opencode_frontmatter_invalid', path, 'Agent must have parseable YAML frontmatter with an allowed OpenCode mode.');
      continue;
    }
    if (frontmatter.temperature !== EXPECTED_TEMPERATURES[role]) addSimpleError(errors, 'provider', 'opencode_temperature_mismatch', path, 'Agent temperature differs from the approved role temperature.');
    const expectedModel = policy?.mode === 'per_agent' ? policy.agents?.[role] : undefined;
    if (expectedModel === undefined ? Object.hasOwn(frontmatter, 'model') : frontmatter.model !== expectedModel) {
      addSimpleError(errors, 'provider', 'opencode_model_policy_mismatch', path, expectedModel ? 'Agent model does not match its approved assignment.' : 'Provider-default policy requires model frontmatter to be absent.');
    }
    if (!isPlainObject(frontmatter.permission) || frontmatter.permission.read !== 'allow') addSimpleError(errors, 'provider', 'opencode_permission_invalid', path, 'Agent permission frontmatter must include read: allow.');
    for (const clause of roleClauses[role] ?? []) {
      if (!clause.test(source)) addSimpleError(errors, 'provider', 'opencode_role_clause_missing', path, `Required ${role} ownership clause is missing.`);
    }
    if (!/external (?:maintenance )?actor/iu.test(source) || !/(?:restart OpenCode|fresh session)/iu.test(source) || !/generic\s+assistant/iu.test(source)) {
      addSimpleError(errors, 'provider', 'opencode_handoff_clause_missing', path, 'Agent must preserve external-maintenance handoff, reload, and no-generic-fallback clauses.');
    }
  }
}

async function validateRegistry({ errors, manifest, repoPath }) {
  const path = '.agents/skill-registry.md';
  if (await getPathKind(join(repoPath, path)) !== 'file' || !manifest) return;
  const source = await readUtf8File(join(repoPath, path), path);
  const entries = [...source.matchAll(/^\| `([a-z0-9]+(?:-[a-z0-9]+)*)` \| .*? \| (project|user) \| `([^`]+\/SKILL\.md)` \|$/gmu)]
    .map((match) => ({ name: match[1], path: match[3], scope: match[2] }));
  const names = entries.map((entry) => entry.name);
  if (JSON.stringify(names) !== JSON.stringify([...names].sort((a, b) => a.localeCompare(b))) || new Set(names).size !== names.length) {
    addSimpleError(errors, 'registry', 'skill_registry_not_deterministic', path, 'Registry skill names must be unique and sorted.');
  }
  for (const skill of manifest.installed_skills ?? []) {
    if (!names.includes(skill)) addSimpleError(errors, 'registry', 'installed_skill_missing_from_registry', path, `Installed skill ${skill} is absent from the registry.`);
  }
  for (const entry of entries.filter((value) => value.scope === 'project')) {
    if (!entry.path.startsWith('./') || await getPathKind(resolve(repoPath, entry.path)) !== 'file') addSimpleError(errors, 'registry', 'skill_registry_path_unresolved', path, `Registry path for ${entry.name} is not a readable project skill.`);
  }
}

async function validateGeneratedContent({ errors, manifest, repoPath }) {
  if (!manifest?.configuration) return;
  const paths = ['AGENTS.md', 'CHECKPOINTS.md', 'docs/architecture.md', 'docs/conventions.md', 'docs/verification.md', ...REQUIRED_BASE_ROLES.map((role) => `.opencode/agents/${role}.md`)];
  const sources = [];
  for (const path of paths) if (await getPathKind(join(repoPath, path)) === 'file') sources.push([path, await readUtf8File(join(repoPath, path), path)]);
  const combined = sources.map(([, source]) => source).join('\n');
  for (const [path, source] of sources) {
    if (/\{\{[a-z0-9_]+\}\}/iu.test(source)) addSimpleError(errors, 'content', 'unresolved_placeholder', path, 'Generated file contains an unresolved placeholder.');
    for (const fence of source.matchAll(/```(?:bash|sh|shell)\s*\n([\s\S]*?)```/giu)) {
      const command = fence[1].trim();
      if (!command || /^(?:null|undefined)$/iu.test(command)) addSimpleError(errors, 'content', 'invalid_executable_command', path, 'Executable command block is empty, null, or undefined.');
    }
    for (const reference of source.matchAll(/`((?:\.agents|\.opencode|docs|progress)\/[A-Za-z0-9._/-]+)`/gu)) {
      const target = reference[1];
      if (target.endsWith('/') || target.includes('*') || target.includes('<') || /_(?:feature|topic|report)/u.test(target)) continue;
      if (await getPathKind(join(repoPath, target)) === null) addSimpleError(errors, 'content', 'mandatory_local_reference_missing', path, `Referenced local path is absent: ${target}`);
    }
  }
  for (const [name, command] of Object.entries(manifest.configuration.commands)) {
    if (command.state === 'configured' && !combined.includes(command.command)) addSimpleError(errors, 'content', 'configured_command_missing', 'docs/verification.md', `Configured command ${name} is absent from generated instructions.`);
    if (command.state === 'not_configured' && !combined.includes('No configurado — confirmado por el usuario.')) addSimpleError(errors, 'content', 'command_state_documentation_missing', 'docs/verification.md', `Not-configured command ${name} is not documented.`);
  }
  if (!/reviewer `APPROVED` and explicit user approval/u.test(combined)) addSimpleError(errors, 'content', 'closeout_clause_missing', 'AGENTS.md', 'Closeout must require reviewer approval and explicit user approval.');
  if (manifest.repo_type === 'generic') {
    const architecture = sources.find(([path]) => path === 'docs/architecture.md')?.[1] ?? '';
    if (/^The repository (?:uses|has|implements) .*(?:controller|database|frontend|backend|scheduler|ingestion)/imu.test(architecture)) addSimpleError(errors, 'content', 'generic_architecture_assumption', 'docs/architecture.md', 'Generic architecture contains an affirmative stack assumption.');
  }
  const context = manifest.configuration.architecture_context;
  if (context) {
    const architecture = sources.find(([path]) => path === 'docs/architecture.md')?.[1] ?? '';
    const entry = manifest.files?.['docs/architecture.md'];
    const sourceMatchesSeed = entry?.checksum === sha256(Buffer.from(architecture));
    if (sourceMatchesSeed) {
      for (const heading of ['Approved Architecture Summary', 'Observed Structure', 'Approved Decisions', 'Constraints', 'Unknowns And Follow-Up Questions']) {
        if (!architecture.includes(`## ${heading}`)) addSimpleError(errors, 'content', 'architecture_context_section_missing', 'docs/architecture.md', `Seeded architecture document is missing ${heading}.`);
      }
      for (const value of [context.summary, ...context.observed_structure, ...context.approved_decisions, ...context.constraints, ...context.unknowns]) {
        if (!architecture.includes(value)) addSimpleError(errors, 'content', 'architecture_context_value_missing', 'docs/architecture.md', 'Seeded architecture document omits approved architecture context.');
      }
    }
  }
}

function parseCurrentState(source) {
  const status = source.match(/(?:^Status:\s*|^## Status\s*\n)([^\n]+)/mu)?.[1]?.trim().toLowerCase() ?? '';
  return { idle: status === 'idle', source, status };
}

async function validateProgressRelationships({ errors, featureList, repoPath }) {
  if (!featureList?.features || await getPathKind(join(repoPath, 'progress/current.md')) !== 'file') return;
  const currentSource = await readUtf8File(join(repoPath, 'progress/current.md'), 'progress/current.md');
  const current = parseCurrentState(currentSource);
  const active = featureList.features.filter((feature) => feature.status === 'in_progress');
  if (active.length === 1) {
    const feature = active[0];
    if (current.idle || !new RegExp(`(?:^|\\D)${String(feature.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\D|$)`, 'u').test(current.source) || !current.source.includes(feature.name)) {
      addSimpleError(errors, 'progress', 'progress_active_feature_mismatch', 'progress/current.md', 'Current progress must identify the sole in-progress feature ID and name and must not be idle.');
    }
  } else if (active.length === 0 && !current.idle) {
    addSimpleError(errors, 'progress', 'progress_not_idle', 'progress/current.md', 'Current progress must be idle when no feature is in progress.');
  }
  const entries = await readdir(join(repoPath, 'progress'), { withFileTypes: true });
  const reports = entries.filter((entry) => entry.isFile() && /^(impl|steward|review)_([0-9]+)_[a-z0-9_]+\.md$/u.test(entry.name));
  const ids = new Set(featureList.features.map((feature) => String(feature.id)));
  const phases = new Map();
  for (const report of reports) {
    const [, phase, id] = report.name.match(/^(impl|steward|review)_([0-9]+)_/u);
    if (!ids.has(id)) addSimpleError(errors, 'progress', 'progress_report_unknown_feature', `progress/${report.name}`, 'Current lifecycle report references an unknown feature.');
    if (!phases.has(id)) phases.set(id, new Set());
    phases.get(id).add(phase);
    if (phase === 'review') {
      const source = await readUtf8File(join(repoPath, 'progress', report.name), `progress/${report.name}`);
      if (/\bAPPROVED\b/u.test(source) && active.length === 1 && String(active[0].id) !== id) addSimpleError(errors, 'progress', 'review_active_feature_mismatch', `progress/${report.name}`, 'Approved review does not reference the active feature.');
    }
  }
  for (const [id, phaseSet] of phases) if (phaseSet.has('review') && !phaseSet.has('impl')) addSimpleError(errors, 'progress', 'review_without_implementation', 'progress', `Feature ${id} has a current review report without a current implementation report.`);
}

async function validateInstallReport({ errors, manifest, repoPath }) {
  const reportPath = join(repoPath, INSTALL_REPORT_PATH);
  if ((await getPathKind(reportPath)) !== 'file') return;
  const source = await readUtf8File(reportPath, INSTALL_REPORT_PATH);
  if (manifest?.configuration?.architecture_context) {
    if (!source.includes('## Architecture Context') || !source.includes(manifest.configuration.architecture_context.summary)) {
      addSimpleError(errors, 'report', 'install_report_architecture_context_mismatch', INSTALL_REPORT_PATH, 'Install report does not summarize the approved architecture context.');
    }
    if (!source.includes('Architecture context did not authorize application-code changes.')) {
      addSimpleError(errors, 'report', 'install_report_architecture_safety_missing', INSTALL_REPORT_PATH, 'Install report omits the architecture application-code safety boundary.');
    }
  }
  for (const section of REPORT_REQUIRED_SECTIONS) {
    if (!source.includes(`## ${section}`)) {
      addIssue(errors, createIssue({ code: 'install_report_missing_section', message: `Install report is missing section ${section}.`, path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
    }
  }
  const match = source.match(REPORT_METADATA_PATTERN);
  if (!match) {
    addIssue(errors, createIssue({ code: 'install_report_missing_metadata', message: 'Install report is missing machine-checkable coherence metadata.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
    return;
  }
  let metadata;
  try { metadata = JSON.parse(match[1]); } catch {
    addIssue(errors, createIssue({ code: 'install_report_invalid_metadata', message: 'Install report coherence metadata is invalid JSON.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
    return;
  }
  const expected = {
    configuration_checksum: manifest?.configuration ? configurationChecksum(manifest.configuration) : null,
    provider: manifest?.provider,
    repo_type: manifest?.repo_type,
  };
  for (const [field, value] of Object.entries(expected)) {
    if (metadata[field] !== value) {
      addIssue(errors, createIssue({ code: 'install_report_manifest_mismatch', message: `Install report ${field} does not match the manifest.`, path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
    }
  }
  if (!['complete', 'partial', 'failed'].includes(metadata.status)) {
    addIssue(errors, createIssue({ code: 'install_report_invalid_status', message: 'Install report status must be complete, partial, or failed.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
  }
  if (metadata.status === 'complete' && metadata.authorized_partial !== false) {
    addIssue(errors, createIssue({ code: 'install_report_invalid_partial_state', message: 'A complete report cannot claim authorized partial state.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
  }
  if (!Array.isArray(metadata.action_paths) || metadata.action_paths.some((path) => typeof path !== 'string' || !manifest?.files?.[path] && path !== MANIFEST_PATH)) {
    addIssue(errors, createIssue({ code: 'install_report_action_mismatch', message: 'Install report action paths must correspond to the manifest or manifest metadata action.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
  }
  if (metadata.status === 'complete' && !/## Unresolved Decisions\s*\n\s*- none/iu.test(source)) {
    addIssue(errors, createIssue({ code: 'install_report_unresolved_complete', message: 'A complete report must have no unresolved decisions.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
  }
  if (!/reload_required: true/iu.test(source) || !/(?:Quit and restart OpenCode|fresh session)/iu.test(source)) {
    addIssue(errors, createIssue({ code: 'install_report_reload_missing', message: 'Install report must require OpenCode restart or a fresh session.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
  }
  if (!/Target: named_harness_agents/iu.test(source) || !/external installer must not perform project lifecycle work/iu.test(source)) {
    addIssue(errors, createIssue({ code: 'install_report_handoff_missing', message: 'Install report must preserve named-agent handoff and external lifecycle prohibition.', path: INSTALL_REPORT_PATH, phase: 'report', severity: 'error' }));
  }
}

function finalizeReport({ errors, repoPath, summary, warnings }) {
  errors.sort(compareIssues);
  warnings.sort(compareIssues);

  return {
    valid: errors.length === 0,
    repo: repoPath,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
      managed_files_checked: summary.managed_files_checked,
    },
    errors: errors.map(stripPhase),
    warnings: warnings.map(stripPhase),
  };
}

export async function validateHarness(repoPath, { requireInstallReport = true } = {}) {
  const errors = [];
  const warnings = [];
  const summary = { managed_files_checked: 0 };

  await validateRequiredFiles({ errors, repoPath, requireInstallReport });
  const featureList = await validateFeatureList({ errors, repoPath, warnings });
  const manifest = await validateManifest({ errors, repoPath, requireInstallReport, summary });
  await validateOpenCode({ errors, manifest, repoPath });
  await validateRegistry({ errors, manifest, repoPath });
  await validateGeneratedContent({ errors, manifest, repoPath });
  await validateProgressRelationships({ errors, featureList, repoPath });
  if (requireInstallReport) await validateInstallReport({ errors, manifest, repoPath });

  if (requireInstallReport && errors.length > 0 && manifest && await getPathKind(join(repoPath, INSTALL_REPORT_PATH)) === 'file') {
    const source = await readUtf8File(join(repoPath, INSTALL_REPORT_PATH), INSTALL_REPORT_PATH);
    if (/"status":"complete"/u.test(source)) addSimpleError(errors, 'report', 'install_report_false_complete', INSTALL_REPORT_PATH, 'Install report claims complete while installed-harness validation fails.');
  }

  return finalizeReport({ errors, repoPath, summary, warnings });
}

export function formatValidationReport(report) {
  const lines = [
    `Repo: ${report.repo}`,
    `Valid: ${report.valid ? 'yes' : 'no'}`,
    'Errors:',
    ...(report.errors.length === 0
      ? ['  - none']
      : report.errors.map((issue) => `  - error ${issue.path}: ${issue.message}`)),
    'Warnings:',
    ...(report.warnings.length === 0
      ? ['  - none']
      : report.warnings.map((issue) => `  - warning ${issue.path}: ${issue.message}`)),
    `Summary: errors=${report.summary.errors}, warnings=${report.summary.warnings}, managed_files_checked=${report.summary.managed_files_checked}`,
  ];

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
  let repoStats;
  try {
    repoStats = await lstat(repoPath);
  } catch {
    console.error(`Repository path does not exist: ${repoPath}`);
    process.exitCode = 1;
    return;
  }

  if (!repoStats.isDirectory()) {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }

  let report;
  try {
    report = await validateHarness(repoPath);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  process.stdout.write(args.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatValidationReport(report)}\n`);
  process.exitCode = report.valid ? 0 : 2;
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
