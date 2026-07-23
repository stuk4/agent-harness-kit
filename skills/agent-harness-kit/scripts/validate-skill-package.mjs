#!/usr/bin/env node

import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = 'Usage: node scripts/validate-skill-package.mjs [--root <path>] [--json]';
const EXPECTED_SKILL_NAME = 'agent-harness-kit';
const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const PHASE_ORDER = {
  structure: 0,
  frontmatter: 1,
  fixtures: 2,
  scan: 3,
};
const REQUIRED_TOP_LEVEL_ARTIFACTS = [
  { kind: 'file', path: 'README.md' },
  { kind: 'file', path: 'SKILL.md' },
  { kind: 'directory', path: 'fixtures' },
  { kind: 'directory', path: 'references' },
  { kind: 'directory', path: 'schemas' },
  { kind: 'directory', path: 'scripts' },
  { kind: 'directory', path: 'templates' },
];
const REQUIRED_PACKAGE_FILES = [
  'schemas/installation-configuration.schema.json',
  'schemas/harness-manifest.schema.json',
  'scripts/apply-harness.mjs',
  'scripts/discover-models.mjs',
  'scripts/install-harness.mjs',
  'scripts/inspect-repo.mjs',
  'scripts/plan-install.mjs',
  'scripts/render-templates.mjs',
  'scripts/update-harness.mjs',
  'scripts/validate-harness.mjs',
  'scripts/validate-skill-package.mjs',
];
const SCAN_ROOTS = ['README.md', 'SKILL.md', 'references', 'schemas', 'scripts', 'templates'];
const SKIP_DIRECTORY_NAMES = new Set(['.git', 'node_modules']);
const SECRET_ASSIGNMENT_PATTERN = /\b(api[_-]?key|access[_-]?key|secret|client[_-]?secret|auth[_-]?token|token|password|passwd)\b\s*[:=]\s*(["'])?[A-Za-z0-9_\-\/=+]{12,}\2?/giu;
const SECRET_TOKEN_PATTERNS = [
  { kind: 'aws_access_key', regex: /\bAKIA[0-9A-Z]{16}\b/gu },
  { kind: 'github_token', regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/gu },
  { kind: 'openai_style_key', regex: /\bsk-[A-Za-z0-9]{20,}\b/gu },
  { kind: 'private_key_block', regex: new RegExp(['-{5}BEGIN ', '[A-Z ]*', 'PRIVATE KEY', '-{5}'].join(''), 'gu') },
];
const LOCAL_ABSOLUTE_PATH_PATTERNS = [
  { kind: 'macos_home', regex: /\/Users\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\- /]+/gu },
  { kind: 'linux_home', regex: /\/home\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\- /]+/gu },
  { kind: 'darwin_temp', regex: /\/var\/folders\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\- /]+/gu },
  { kind: 'darwin_private_temp', regex: /\/private\/var\/folders\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/[A-Za-z0-9._\- /]+/gu },
  { kind: 'windows_drive', regex: /\b[A-Za-z]:\\(?:[^\\\r\n"'`<>]+\\)+[^\\\r\n"'`<>]+/gu },
];
const ACTIVE_DOC_PATHS = new Set(['README.md', 'SKILL.md']);
const ACTIVE_DOC_HAZARD_PATTERNS = [
  {
    code: 'active_placeholder_metadata',
    message: 'Contains active placeholder package metadata or documentation.',
    regex: /<placeholder-package-name>|<skill-package-name>/gu,
    transformDetail: (_, matchedValue) => trimSnippet(matchedValue),
  },
  {
    code: 'active_skeleton_status',
    message: 'Contains outdated skeleton/future status for implemented package flows.',
    regex: /Usage \(future\)|This package is a skeleton|not yet functional/gu,
    transformDetail: (_, matchedValue) => trimSnippet(matchedValue),
  },
  {
    code: 'legacy_skill_command',
    message: 'Contains an obsolete legacy skill command contract.',
    regex: /^\s*skill (install|update|publish)\b.*$/gmu,
    transformDetail: (_, matchedValue) => trimSnippet(matchedValue),
  },
];

function compareIssues(left, right) {
  return (PHASE_ORDER[left.phase] - PHASE_ORDER[right.phase])
    || left.path.localeCompare(right.path)
    || (left.line ?? 0) - (right.line ?? 0)
    || left.code.localeCompare(right.code)
    || left.message.localeCompare(right.message)
    || (left.detail ?? '').localeCompare(right.detail ?? '');
}

function createIssue({ code, detail, line, message, path, phase, severity }) {
  return { code, detail, line, message, path, phase, severity };
}

function stripPhase(issue) {
  return {
    code: issue.code,
    ...(issue.detail ? { detail: issue.detail } : {}),
    ...(Number.isInteger(issue.line) ? { line: issue.line } : {}),
    path: issue.path,
    message: issue.message,
  };
}

function addIssue(collection, issue) {
  collection.push(issue);
}

function normalizeRelativePath(value) {
  return value.split(sep).join('/');
}

function parseCliArgs(argv) {
  const args = { json: false, root: null };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--json') {
      args.json = true;
      continue;
    }

    if (value === '--root') {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) throw new Error('Missing required --root <path> argument.');
      args.root = nextValue;
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${value}`);
  }

  return args;
}

function validatePackageRoot(rootPath, errors) {
  if (basename(rootPath) !== EXPECTED_SKILL_NAME) {
    addIssue(errors, createIssue({
      code: 'package_root_name_unexpected',
      message: `Package root directory name must be ${EXPECTED_SKILL_NAME}.`,
      path: '.',
      phase: 'structure',
      severity: 'error',
    }));
  }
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

async function readUtf8File(rootPath, relativePath, errors, phase) {
  const absolutePath = join(rootPath, relativePath);
  try {
    return await readFile(absolutePath, 'utf8');
  } catch (error) {
    addIssue(errors, createIssue({
      code: 'artifact_unreadable',
      message: 'Artifact could not be read.',
      path: relativePath,
      phase,
      severity: 'error',
      detail: error.message,
    }));
    return null;
  }
}

async function validateRequiredArtifacts(rootPath, errors) {
  for (const artifact of REQUIRED_TOP_LEVEL_ARTIFACTS) {
    const kind = await getPathKind(join(rootPath, artifact.path));
    if (kind === null) {
      addIssue(errors, createIssue({
        code: 'required_artifact_missing',
        message: `Required ${artifact.kind} is missing.`,
        path: artifact.path,
        phase: 'structure',
        severity: 'error',
      }));
      continue;
    }

    if (kind !== artifact.kind) {
      addIssue(errors, createIssue({
        code: 'required_artifact_wrong_kind',
        message: `Required path exists as ${kind}, not ${artifact.kind}.`,
        path: artifact.path,
        phase: 'structure',
        severity: 'error',
      }));
    }
  }

  for (const relativePath of REQUIRED_PACKAGE_FILES) {
    const kind = await getPathKind(join(rootPath, relativePath));
    if (kind === null) {
      addIssue(errors, createIssue({
        code: 'required_artifact_missing',
        message: 'Required package file is missing.',
        path: relativePath,
        phase: 'structure',
        severity: 'error',
      }));
      continue;
    }

    if (kind !== 'file') {
      addIssue(errors, createIssue({
        code: 'required_artifact_wrong_kind',
        message: `Required path exists as ${kind}, not file.`,
        path: relativePath,
        phase: 'structure',
        severity: 'error',
      }));
    }
  }
}

function parseFrontmatterDocument(source) {
  const lines = source.split(/\r?\n/);
  if (lines[0] !== '---') {
    return { fields: null, issue: 'missing_frontmatter' };
  }

  const closingIndex = lines.findIndex((line, index) => index > 0 && line === '---');
  if (closingIndex === -1) {
    return { fields: null, issue: 'unterminated_frontmatter' };
  }

  const fields = new Map();
  for (const rawLine of lines.slice(1, closingIndex)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;

    const separatorIndex = rawLine.indexOf(':');
    if (separatorIndex === -1) continue;

    const key = rawLine.slice(0, separatorIndex).trim();
    const rawValue = rawLine.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, '').trim();
    if (!fields.has(key)) fields.set(key, value);
  }

  return { fields, issue: null };
}

async function validateSkillFrontmatter(rootPath, errors) {
  if ((await getPathKind(join(rootPath, 'SKILL.md'))) !== 'file') return;

  const source = await readUtf8File(rootPath, 'SKILL.md', errors, 'frontmatter');
  if (source === null) return;

  const parsed = parseFrontmatterDocument(source);
  if (parsed.issue === 'missing_frontmatter') {
    addIssue(errors, createIssue({
      code: 'skill_frontmatter_missing',
      message: 'SKILL.md must start with frontmatter delimited by --- lines.',
      path: 'SKILL.md',
      phase: 'frontmatter',
      severity: 'error',
    }));
    return;
  }

  if (parsed.issue === 'unterminated_frontmatter') {
    addIssue(errors, createIssue({
      code: 'skill_frontmatter_unterminated',
      message: 'SKILL.md frontmatter is missing a closing --- delimiter.',
      path: 'SKILL.md',
      phase: 'frontmatter',
      severity: 'error',
    }));
    return;
  }

  for (const field of ['name', 'description']) {
    const value = parsed.fields.get(field);
    if (typeof value !== 'string' || value.trim() === '') {
      addIssue(errors, createIssue({
        code: 'skill_frontmatter_field_missing',
        message: `SKILL.md frontmatter must include a non-empty ${field} field.`,
        path: `SKILL.md#${field}`,
        phase: 'frontmatter',
        severity: 'error',
      }));
    }
  }

  const name = parsed.fields.get('name');
  if (typeof name === 'string' && name.trim() !== '') {
    if (name.length > 64 || !SKILL_NAME_PATTERN.test(name) || name.startsWith('-') || name.endsWith('-') || name.includes('--')) {
      addIssue(errors, createIssue({
        code: 'skill_frontmatter_name_invalid',
        message: 'SKILL.md frontmatter name must use lowercase letters, numbers, and single hyphens only.',
        path: 'SKILL.md#name',
        phase: 'frontmatter',
        severity: 'error',
      }));
    }

    if (name !== EXPECTED_SKILL_NAME) {
      addIssue(errors, createIssue({
        code: 'skill_frontmatter_name_unexpected',
        message: `SKILL.md frontmatter name must be ${EXPECTED_SKILL_NAME} for this package.`,
        path: 'SKILL.md#name',
        phase: 'frontmatter',
        severity: 'error',
      }));
    }

    if (name !== basename(rootPath)) {
      addIssue(errors, createIssue({
        code: 'skill_frontmatter_name_parent_mismatch',
        message: 'SKILL.md frontmatter name must match the parent directory name.',
        path: 'SKILL.md#name',
        phase: 'frontmatter',
        severity: 'error',
      }));
    }
  }

  const description = parsed.fields.get('description');
  if (typeof description === 'string' && description.length > 1024) {
    addIssue(errors, createIssue({
      code: 'skill_frontmatter_description_too_long',
      message: 'SKILL.md frontmatter description must be at most 1024 characters.',
      path: 'SKILL.md#description',
      phase: 'frontmatter',
      severity: 'error',
    }));
  }
}

