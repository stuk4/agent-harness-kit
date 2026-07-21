import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../inspect-repo.mjs', import.meta.url));

async function writeRepoFiles(basePath, files) {
  await Promise.all(
    Object.entries(files).map(async ([relativePath, contents]) => {
      const targetPath = join(basePath, relativePath);
      await mkdir(dirname(targetPath), { recursive: true });
      await writeFile(targetPath, contents);
    }),
  );
}

async function snapshotTree(basePath, prefix = '') {
  const entries = await readdir(join(basePath, prefix), { withFileTypes: true });
  const lines = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      lines.push(`${relativePath}/:dir`);
      lines.push(...await snapshotTree(basePath, relativePath));
      continue;
    }
    const contents = await readFile(join(basePath, relativePath));
    const checksum = createHash('sha256').update(contents).digest('hex');
    lines.push(`${relativePath}:file:${checksum}`);
  }
  return lines;
}

test('detects backend evidence, harness presence, commands, and provider signals without mutating the repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'inspect-repo-backend-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({
      name: 'sample-api',
      scripts: {
        lint: 'eslint .',
        build: 'tsc -p tsconfig.json',
        test: 'node --test',
      },
      dependencies: {
        express: '^1.0.0',
      },
    }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    'yarn.lock': '# extra signal\n',
    'AGENTS.md': '# Agents\n',
    'feature_list.json': '{"features":[]}',
    'progress/current.md': '# Current\n',
    '.agent-harness/manifest.json': '{}',
    'docs/architecture.md': '# Architecture\n',
    'docs/conventions.md': '# Conventions\n',
    'docs/verification.md': '# Verification\n',
    '.opencode/agents/leader.md': '# Leader\n',
    'server/index.js': 'export default true;\n',
  });

  const before = await snapshotTree(repoPath);
  const { stdout, stderr } = await execFileAsync(process.execPath, [cliPath, '--repo', repoPath, '--json']);
  const after = await snapshotTree(repoPath);
  const report = JSON.parse(stdout);
  assert.deepEqual(after, before);
  assert.equal(stderr, '');
  assert.deepEqual(
    {
      project_name: report.project_name,
      repo_type: report.repo_type,
      repo_type_user_input_required: report.repo_type_user_input_required,
      package_manager: report.package_manager,
      lint_command: report.lint_command,
      build_command: report.build_command,
      test_command: report.test_command,
      ai_provider: report.ai_provider,
      provider_selection_required: report.provider_selection_required,
      harness_creation_blocked: report.harness_creation_blocked,
      use_feature_list: report.use_feature_list,
    },
    {
      project_name: 'sample-api',
      repo_type: 'backend',
      repo_type_user_input_required: false,
      package_manager: 'pnpm',
      lint_command: 'pnpm lint',
      build_command: 'pnpm build',
      test_command: 'pnpm test',
      ai_provider: 'opencode',
      provider_selection_required: false,
      harness_creation_blocked: false,
      use_feature_list: true,
    },
  );
  assert.equal(report.harness_presence.any, true);
  assert.deepEqual(report.detected_files, [...report.detected_files].sort((left, right) => left.localeCompare(right)));
  assert.match(report.warnings[0], /Additional package manager signals detected:/);
});

test('falls back conservatively when provider and package-manager signals are missing or malformed', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'inspect-repo-generic-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await writeRepoFiles(repoPath, {
    'package.json': '{ invalid json\n',
    'README.md': '# Repo\n',
  });

  const before = await snapshotTree(repoPath);
  const { stdout } = await execFileAsync(process.execPath, [cliPath, '--repo', repoPath, '--json']);
  const humanRun = await execFileAsync(process.execPath, [cliPath, '--repo', repoPath]);
  const after = await snapshotTree(repoPath);
  const report = JSON.parse(stdout);
  assert.deepEqual(after, before);
  assert.deepEqual(
    {
      project_name: report.project_name,
      repo_type: report.repo_type,
      repo_type_user_input_required: report.repo_type_user_input_required,
      package_manager: report.package_manager,
      lint_command: report.lint_command,
      build_command: report.build_command,
      test_command: report.test_command,
      ai_provider: report.ai_provider,
      provider_selection_required: report.provider_selection_required,
      harness_creation_blocked: report.harness_creation_blocked,
      use_feature_list: report.use_feature_list,
    },
    {
      project_name: basename(repoPath),
      repo_type: 'generic',
      repo_type_user_input_required: true,
      package_manager: 'none',
      lint_command: null,
      build_command: null,
      test_command: null,
      ai_provider: null,
      provider_selection_required: true,
      harness_creation_blocked: true,
      use_feature_list: false,
    },
  );
  assert.match(report.unknowns.join('\n'), /compatible AI\/code provider/);
  assert.match(report.unknowns.join('\n'), /user input is required/);
  assert.match(report.warnings.join('\n'), /package\.json could not be parsed as JSON/);
  assert.match(humanRun.stdout, /Repo type user input required: yes/);
});
