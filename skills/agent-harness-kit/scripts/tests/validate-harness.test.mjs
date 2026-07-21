import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { formatMinimalOpenCodeLspConfig, OPENCODE_LSP_CONFIG_PATH, OPENCODE_LSP_CONFIG_TEMPLATE_PATH } from '../lib/opencode-config.mjs';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../validate-harness.mjs', import.meta.url));
const MANIFEST_PATH = '.agent-harness/manifest.json';
const TEMPLATE_BY_PATH = {
  'AGENTS.md': 'templates/base/AGENTS.md.tmpl',
  'CHECKPOINTS.md': 'templates/base/CHECKPOINTS.md.tmpl',
  'docs/architecture.md': 'templates/base/docs/architecture.md.tmpl',
  'docs/conventions.md': 'templates/base/docs/conventions.md.tmpl',
  'docs/verification.md': 'templates/base/docs/verification.md.tmpl',
  'feature_list.json': 'templates/base/feature_list.json.tmpl',
  'progress/current.md': 'templates/base/progress/current.md.tmpl',
  'progress/history.md': 'templates/base/progress/history.md.tmpl',
};

function sha256(contents) {
  return `sha256:${createHash('sha256').update(contents).digest('hex')}`;
}

function defaultFeatureList() {
  return `${JSON.stringify({
    _meta: {
      rules: {
        valid_status: ['pending', 'in_progress', 'done', 'blocked'],
      },
    },
    features: [
      { id: 1, name: 'alpha', status: 'done' },
      { id: 2, name: 'beta', status: 'pending' },
    ],
  }, null, 2)}\n`;
}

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
  const directoryPath = prefix ? join(basePath, prefix) : basePath;
  const entries = await readdir(directoryPath, { withFileTypes: true });
  const lines = [];

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      lines.push(`${relativePath}/:dir`);
      lines.push(...await snapshotTree(basePath, relativePath));
      continue;
    }

    const contents = await readFile(join(basePath, relativePath));
    lines.push(`${relativePath}:file:${sha256(contents)}`);
  }

  return lines;
}

async function runCli(args, expectFailure = false) {
  try {
    const result = await execFileAsync(process.execPath, [cliPath, ...args]);
    return { code: 0, ...result };
  } catch (error) {
    if (!expectFailure) throw error;
    return {
      code: error.code,
      stderr: error.stderr,
      stdout: error.stdout,
    };
  }
}

async function createValidHarnessRepo(repoPath, options = {}) {
  const files = {
    'AGENTS.md': '# Agents\n',
    'CHECKPOINTS.md': '# Checkpoints\n',
    'docs/architecture.md': '# Architecture\n',
    'docs/conventions.md': '# Conventions\n',
    'docs/verification.md': '# Verification\n',
    'feature_list.json': defaultFeatureList(),
    'progress/current.md': '# Current Session\n',
    'progress/history.md': '# History\n',
    ...(options.files ?? {}),
  };

  await writeRepoFiles(repoPath, files);

  const manifest = {
    manifest_version: 1,
    harness_version: '0.1.0',
    provider: 'opencode',
    repo_type: 'backend',
    variant: 'auto',
    use_feature_list: true,
    generated_by: 'skill-create-harness',
    files: Object.fromEntries(
      Object.entries(TEMPLATE_BY_PATH)
        .map(([relativePath, template]) => [relativePath, { template, checksum: sha256(Buffer.from(files[relativePath], 'utf8')) }])
        .sort(([left], [right]) => left.localeCompare(right)),
    ),
    installed_skills: [],
  };

  if (typeof options.mutateManifest === 'function') options.mutateManifest(manifest);
  await writeRepoFiles(repoPath, { [MANIFEST_PATH]: `${JSON.stringify(manifest, null, 2)}\n` });
}