async function validateFixturesDirectory(rootPath, errors) {
  if ((await getPathKind(join(rootPath, 'fixtures'))) !== 'directory') return;

  let entries;
  try {
    entries = await readdir(join(rootPath, 'fixtures'), { withFileTypes: true });
  } catch (error) {
    addIssue(errors, createIssue({
      code: 'artifact_unreadable',
      message: 'Artifact could not be read.',
      path: 'fixtures',
      phase: 'fixtures',
      severity: 'error',
      detail: error.message,
    }));
    return;
  }

  const distributableEntries = entries
    .map((entry) => entry.name)
    .filter((name) => name !== '.gitkeep')
    .sort((left, right) => left.localeCompare(right));

  if (distributableEntries.length === 0) {
    addIssue(errors, createIssue({
      code: 'fixtures_not_publication_ready',
      message: 'fixtures/ must contain at least one file or directory other than .gitkeep.',
      path: 'fixtures',
      phase: 'fixtures',
      severity: 'error',
    }));
  }
}

async function collectScanFiles(rootPath, relativePath, results) {
  const kind = await getPathKind(join(rootPath, relativePath));
  if (kind === null || kind === 'other') return;
  if (kind === 'file') {
    results.push(relativePath);
    return;
  }

  let entries;
  try {
    entries = await readdir(join(rootPath, relativePath), { withFileTypes: true });
  } catch {
    results.push(relativePath);
    return;
  }

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (SKIP_DIRECTORY_NAMES.has(entry.name)) continue;

    const childRelativePath = normalizeRelativePath(join(relativePath, entry.name));
    if (entry.isDirectory()) {
      await collectScanFiles(rootPath, childRelativePath, results);
      continue;
    }

    if (entry.isFile()) results.push(childRelativePath);
  }
}

