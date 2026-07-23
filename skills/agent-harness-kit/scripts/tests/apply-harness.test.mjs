import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  formatMinimalOpenCodeLspConfig,
  OPENCODE_LSP_CONFIG_PATH,
  OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
  parseOpenCodeConfig,
  validateMinimalOpenCodeLspConfig,
} from '../lib/opencode-config.mjs';
import { expectedOwnership, MANAGED_STATIC_PATHS, SEEDED_MUTABLE_PATHS } from '../lib/manifest-ownership.mjs';
import { buildApprovedConfiguration, writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../apply-harness.mjs', import.meta.url));
const planCliPath = fileURLToPath(new URL('../plan-install.mjs', import.meta.url));
const renderCliPath = fileURLToPath(new URL('../render-templates.mjs', import.meta.url));
const schemaPath = fileURLToPath(new URL('../../schemas/harness-manifest.schema.json', import.meta.url));

function sha256(contents) {
  return `sha256:${createHash('sha256').update(contents).digest('hex')}`;
}

async function writeRepoEntries(basePath, entries) {
  await Promise.all(
    Object.entries(entries).map(async ([relativePath, contents]) => {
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
    if (entry.isSymbolicLink()) {
      lines.push(`${relativePath}:symlink`);
      continue;
    }
    const contents = await readFile(join(basePath, relativePath));
    lines.push(`${relativePath}:file:${sha256(contents)}`);
  }
  return lines;
}

async function runCli(args, expectFailure = false) {
  try {
    return await execFileAsync(process.execPath, [cliPath, ...args]);
  } catch (error) {
    if (!expectFailure) throw error;
    return { code: error.code, stderr: error.stderr, stdout: error.stdout };
  }
}

async function runNodeCli(targetCliPath, args, expectFailure = false) {
  try {
    return await execFileAsync(process.execPath, [targetCliPath, ...args]);
  } catch (error) {
    if (!expectFailure) throw error;
    return { code: error.code, stderr: error.stderr, stdout: error.stdout };
  }
}

async function runApprovedPlan(repoPath, extraArgs = [], overrides = {}) {
  const config = await writeApprovedConfiguration(repoPath, overrides);
  try {
    return await runNodeCli(planCliPath, ['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', ...extraArgs, '--config', config.path, '--json']);
  } finally {
    await rm(config.directory, { force: true, recursive: true });
  }
}

async function writePlanFile(planDirectoryPath, plan) {
  const planPath = join(planDirectoryPath, 'plan.json');
  await writeFile(planPath, `${JSON.stringify(plan, null, 2)}\n`);
  return planPath;
}

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function readManifest(repoPath) {
  return JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
}

function assertManifestShape(manifest) {
  assert.equal(manifest.manifest_version, 2);
  assert.equal(manifest.harness_version, '0.1.0');
  assert.equal(typeof manifest.provider, 'string');
  assert.equal(typeof manifest.repo_type, 'string');
  assert.equal(typeof manifest.variant, 'string');
  assert.equal(manifest.use_feature_list, true);
  assert.equal(manifest.generated_by, 'skill-create-harness');
  assert.deepEqual(Array.isArray(manifest.installed_skills), true);
  assert.deepEqual(Array.isArray(manifest.files), false);
  assert.equal(Object.hasOwn(manifest.files, '.agent-harness/manifest.json'), false);
  assert.equal(manifest.configuration.approved, true);
  for (const [path, entry] of Object.entries(manifest.files)) assert.equal(entry.ownership, expectedOwnership(path));
}

test('manifest schema exists and defines the durable checksum contract', async () => {
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));

  assert.equal(schema.type, 'object');
  assert.deepEqual(schema.required, [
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
  ]);
  assert.equal(schema.properties.manifest_version.const, 2);
  assert.equal(schema.properties.files.additionalProperties.$ref, '#/$defs/fileEntry');
  assert.equal(schema.$defs.checksum.pattern, '^sha256:[0-9a-f]{64}$');
  assert.match(schema.properties.files.propertyNames.pattern, /manifest\\\.json/);
  assert.equal(schema.$defs.fileEntry.anyOf.length, 2);
  assert.deepEqual(schema.$defs.fileEntry.properties.ownership.enum, ['managed_static', 'seeded_mutable']);
  assert.deepEqual(MANAGED_STATIC_PATHS, [
    'AGENTS.md',
    '.agents/scripts/refresh-skill-registry.mjs',
    'progress/archive/.gitkeep',
    '.agent-harness/install-report.md',
  ]);
  assert.deepEqual(SEEDED_MUTABLE_PATHS, [
    'feature_list.json',
    'CHECKPOINTS.md',
    'docs/architecture.md',
    'docs/conventions.md',
    'docs/verification.md',
    'progress/current.md',
    'progress/history.md',
    '.agents/skill-registry.md',
  ]);
});

test('dry-run is deterministic and does not mutate the repository', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-dry-run-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-dry-run-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-dry-run-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  const managedContents = Buffer.from('managed-before\n');
  await writeRepoEntries(repoPath, {
    'conflict.txt': 'keep conflict\n',
    'managed.txt': managedContents,
    'skip.txt': 'keep skip\n',
  });
  await writeRepoEntries(renderedPath, {
    'managed.txt': Buffer.from('managed-after\n'),
    'new/alpha.txt': Buffer.from('alpha\n'),
  });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    warnings: ['z-warning', 'a-warning'],
    actions: [
      { type: 'skip', path: 'skip.txt', reason: 'template_unavailable' },
      { type: 'create', path: 'new//alpha.txt' },
      { type: 'conflict', path: 'conflict.txt', reason: 'exists_unmanaged' },
      { type: 'create', path: '.agent-harness/manifest.json', generator: 'manifest' },
      { type: 'update', path: 'managed.txt', current_checksum: sha256(managedContents), manifest_checksum: sha256(managedContents) },
    ],
  });

  const before = await snapshotTree(repoPath);
  const firstRun = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'dry-run', '--json']);
  const secondRun = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'dry-run', '--json']);
  const report = JSON.parse(firstRun.stdout);

  assert.equal(firstRun.stderr, '');
  assert.equal(secondRun.stdout, firstRun.stdout);
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.deepEqual(report.manifest, { path: '.agent-harness/manifest.json', written: false });
  assert.deepEqual(report.warnings, ['a-warning', 'z-warning']);
  assert.deepEqual(report.would_apply.map((entry) => entry.path), ['managed.txt', 'new/alpha.txt']);
  assert.deepEqual(report.skipped.map((entry) => `${entry.path}:${entry.reason}`), [
    '.agent-harness/manifest.json:generator_not_applied',
    'conflict.txt:exists_unmanaged',
    'skip.txt:template_unavailable',
  ]);
  assert.deepEqual(report.summary, { applied: 0, blocked: 0, skipped: 3, would_apply: 2 });
});