test('valid harness returns deterministic human and JSON output without mutating the repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'validate-harness-valid-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await createValidHarnessRepo(repoPath);
  const before = await snapshotTree(repoPath);
  const firstJsonRun = await runCli(['--repo', repoPath, '--json']);
  const secondJsonRun = await runCli(['--repo', repoPath, '--json']);
  const humanRun = await runCli(['--repo', repoPath]);
  const after = await snapshotTree(repoPath);
  const report = JSON.parse(firstJsonRun.stdout);

  assert.equal(firstJsonRun.code, 0);
  assert.equal(firstJsonRun.stderr, '');
  assert.equal(secondJsonRun.stdout, firstJsonRun.stdout);
  assert.deepEqual(after, before);
  assert.equal(report.valid, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings, []);
  assert.deepEqual(report.summary, { errors: 0, warnings: 0, managed_files_checked: 8 });
  assert.match(humanRun.stdout, new RegExp(`Repo: ${repoPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.match(humanRun.stdout, /Valid: yes/);
  assert.match(humanRun.stdout, /Summary: errors=0, warnings=0, managed_files_checked=8/);
});

test('missing required CHECKPOINTS.md returns exit code 2 and does not mutate the repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'validate-harness-missing-required-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await createValidHarnessRepo(repoPath);
  await unlink(join(repoPath, 'CHECKPOINTS.md'));
  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--json'], true);
  const after = await snapshotTree(repoPath);
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(result.stderr, '');
  assert.deepEqual(after, before);
  assert.equal(report.valid, false);
  assert.equal(report.errors.some((issue) => issue.code === 'required_file_missing' && issue.path === 'CHECKPOINTS.md'), true);
});

test('malformed feature_list.json fails validation', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'validate-harness-feature-json-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await createValidHarnessRepo(repoPath, { files: { 'feature_list.json': '{ invalid json\n' } });
  const result = await runCli(['--repo', repoPath, '--json'], true);
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'feature_list_invalid_json' && issue.path === 'feature_list.json'), true);
});

test('more than one in_progress feature fails validation', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'validate-harness-in-progress-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await createValidHarnessRepo(repoPath, {
    files: {
      'feature_list.json': `${JSON.stringify({
        _meta: { rules: { valid_status: ['pending', 'in_progress', 'done'] } },
        features: [
          { id: 1, name: 'alpha', status: 'in_progress' },
          { id: 2, name: 'beta', status: 'in_progress' },
        ],
      }, null, 2)}\n`,
    },
  });
  const result = await runCli(['--repo', repoPath, '--json'], true);
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'feature_list_multiple_in_progress' && issue.path === 'feature_list.json'), true);
});

test('missing and malformed manifests fail validation', async (t) => {
  const missingRepoPath = await mkdtemp(join(tmpdir(), 'validate-harness-missing-manifest-'));
  const malformedRepoPath = await mkdtemp(join(tmpdir(), 'validate-harness-malformed-manifest-'));
  t.after(() => Promise.all([
    rm(missingRepoPath, { recursive: true, force: true }),
    rm(malformedRepoPath, { recursive: true, force: true }),
  ]));

  await createValidHarnessRepo(missingRepoPath);
  await unlink(join(missingRepoPath, MANIFEST_PATH));
  const missingResult = await runCli(['--repo', missingRepoPath, '--json'], true);
  const missingReport = JSON.parse(missingResult.stdout);

  await createValidHarnessRepo(malformedRepoPath);
  await writeRepoFiles(malformedRepoPath, { [MANIFEST_PATH]: '{ invalid json\n' });
  const malformedResult = await runCli(['--repo', malformedRepoPath, '--json'], true);
  const malformedReport = JSON.parse(malformedResult.stdout);

  assert.equal(missingResult.code, 2);
  assert.equal(missingReport.errors.some((issue) => issue.code === 'required_file_missing' && issue.path === MANIFEST_PATH), true);
  assert.equal(malformedResult.code, 2);
  assert.equal(malformedReport.errors.some((issue) => issue.code === 'manifest_invalid_json' && issue.path === MANIFEST_PATH), true);
});

test('invalid manifest checksum strings fail validation', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'validate-harness-invalid-checksum-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await createValidHarnessRepo(repoPath, {
    mutateManifest(manifest) {
      manifest.files['AGENTS.md'].checksum = 'sha256:not-a-valid-checksum';
    },
  });
  const result = await runCli(['--repo', repoPath, '--json'], true);
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'manifest_invalid_checksum' && issue.path === 'AGENTS.md'), true);
});

test('missing managed files and checksum drift are reported', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'validate-harness-managed-errors-'));
  t.after(() => rm(repoPath, { recursive: true, force: true }));

  await createValidHarnessRepo(repoPath);
  await unlink(join(repoPath, 'progress/history.md'));
  await writeFile(join(repoPath, 'AGENTS.md'), '# Agents changed\n');
  const result = await runCli(['--repo', repoPath, '--json'], true);
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'managed_file_missing' && issue.path === 'progress/history.md'), true);
  assert.equal(report.errors.some((issue) => issue.code === 'managed_checksum_mismatch' && issue.path === 'AGENTS.md'), true);
});

test('managed minimal opencode.json validates and invalid managed config is rejected', async (t) => {
  const validRepoPath = await mkdtemp(join(tmpdir(), 'validate-harness-opencode-valid-'));
  const invalidRepoPath = await mkdtemp(join(tmpdir(), 'validate-harness-opencode-invalid-'));
  t.after(() => Promise.all([
    rm(validRepoPath, { recursive: true, force: true }),
    rm(invalidRepoPath, { recursive: true, force: true }),
  ]));

  const validConfig = formatMinimalOpenCodeLspConfig();
  await createValidHarnessRepo(validRepoPath, {
    files: { [OPENCODE_LSP_CONFIG_PATH]: validConfig },
    mutateManifest(manifest) {
      manifest.files[OPENCODE_LSP_CONFIG_PATH] = {
        checksum: sha256(Buffer.from(validConfig, 'utf8')),
        template: OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
      };
    },
  });
  const validResult = await runCli(['--repo', validRepoPath, '--json']);
  const validReport = JSON.parse(validResult.stdout);

  assert.equal(validResult.code, 0);
  assert.equal(validReport.valid, true);

  const invalidConfig = `${JSON.stringify({
    $schema: 'https://opencode.ai/config.json',
    extra: true,
    lsp: false,
  }, null, 2)}\n`;
  await createValidHarnessRepo(invalidRepoPath, {
    files: { [OPENCODE_LSP_CONFIG_PATH]: invalidConfig },
    mutateManifest(manifest) {
      manifest.files[OPENCODE_LSP_CONFIG_PATH] = {
        checksum: sha256(Buffer.from(invalidConfig, 'utf8')),
        template: OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
      };
    },
  });
  const invalidResult = await runCli(['--repo', invalidRepoPath, '--json'], true);
  const invalidReport = JSON.parse(invalidResult.stdout);

  assert.equal(invalidResult.code, 2);
  assert.equal(invalidReport.errors.some((issue) => issue.code === 'opencode_config_invalid' && issue.path === OPENCODE_LSP_CONFIG_PATH), true);
});

test('usage errors return exit code 1', async () => {
  const result = await runCli(['--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Missing required --repo <path> argument\./);
  assert.match(result.stderr, /Usage: node scripts\/validate-harness\.mjs --repo <path> \[--json\]/);
});