function isLikelyText(contents) {
  return !contents.includes(0);
}

function getLineNumber(source, index) {
  return source.slice(0, index).split(/\r?\n/u).length;
}

function trimSnippet(value) {
  return value.trim().replace(/\s+/gu, ' ').slice(0, 120);
}

function collectPatternMatches({ code, message, path, phase, regex, source, transformDetail }) {
  const findings = [];
  regex.lastIndex = 0;

  for (const match of source.matchAll(regex)) {
    const matchedValue = match[0];
    const index = match.index ?? 0;
    findings.push(createIssue({
      code,
      detail: transformDetail(match, matchedValue),
      line: getLineNumber(source, index),
      message,
      path,
      phase,
      severity: 'error',
    }));
  }

  return findings;
}

async function scanArtifacts(rootPath, errors, summary) {
  const scanFiles = [];
  for (const relativePath of SCAN_ROOTS) {
    await collectScanFiles(rootPath, relativePath, scanFiles);
  }

  const orderedFiles = [...new Set(scanFiles)].sort((left, right) => left.localeCompare(right));
  summary.files_scanned = orderedFiles.length;

  for (const relativePath of orderedFiles) {
    let contents;
    try {
      contents = await readFile(join(rootPath, relativePath));
    } catch (error) {
      addIssue(errors, createIssue({
        code: 'artifact_unreadable',
        message: 'Artifact could not be read.',
        path: relativePath,
        phase: 'scan',
        severity: 'error',
        detail: error.message,
      }));
      continue;
    }

    if (!isLikelyText(contents)) continue;
    const source = contents.toString('utf8');

    for (const pattern of LOCAL_ABSOLUTE_PATH_PATTERNS) {
      for (const issue of collectPatternMatches({
        code: 'obvious_local_absolute_path',
        message: 'Contains an obvious local absolute path.',
        path: relativePath,
        phase: 'scan',
        regex: pattern.regex,
        source,
        transformDetail: (_, matchedValue) => `${pattern.kind}: ${trimSnippet(matchedValue)}`,
      })) {
        addIssue(errors, issue);
      }
    }

    for (const issue of collectPatternMatches({
      code: 'obvious_secret',
      message: 'Contains an obvious secret assignment pattern.',
      path: relativePath,
      phase: 'scan',
      regex: SECRET_ASSIGNMENT_PATTERN,
      source,
      transformDetail: (match) => `${String(match[1]).toLowerCase()}:redacted`,
    })) {
      addIssue(errors, issue);
    }

    for (const pattern of SECRET_TOKEN_PATTERNS) {
      for (const issue of collectPatternMatches({
        code: 'obvious_secret',
        message: 'Contains an obvious secret token or private key pattern.',
        path: relativePath,
        phase: 'scan',
        regex: pattern.regex,
        source,
        transformDetail: () => `${pattern.kind}:redacted`,
      })) {
        addIssue(errors, issue);
      }
    }

    if (ACTIVE_DOC_PATHS.has(relativePath)) {
      for (const pattern of ACTIVE_DOC_HAZARD_PATTERNS) {
        for (const issue of collectPatternMatches({
          code: pattern.code,
          message: pattern.message,
          path: relativePath,
          phase: 'scan',
          regex: pattern.regex,
          source,
          transformDetail: pattern.transformDetail,
        })) {
          addIssue(errors, issue);
        }
      }
    }
  }
}