test('apply CLI rejects a blocked draft plan before target mutation', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-blocked-plan-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-blocked-plan-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-blocked-plan-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));
  const planPath = await writePlanFile(planDirectoryPath, {
    actions: [],
    mode: 'install',
    pending_decisions: ['model_policy'],
    plan_status: 'blocked',
  });
  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'dry-run', '--json'], true);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Blocked plans cannot be applied/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('apply writes safe create bytes exactly', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-create-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-create-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-create-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  const renderedBytes = Buffer.from([0x68, 0x69, 0x0a, 0x00, 0xff]);
  await writeRepoEntries(renderedPath, { 'nested/new.bin': renderedBytes });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    actions: [{ type: 'create', path: 'nested/new.bin' }],
  });

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);
  const writtenBytes = await readFile(join(repoPath, 'nested/new.bin'));

  assert.equal(result.stderr, '');
  assert.deepEqual(report.applied.map((entry) => entry.path), ['nested/new.bin']);
  assert.deepEqual(report.manifest, { path: '.agent-harness/manifest.json', written: false });
  assert.deepEqual(report.summary, { applied: 1, blocked: 0, skipped: 0, would_apply: 0 });
  assert.deepEqual(writtenBytes, renderedBytes);
});

test('apply writes a deterministic manifest with exact target-byte checksums and remains idempotent across repeated installs', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-manifest-repo-'));
  const tempRootPath = await mkdtemp(join(tmpdir(), 'apply-manifest-temp-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(tempRootPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(repoPath, {
    'package.json': JSON.stringify({
      name: 'manifest-app',
      scripts: { lint: 'eslint .', test: 'node --test' },
      dependencies: { express: '^1.0.0' },
    }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    'server/index.js': 'export default true;\n',
  });

  async function runInstallCycle(label) {
    const planPath = join(tempRootPath, `${label}-plan.json`);
    const renderedPath = join(tempRootPath, `${label}-rendered`);
    const planResult = await runApprovedPlan(repoPath);
    await writeFile(planPath, planResult.stdout);
    const renderResult = await runNodeCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', renderedPath, '--json']);
    const applyResult = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
    return {
      applyReport: JSON.parse(applyResult.stdout),
      plan: JSON.parse(planResult.stdout),
      render: JSON.parse(renderResult.stdout),
    };
  }

  const firstCycle = await runInstallCycle('first');
  const firstManifest = await readManifest(repoPath);
  const firstManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');

  assert.equal(firstCycle.plan.summary.create, 19);
  assert.equal(firstCycle.render.not_rendered.some((entry) => entry.path === '.agent-harness/manifest.json'), true);
  assert.equal(firstCycle.applyReport.manifest.written, true);
  assertManifestShape(firstManifest);
  assert.deepEqual(firstManifest.installed_skills, []);
  assert.equal(Object.keys(firstManifest.files).length, 17);
  assert.equal(Object.hasOwn(firstManifest.files, 'feature_list.json'), true);
  assert.equal(Object.hasOwn(firstManifest.files, 'CHECKPOINTS.md'), true);
  assert.equal(Object.hasOwn(firstManifest.files, '.opencode/agents/leader.md'), true);
  assert.equal(Object.hasOwn(firstManifest.files, '.opencode/agents/repository-steward.md'), true);
  assert.equal(Object.hasOwn(firstManifest.files, '.agents/scripts/refresh-skill-registry.mjs'), true);
  assert.equal(Object.hasOwn(firstManifest.files, '.agents/skill-registry.md'), true);
  assert.equal(await pathExists(join(repoPath, '.agent-harness/install-report.md')), false);
  for (const [relativePath, entry] of Object.entries(firstManifest.files)) {
    assert.equal(entry.checksum, sha256(await readFile(join(repoPath, relativePath))));
    assert.match(entry.template, /^templates\/(base|providers)\/.+\.tmpl$/);
  }

  const secondCycle = await runInstallCycle('second');
  const secondManifest = await readManifest(repoPath);
  const secondManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');

  assert.equal(secondCycle.plan.summary.update > 0, true);
  assert.equal(secondCycle.plan.actions.some((action) => action.ownership === 'seeded_mutable' && action.type === 'skip'), true);
  assert.equal(secondCycle.applyReport.manifest.written, true);
  assert.deepEqual(secondManifest, firstManifest);
  assert.equal(secondManifestText, firstManifestText);
});

