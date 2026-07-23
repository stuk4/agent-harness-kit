#!/usr/bin/env node

import { lstat, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectRepoType } from './lib/stack-detection.mjs';

const LOCKFILE_SIGNALS = [['pnpm-lock.yaml', 'pnpm'], ['package-lock.json', 'npm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun'], ['bun.lock', 'bun']];
const SUPPORTED_PROVIDERS = [{ name: 'opencode', signals: ['.opencode/agents/', '.opencode/package.json', 'opencode.json', 'opencode.jsonc'] }];
const RELEVANT_PATHS = ['AGENTS.md', '.agent-harness/manifest.json', 'api/', 'app/api/', 'backend/', 'components/', 'docs/architecture.md', 'docs/conventions.md', 'docs/verification.md', 'feature_list.json', 'functions/', 'package.json', 'pages/', 'pages/api/', 'progress/', 'public/', 'server/', 'src/api/', 'src/components/', 'src/pages/', 'src/server/', 'src/ui/', ...LOCKFILE_SIGNALS.map(([file]) => file), ...SUPPORTED_PROVIDERS.flatMap((provider) => provider.signals)];

const USAGE = 'Usage: node scripts/inspect-repo.mjs --repo <path> [--json]';

function sortStrings(values) {
  return [...values].sort((left, right) => left.localeCompare(right));
}