function finalizeReport({ errors, rootPath, summary, warnings }) {
  errors.sort(compareIssues);
  warnings.sort(compareIssues);

  return {
    valid: errors.length === 0,
    root: rootPath,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
      files_scanned: summary.files_scanned,
    },
    errors: errors.map(stripPhase),
    warnings: warnings.map(stripPhase),
  };
}

export async function validateSkillPackage(rootPath = process.cwd()) {
  const errors = [];
  const warnings = [];
  const summary = { files_scanned: 0 };

  validatePackageRoot(rootPath, errors);
  await validateRequiredArtifacts(rootPath, errors);
  await validateSkillFrontmatter(rootPath, errors);
  await validateFixturesDirectory(rootPath, errors);
  await scanArtifacts(rootPath, errors, summary);

  return finalizeReport({ errors, rootPath, summary, warnings });
}

export function formatValidationReport(report) {
  const lines = [
    `Root: ${report.root}`,
    `Valid: ${report.valid ? 'yes' : 'no'}`,
    'Errors:',
    ...(report.errors.length === 0
      ? ['  - none']
      : report.errors.map((issue) => {
        const suffix = [issue.line ? `line ${issue.line}` : null, issue.detail ?? null]
          .filter(Boolean)
          .join('; ');
        return `  - error ${issue.path}: ${issue.message}${suffix ? ` (${suffix})` : ''}`;
      })),
    'Warnings:',
    ...(report.warnings.length === 0
      ? ['  - none']
      : report.warnings.map((issue) => {
        const suffix = [issue.line ? `line ${issue.line}` : null, issue.detail ?? null]
          .filter(Boolean)
          .join('; ');
        return `  - warning ${issue.path}: ${issue.message}${suffix ? ` (${suffix})` : ''}`;
      })),
    `Summary: errors=${report.summary.errors}, warnings=${report.summary.warnings}, files_scanned=${report.summary.files_scanned}`,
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

  const rootPath = resolve(args.root ?? process.cwd());
  let rootStats;
  try {
    rootStats = await lstat(rootPath);
  } catch {
    console.error(`Package root does not exist: ${rootPath}`);
    process.exitCode = 1;
    return;
  }

  if (!rootStats.isDirectory()) {
    console.error(`Package root is not a directory: ${rootPath}`);
    process.exitCode = 1;
    return;
  }

  let report;
  try {
    report = await validateSkillPackage(rootPath);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  process.stdout.write(args.json ? `${JSON.stringify(report, null, 2)}\n` : `${formatValidationReport(report)}\n`);
  process.exitCode = report.valid ? 0 : 2;
}

const isDirectRun = process.argv[1] && relative(resolve(process.argv[1]), fileURLToPath(import.meta.url)) === '';
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