test('apply records approved agent model assignments in the manifest and report', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-model-assignment-repo-'));
  const tempRootPath = await mkdtemp(join(tmpdir(), 'apply-model-assignment-temp-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(tempRootPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(repoPath, {
    'package.json': JSON.stringify({ name: 'model-assignment-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });
  const assignmentPath = join(tempRootPath, 'assignment.json');
  await writeFile(assignmentPath, `${JSON.stringify({
    provider: 'opencode',
    profile: 'balanced',
    source: 'manual_user',
    approved: true,
    agents: {
      explorer: 'openai/gpt-5-mini',
      implementer: 'openai/gpt-5',
      leader: 'openai/gpt-5',
      'repository-steward': 'openai/gpt-5-mini',
      reviewer: 'openai/gpt-5-mini',
      'spec-builder': 'openai/gpt-5',
    },
  }, null, 2)}\n`);

  const planPath = join(tempRootPath, 'plan.json');
  const renderedPath = join(tempRootPath, 'rendered');
  const assignment = JSON.parse(await readFile(assignmentPath, 'utf8'));
  await writeFile(planPath, (await runApprovedPlan(repoPath, [], { model_policy: { ...assignment, mode: 'per_agent' } })).stdout);
  await runNodeCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', renderedPath, '--json']);
  const applyResult = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const applyReport = JSON.parse(applyResult.stdout);
  const manifest = await readManifest(repoPath);

  assert.equal(applyReport.agent_model_assignment.status, 'approved');
  assert.equal(applyReport.agent_model_assignment.agents.some((entry) => entry.agent === 'leader' && entry.model === 'openai/gpt-5'), true);
  assert.deepEqual(manifest.agent_model_assignment, {
    agents: {
      explorer: 'openai/gpt-5-mini',
      implementer: 'openai/gpt-5',
      leader: 'openai/gpt-5',
      'repository-steward': 'openai/gpt-5-mini',
      reviewer: 'openai/gpt-5-mini',
      'spec-builder': 'openai/gpt-5',
    },
    profile: 'balanced',
    provider: 'opencode',
    source: 'manual_user',
  });
  assert.match(await readFile(join(repoPath, '.opencode/agents/leader.md'), 'utf8'), /^model: openai\/gpt-5$/m);
  assert.match(await readFile(join(repoPath, '.opencode/agents/explorer.md'), 'utf8'), /^model: openai\/gpt-5-mini$/m);
});

test('apply records opted-in opencode.json in the manifest with exact bytes and remains idempotent across repeated opted-in installs', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-opencode-config-repo-'));
  const tempRootPath = await mkdtemp(join(tmpdir(), 'apply-opencode-config-temp-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(tempRootPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(repoPath, {
    'package.json': JSON.stringify({ name: 'opencode-config-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });

  async function runInstallCycle(label) {
    const planPath = join(tempRootPath, `${label}-plan.json`);
    const renderedPath = join(tempRootPath, `${label}-rendered`);
    const planResult = await runApprovedPlan(repoPath, ['--enable-opencode-lsp']);
    await writeFile(planPath, planResult.stdout);
    const renderResult = await runNodeCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', renderedPath, '--json']);
    const applyResult = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
    return {
      applyReport: JSON.parse(applyResult.stdout),
      plan: JSON.parse(planResult.stdout),
      render: JSON.parse(renderResult.stdout),
    };
  }

  const firstCycle = await runInstallCycle('first');
  const firstManifest = await readManifest(repoPath);
  const writtenConfigText = await readFile(join(repoPath, OPENCODE_LSP_CONFIG_PATH), 'utf8');
  const parsedConfig = parseOpenCodeConfig(writtenConfigText);
  const firstManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');

  assert.equal(firstCycle.render.rendered.some((entry) => entry.path === OPENCODE_LSP_CONFIG_PATH), true);
  assert.equal(firstCycle.applyReport.applied.some((entry) => entry.path === OPENCODE_LSP_CONFIG_PATH), true);
  assert.equal(writtenConfigText, formatMinimalOpenCodeLspConfig());
  assert.deepEqual(parsedConfig.errors, []);
  assert.deepEqual(validateMinimalOpenCodeLspConfig(parsedConfig.value), []);
  assert.equal(firstManifest.files[OPENCODE_LSP_CONFIG_PATH].template, OPENCODE_LSP_CONFIG_TEMPLATE_PATH);
  assert.equal(firstManifest.files[OPENCODE_LSP_CONFIG_PATH].checksum, sha256(Buffer.from(writtenConfigText)));
  assert.equal(await pathExists(join(repoPath, 'opencode.jsonc')), false);
  assert.equal(await pathExists(join(repoPath, '.opencode/opencode.json')), false);

  const secondCycle = await runInstallCycle('second');
  const secondManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');

  assert.equal(secondCycle.plan.actions.some((action) => action.path === OPENCODE_LSP_CONFIG_PATH && action.type === 'update'), true);
  assert.equal(secondCycle.applyReport.manifest.written, true);
  assert.equal(secondManifestText, firstManifestText);
});

test('apply can record installed-skill metadata conservatively without rewriting an unchanged manifest twice', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-skill-metadata-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-skill-metadata-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-skill-metadata-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(repoPath, {
    '.agent-harness/manifest.json': `${JSON.stringify({
      manifest_version: 2,
      harness_version: '0.1.0',
      provider: 'opencode',
      repo_type: 'backend',
      variant: 'auto',
      use_feature_list: true,
      generated_by: 'skill-create-harness',
      files: {},
      installed_skills: [],
    }, null, 2)}\n`,
  });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'update',
    provider: 'opencode',
    repo_type: 'backend',
    variant: 'auto',
    use_feature_list: true,
    installed_skills: ['alpha-skill'],
    configuration: await buildApprovedConfiguration(repoPath),
    actions: [],
  });

  const firstRun = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const firstReport = JSON.parse(firstRun.stdout);
  const firstManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');
  const firstManifest = JSON.parse(firstManifestText);
  const firstSnapshot = await snapshotTree(repoPath);
  const secondRun = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const secondReport = JSON.parse(secondRun.stdout);

  assert.equal(firstRun.stderr, '');
  assert.equal(firstReport.manifest.written, true);
  assert.deepEqual(firstManifest.installed_skills, ['alpha-skill']);
  assert.deepEqual(firstReport.summary, { applied: 0, blocked: 0, skipped: 0, would_apply: 0 });

  assert.equal(secondRun.stderr, '');
  assert.equal(secondReport.manifest.written, false);
  assert.equal(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'), firstManifestText);
  assert.deepEqual(await snapshotTree(repoPath), firstSnapshot);
});

test('apply writes safe update bytes exactly when checksum evidence matches', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-update-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-update-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-update-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  const currentBytes = Buffer.from('before update\n');
  const renderedBytes = Buffer.from('after update\n');
  await writeRepoEntries(repoPath, { 'managed.txt': currentBytes });
  await writeRepoEntries(renderedPath, { 'managed.txt': renderedBytes });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    actions: [{
      type: 'update',
      path: 'managed.txt',
      current_checksum: sha256(currentBytes),
      manifest_checksum: sha256(currentBytes),
    }],
  });

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);

  assert.equal(result.stderr, '');
  assert.deepEqual(report.applied.map((entry) => entry.path), ['managed.txt']);
  assert.deepEqual(await readFile(join(repoPath, 'managed.txt')), renderedBytes);
});