async function getPathKind(basePath, relativePath) {
  try {
    const stats = await lstat(join(basePath, relativePath));
    if (stats.isDirectory()) return 'directory';
    if (stats.isFile()) return 'file';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function collectKnownPaths(repoPath) {
  const knownPaths = new Map();
  await Promise.all(
    RELEVANT_PATHS.map(async (relativePath) => {
      const kind = await getPathKind(repoPath, relativePath);
      if (kind) knownPaths.set(relativePath, kind);
    }),
  );
  return knownPaths;
}

async function readPackageJson(repoPath, knownPaths, warnings) {
  if (!knownPaths.has('package.json')) return null;
  try {
    const contents = await readFile(join(repoPath, 'package.json'), 'utf8');
    return JSON.parse(contents);
  } catch {
    warnings.push('package.json could not be parsed as JSON; falling back to directory-name defaults where needed.');
    return null;
  }
}

function buildCommand(packageManager, packageJson, scriptName) {
  const script = packageJson?.scripts?.[scriptName];
  if (typeof script !== 'string' || script.trim() === '') return null;
  if (packageManager === 'npm') return `npm run ${scriptName}`;
  if (packageManager === 'pnpm') return `pnpm ${scriptName}`;
  if (packageManager === 'yarn') return `yarn ${scriptName}`;
  if (packageManager === 'bun') return `bun run ${scriptName}`;
  return script.trim();
}

function detectPackageManager(knownPaths, warnings) {
  const matches = LOCKFILE_SIGNALS.filter(([relativePath]) => knownPaths.has(relativePath));
  if (matches.length === 0) return 'none';
  if (matches.length > 1) {
    const [selected, ...additional] = matches;
    warnings.push(`Additional package manager signals detected: ${additional.map(([file]) => file).join(', ')}. Selected ${selected[1]} from ${selected[0]}.`);
  }
  return matches[0][1];
}

function detectProvider(knownPaths, detectedFiles, warnings) {
  const matches = SUPPORTED_PROVIDERS
    .map((provider) => ({
      provider: provider.name,
      signals: provider.signals.filter((relativePath) => knownPaths.has(relativePath)),
    }))
    .filter((match) => match.signals.length > 0);
  for (const match of matches) {
    for (const signal of match.signals) detectedFiles.add(signal);
  }
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    warnings.push(`Multiple supported provider signals detected: ${matches.map((match) => match.provider).join(', ')}. Selected ${matches[0].provider}.`);
  }
  return matches[0].provider;
}

export async function inspectRepository(repoPath) {
  const warnings = [];
  const unknowns = [];
  const detectedFiles = new Set();
  const knownPaths = await collectKnownPaths(repoPath);
  for (const relativePath of knownPaths.keys()) detectedFiles.add(relativePath);
  const packageJson = await readPackageJson(repoPath, knownPaths, warnings);
  const packageManager = detectPackageManager(knownPaths, warnings);
  const { repoType } = detectRepoType({ packageJson, hasPath: (relativePath) => knownPaths.has(relativePath) });
  const repoTypeUserInputRequired = repoType === 'generic';
  const projectName = typeof packageJson?.name === 'string' && packageJson.name.trim() !== '' ? packageJson.name.trim() : basename(repoPath);
  const aiProvider = detectProvider(knownPaths, detectedFiles, warnings);
  const providerSelectionRequired = aiProvider === null;
  const harnessCreationBlocked = providerSelectionRequired;
  const useFeatureList = knownPaths.has('feature_list.json');
  if (repoTypeUserInputRequired) unknowns.push('Repository type remains unresolved from available evidence; user input is required before repo-specific harness decisions can proceed.');
  if (packageManager === 'none') unknowns.push('Package manager remains unresolved because no supported lockfile was detected.');
  if (providerSelectionRequired) unknowns.push('A compatible AI/code provider must be selected or enabled before harness creation can proceed.');
  const operationalDocs = {
    architecture: knownPaths.has('docs/architecture.md'),
    conventions: knownPaths.has('docs/conventions.md'),
    verification: knownPaths.has('docs/verification.md'),
  };
  const harnessSignals = [knownPaths.has('AGENTS.md'), useFeatureList, knownPaths.has('progress/'), knownPaths.has('.agent-harness/manifest.json'), ...Object.values(operationalDocs)];
  return {
    project_name: projectName,
    repo_type: repoType,
    repo_type_user_input_required: repoTypeUserInputRequired,
    package_manager: packageManager,
    lint_command: buildCommand(packageManager, packageJson, 'lint'),
    build_command: buildCommand(packageManager, packageJson, 'build'),
    test_command: buildCommand(packageManager, packageJson, 'test'),
    type_check_command: buildCommand(packageManager, packageJson, 'typecheck') ?? buildCommand(packageManager, packageJson, 'type-check'),
    start_command: buildCommand(packageManager, packageJson, 'start'),
    ai_provider: aiProvider,
    use_feature_list: useFeatureList,
    provider_selection_required: providerSelectionRequired,
    harness_creation_blocked: harnessCreationBlocked,
    harness_presence: {
      agents_md: knownPaths.has('AGENTS.md'),
      feature_list: useFeatureList,
      progress_dir: knownPaths.has('progress/'),
      manifest: knownPaths.has('.agent-harness/manifest.json'),
      operational_docs: operationalDocs,
      any: harnessSignals.some(Boolean),
    },
    detected_files: sortStrings(detectedFiles),
    unknowns: sortStrings(unknowns),
    warnings: sortStrings(warnings),
  };
}

function formatBoolean(value) {
  return value ? 'yes' : 'no';
}

function formatList(values) {
  if (values.length === 0) return ['  - (none)'];
  return values.map((value) => `  - ${value}`);
}

export function formatInspectionReport(report) {
  return [
    `Project name: ${report.project_name}`,
    `Repo type: ${report.repo_type}`,
    `Repo type user input required: ${formatBoolean(report.repo_type_user_input_required)}`,
    `Package manager: ${report.package_manager}`,
    `Lint command: ${report.lint_command ?? 'null'}`,
    `Build command: ${report.build_command ?? 'null'}`,
    `Test command: ${report.test_command ?? 'null'}`,
    `Type-check command: ${report.type_check_command ?? 'null'}`,
    `Start command: ${report.start_command ?? 'null'}`,
    `AI provider: ${report.ai_provider ?? 'null'}`,
    `Use feature list: ${formatBoolean(report.use_feature_list)}`,
    `Provider selection required: ${formatBoolean(report.provider_selection_required)}`,
    `Harness creation blocked: ${formatBoolean(report.harness_creation_blocked)}`,
    'Harness presence:',
    `  - AGENTS.md: ${formatBoolean(report.harness_presence.agents_md)}`,
    `  - feature_list.json: ${formatBoolean(report.harness_presence.feature_list)}`,
    `  - progress/: ${formatBoolean(report.harness_presence.progress_dir)}`,
    `  - .agent-harness/manifest.json: ${formatBoolean(report.harness_presence.manifest)}`,
    `  - docs/architecture.md: ${formatBoolean(report.harness_presence.operational_docs.architecture)}`,
    `  - docs/conventions.md: ${formatBoolean(report.harness_presence.operational_docs.conventions)}`,
    `  - docs/verification.md: ${formatBoolean(report.harness_presence.operational_docs.verification)}`,
    'Detected files:',
    ...formatList(report.detected_files),
    'Unknowns:',
    ...formatList(report.unknowns),
    'Warnings:',
    ...formatList(report.warnings),
  ].join('\n');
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

  if (!args.repo) {
    throw new Error('Missing required --repo <path> argument.');
  }

  return args;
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
  const report = await inspectRepository(repoPath);
  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  process.stdout.write(`${formatInspectionReport(report)}\n`);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
