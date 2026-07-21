#!/usr/bin/env node

import { lstat, readFile } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isChecksum, sha256 } from './lib/checksum.mjs';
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
  MANIFEST_PATH,
];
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
];
const TEMPLATE_PATTERN = /^templates\/(base|providers)\/.+\.tmpl$/;
const GENERATOR_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const PHASE_ORDER = { required: 0, feature_list: 1, manifest: 2 };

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

async function validateRequiredFiles({ errors, repoPath }) {
  const requiredKinds = new Map();

  for (const relativePath of REQUIRED_FILES) {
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

  return requiredKinds;
}

async function validateFeatureList({ errors, repoPath, warnings }) {
  const absolutePath = join(repoPath, FEATURE_LIST_PATH);
  if ((await getPathKind(absolutePath)) !== 'file') return;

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
      return;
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
    return;
  }

  if (!Array.isArray(parsed.features)) {
    addIssue(errors, createIssue({
      code: 'feature_list_missing_features',
      message: 'feature_list.json must contain a features array.',
      path: `${FEATURE_LIST_PATH}#features`,
      phase: 'feature_list',
      severity: 'error',
    }));
    return;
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

    if (
      validStatuses
      && Object.hasOwn(feature, 'status')
      && !validStatuses.has(feature.status)
    ) {
      addIssue(warnings, createIssue({
        code: 'feature_status_not_listed',
        message: `Status ${JSON.stringify(feature.status)} is not listed in _meta.rules.valid_status.`,
        path: `${pointer}.status`,
        phase: 'feature_list',
        severity: 'warning',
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

  if (Object.hasOwn(manifest, 'manifest_version') && (!Number.isInteger(manifest.manifest_version) || manifest.manifest_version < 1)) {
    addIssue(errors, createIssue({
      code: 'manifest_invalid_manifest_version',
      message: 'manifest_version must be an integer >= 1.',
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

async function validateManifest({ errors, repoPath, summary }) {
  const absolutePath = join(repoPath, MANIFEST_PATH);
  if ((await getPathKind(absolutePath)) !== 'file') return;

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
      return;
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
    return;
  }

  validateManifestScalarFields({ errors, manifest });

  if (!Object.hasOwn(manifest, 'files')) return;
  if (!isPlainObject(manifest.files)) {
    addIssue(errors, createIssue({
      code: 'manifest_invalid_files',
      message: 'Manifest files must be a JSON object.',
      path: `${MANIFEST_PATH}#files`,
      phase: 'manifest',
      severity: 'error',
    }));
    return;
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

    const normalizedEntry = { checksum: null, checksumValid: false, path: normalizedPath };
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
    if (currentChecksum !== entry.checksum) {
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

export async function validateHarness(repoPath) {
  const errors = [];
  const warnings = [];
  const summary = { managed_files_checked: 0 };

  await validateRequiredFiles({ errors, repoPath });
  await validateFeatureList({ errors, repoPath, warnings });
  await validateManifest({ errors, repoPath, summary });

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