test('apply preserves conflict skip generator behavior and blocks runtime create and symlink hazards', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-preserve-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-preserve-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-preserve-plan-'));
  const outsideDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-preserve-outside-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
    rm(outsideDirectoryPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(repoPath, {
    'appeared.txt': 'do not replace\n',
    'conflict.txt': 'keep conflict\n',
    'skip.txt': 'keep skip\n',
  });
  const symlinkTargetPath = join(outsideDirectoryPath, 'outside.txt');
  await writeFile(symlinkTargetPath, 'outside target\n');
  await symlink(symlinkTargetPath, join(repoPath, 'linked.txt'));

  await writeRepoEntries(renderedPath, {
    'appeared.txt': Buffer.from('new create\n'),
    'linked.txt': Buffer.from('new linked\n'),
  });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    actions: [
      { type: 'create', path: 'appeared.txt' },
      { type: 'conflict', path: 'conflict.txt', reason: 'exists_unmanaged' },
      { type: 'create', path: '.agent-harness/install-report.md', generator: 'install-report' },
      { type: 'create', path: '.agent-harness/manifest.json', generator: 'manifest' },
      { type: 'update', path: 'linked.txt', current_checksum: sha256(Buffer.from('outside target\n')) },
      { type: 'skip', path: 'skip.txt', reason: 'template_unavailable' },
    ],
  });

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);

  assert.equal(result.stderr, '');
  assert.deepEqual(report.applied, []);
  assert.deepEqual(report.blocked.map((entry) => `${entry.path}:${entry.reason}`), [
    'appeared.txt:target_exists_at_apply',
    'linked.txt:target_not_regular_file',
  ]);
  assert.deepEqual(report.skipped.map((entry) => `${entry.path}:${entry.reason}`), [
    '.agent-harness/install-report.md:generator_not_applied',
    'conflict.txt:exists_unmanaged',
    'skip.txt:template_unavailable',
  ]);
  assert.deepEqual(report.manifest, { path: '.agent-harness/manifest.json', written: false });
  assert.equal(await pathExists(join(repoPath, '.agent-harness/manifest.json')), false);
  assert.equal(await pathExists(join(repoPath, '.agent-harness/install-report.md')), false);
  assert.equal((await readFile(join(repoPath, 'appeared.txt'), 'utf8')), 'do not replace\n');
  assert.equal((await readFile(join(repoPath, 'conflict.txt'), 'utf8')), 'keep conflict\n');
  assert.equal((await readFile(symlinkTargetPath, 'utf8')), 'outside target\n');
});

test('apply blocks runtime checksum drift and preserves the existing file', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-drift-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-drift-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-drift-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  const originalBytes = Buffer.from('planned-before\n');
  const driftedBytes = Buffer.from('drifted-now\n');
  await writeRepoEntries(repoPath, { 'managed.txt': driftedBytes });
  await writeRepoEntries(renderedPath, { 'managed.txt': Buffer.from('rendered-after\n') });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    actions: [{
      type: 'update',
      path: 'managed.txt',
      current_checksum: sha256(originalBytes),
      manifest_checksum: sha256(originalBytes),
    }],
  });

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);

  assert.equal(result.stderr, '');
  assert.deepEqual(report.applied, []);
  assert.deepEqual(report.blocked.map((entry) => entry.reason), ['runtime_checksum_mismatch']);
  assert.deepEqual(await readFile(join(repoPath, 'managed.txt')), driftedBytes);
});

test('apply records only successful files and preserves blocked managed manifest entries', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-manifest-preserve-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-manifest-preserve-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-manifest-preserve-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  const managedOriginal = Buffer.from('managed-before\n');
  const managedModified = Buffer.from('managed-after-user-edit\n');
  const keepBytes = Buffer.from('keep-managed\n');
  const createdBytes = Buffer.from([0x61, 0x00, 0xff, 0x0a]);
  await writeRepoEntries(repoPath, {
    '.agent-harness/manifest.json': JSON.stringify({
      manifest_version: 2,
      harness_version: '0.1.0',
      provider: 'opencode',
      repo_type: 'generic',
      variant: 'auto',
      use_feature_list: true,
      generated_by: 'skill-create-harness',
      files: {
        'keep.txt': { ownership: 'managed_static', template: 'templates/base/CHECKPOINTS.md.tmpl', checksum: sha256(keepBytes) },
        'managed.txt': { ownership: 'managed_static', template: 'templates/base/AGENTS.md.tmpl', checksum: sha256(managedOriginal) },
      },
      installed_skills: [],
      configuration: await buildApprovedConfiguration(repoPath),
    }, null, 2),
    'conflict.txt': 'leave conflict\n',
    'keep.txt': keepBytes,
    'managed.txt': managedModified,
    'skip.txt': 'leave skip\n',
  });
  await writeRepoEntries(renderedPath, {
    'created.bin': createdBytes,
    'managed.txt': Buffer.from('managed-rendered\n'),
  });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    repo_type: 'generic',
    variant: 'auto',
    use_feature_list: true,
    configuration: await buildApprovedConfiguration(repoPath),
    actions: [
      { type: 'conflict', path: 'conflict.txt', reason: 'exists_unmanaged' },
      { type: 'create', path: '.agent-harness/install-report.md', generator: 'install-report' },
      { type: 'create', path: '.agent-harness/manifest.json', generator: 'manifest' },
      { type: 'create', path: 'created.bin', template: 'templates/base/AGENTS.md.tmpl' },
      {
        type: 'update',
        path: 'managed.txt',
        template: 'templates/base/AGENTS.md.tmpl',
        current_checksum: sha256(managedOriginal),
        manifest_checksum: sha256(managedOriginal),
      },
      { type: 'skip', path: 'skip.txt', reason: 'template_unavailable' },
    ],
  });

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);
  const manifest = await readManifest(repoPath);

  assert.equal(result.stderr, '');
  assert.deepEqual(report.applied.map((entry) => entry.path), ['created.bin']);
  assert.deepEqual(report.blocked.map((entry) => `${entry.path}:${entry.reason}`), ['managed.txt:runtime_checksum_mismatch']);
  assert.deepEqual(report.skipped.map((entry) => `${entry.path}:${entry.reason}`), [
    '.agent-harness/install-report.md:generator_not_applied',
    'conflict.txt:exists_unmanaged',
    'skip.txt:template_unavailable',
  ]);
  assert.equal(report.manifest.written, true);
  assertManifestShape(manifest);
  assert.equal(manifest.files['created.bin'].checksum, sha256(await readFile(join(repoPath, 'created.bin'))));
  assert.equal(manifest.files['managed.txt'].checksum, sha256(managedOriginal));
  assert.equal(manifest.files['keep.txt'].checksum, sha256(keepBytes));
  assert.equal(Object.hasOwn(manifest.files, 'conflict.txt'), false);
  assert.equal(Object.hasOwn(manifest.files, 'skip.txt'), false);
  assert.equal(Object.hasOwn(manifest.files, '.agent-harness/install-report.md'), false);
  assert.equal(Object.hasOwn(manifest.files, '.agent-harness/manifest.json'), false);
  assert.deepEqual(await readFile(join(repoPath, 'managed.txt')), managedModified);
  assert.deepEqual(await readFile(join(repoPath, 'created.bin')), createdBytes);
});

test('apply blocks on invalid existing manifests without writing target files', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-invalid-manifest-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-invalid-manifest-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-invalid-manifest-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(repoPath, { '.agent-harness/manifest.json': '{not-json\n' });
  await writeRepoEntries(renderedPath, { 'AGENTS.md': Buffer.from('agents\n') });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    repo_type: 'generic',
    variant: 'auto',
    use_feature_list: true,
    actions: [{ type: 'create', path: 'AGENTS.md', template: 'templates/base/AGENTS.md.tmpl' }],
  });
  const before = await snapshotTree(repoPath);

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Existing manifest is not valid JSON/);
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(await pathExists(join(repoPath, 'AGENTS.md')), false);
});

test('fails for unsafe target paths without mutating the repository', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-unsafe-target-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-unsafe-target-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-unsafe-target-plan-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
  ]));

  await writeRepoEntries(renderedPath, { 'safe.txt': Buffer.from('safe\n') });
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    actions: [{ type: 'create', path: '../escape.txt' }],
  });
  const before = await snapshotTree(repoPath);

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Unsafe planned target path/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('fails for rendered symlink hazards without writing targets', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'apply-rendered-symlink-repo-'));
  const renderedPath = await mkdtemp(join(tmpdir(), 'apply-rendered-symlink-rendered-'));
  const planDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-rendered-symlink-plan-'));
  const outsideDirectoryPath = await mkdtemp(join(tmpdir(), 'apply-rendered-symlink-outside-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(renderedPath, { force: true, recursive: true }),
    rm(planDirectoryPath, { force: true, recursive: true }),
    rm(outsideDirectoryPath, { force: true, recursive: true }),
  ]));

  const outsideFilePath = join(outsideDirectoryPath, 'source.txt');
  await writeFile(outsideFilePath, 'outside rendered\n');
  await symlink(outsideFilePath, join(renderedPath, 'linked.txt'));
  const planPath = await writePlanFile(planDirectoryPath, {
    mode: 'install',
    provider: 'opencode',
    actions: [{ type: 'create', path: 'linked.txt' }],
  });

  const result = await runCli(['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Unsafe rendered path|Rendered path is not a regular file/);
  assert.equal(await pathExists(join(repoPath, 'linked.txt')), false);
});
