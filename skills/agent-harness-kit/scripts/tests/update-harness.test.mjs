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
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);
const applyCliPath = fileURLToPath(new URL('../apply-harness.mjs', import.meta.url));
const planCliPath = fileURLToPath(new URL('../plan-install.mjs', import.meta.url));
const renderCliPath = fileURLToPath(new URL('../render-templates.mjs', import.meta.url));
const updateCliPath = fileURLToPath(new URL('../update-harness.mjs', import.meta.url));

function sha256(contents) {
  return `sha256:${createHash('sha256').update(contents).digest('hex')}`;
}

function buildSkillRegistry(entries) {
  return [
    '# Skill Registry',
    '',
    '## Skills',
    '',
    '| Skill | Description | Scope | Path |',
    '| --- | --- | --- | --- |',
    ...entries
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((entry) => `| \`${entry.name}\` | ${entry.description} | ${entry.scope} | \`${entry.path}\` |`),
    '',
  ].join('\n');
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

async function runCli(cliPath, args, expectFailure = false) {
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

async function installHarness(repoPath, tempRoot, label, planArgs = []) {
  const planPath = join(tempRoot, `${label}-plan.json`);
  const renderedPath = join(tempRoot, `${label}-rendered`);
  const assignmentIndex = planArgs.indexOf('--agent-model-assignment');
  let overrides = {};
  const finalPlanArgs = [...planArgs];
  if (assignmentIndex >= 0) {
    const assignment = JSON.parse(await readFile(planArgs[assignmentIndex + 1], 'utf8'));
    overrides = { model_policy: { ...assignment, mode: 'per_agent' } };
    finalPlanArgs.splice(assignmentIndex, 2);
  }
  const config = await writeApprovedConfiguration(repoPath, overrides);
  const planResult = await runCli(planCliPath, ['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', ...finalPlanArgs, '--config', config.path, '--json']);
  await rm(config.directory, { force: true, recursive: true });
  await writeFile(planPath, planResult.stdout);
  await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', renderedPath, '--json']);
  await runCli(applyCliPath, ['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json']);
}

async function readManifest(repoPath) {
  return JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
}

async function createManagedHarnessRepo(repoPath, tempRoot) {
  await writeRepoFiles(repoPath, {
    'README.md': '# Existing unmanaged file\n',
    'package.json': JSON.stringify({
      name: 'update-app',
      scripts: { lint: 'eslint .', test: 'node --test' },
      dependencies: { express: '^1.0.0' },
    }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    'server/index.js': 'export default true;\n',
  });

  await installHarness(repoPath, tempRoot, 'seed');
}

test('dry-run add-skill is deterministic, warns when registry evidence is absent, and does not mutate the repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-dry-run-repo-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-dry-run-temp-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(tempRoot, { force: true, recursive: true }),
  ]));

  await createManagedHarnessRepo(repoPath, tempRoot);
  const before = await snapshotTree(repoPath);
  const firstRun = await runCli(updateCliPath, ['--repo', repoPath, '--add-skill', 'resilient-processing', '--json']);
  const secondRun = await runCli(updateCliPath, ['--repo', repoPath, '--add-skill', 'resilient-processing', '--json']);
  const report = JSON.parse(firstRun.stdout);

  assert.equal(firstRun.code, 0);
  assert.equal(firstRun.stderr, '');
  assert.equal(secondRun.stdout, firstRun.stdout);
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.deepEqual((await readManifest(repoPath)).installed_skills, []);
  assert.equal(report.mode, 'update');
  assert.equal(report.operation_mode, 'dry-run');
  assert.deepEqual(report.validation, { valid: true, errors: [], warnings: [] });
  assert.deepEqual(report.plan.installed_skills, ['resilient-processing']);
  assert.deepEqual(report.skills.requested, ['resilient-processing']);
  assert.deepEqual(report.skills.added, ['resilient-processing']);
  assert.deepEqual(report.skills.already_present, []);
  assert.deepEqual(report.skills.final_installed, ['resilient-processing']);
  assert.deepEqual(report.skills.registry, { path: '.agents/skill-registry.md', status: 'available' });
  assert.deepEqual(report.skills.verified, []);
  assert.deepEqual(report.skills.warnings, [{
    code: 'skill_not_verified',
    path: '.agents/skill-registry.md',
    reason: 'not_found_in_registry',
    skill: 'resilient-processing',
  }]);
  assert.equal(report.apply.manifest.written, false);
  assert.equal(report.apply.would_apply.some((entry) => entry.path === 'AGENTS.md'), true);
  assert.equal(report.apply.would_apply.some((entry) => entry.path === '.opencode/agents/implementer.md'), true);
});

test('apply records added skills, preserves user-modified prompts as conflicts, and remains idempotent for repeated already-present skills', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-apply-repo-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-apply-temp-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(tempRoot, { force: true, recursive: true }),
  ]));

  await createManagedHarnessRepo(repoPath, tempRoot);

  const customAgents = '# User-custom AGENTS\n';
  const customLeader = '# User-custom leader\n';
  const unmanagedContents = '# Existing unmanaged file\n';
  const manifest = await readManifest(repoPath);
  manifest.installed_skills = ['zeta-skill'];

  await writeRepoFiles(repoPath, {
    '.agent-harness/manifest.json': `${JSON.stringify(manifest, null, 2)}\n`,
    '.agents/skill-registry.md': buildSkillRegistry([
      { description: 'Alpha skill', name: 'alpha-skill', path: './skills/alpha/SKILL.md', scope: 'project' },
      { description: 'Resilient skill', name: 'resilient-processing', path: './skills/resilient/SKILL.md', scope: 'project' },
      { description: 'Existing skill', name: 'zeta-skill', path: './skills/zeta/SKILL.md', scope: 'project' },
    ]),
    'AGENTS.md': customAgents,
    '.opencode/agents/leader.md': customLeader,
    'README.md': unmanagedContents,
  });

  const before = await snapshotTree(repoPath);
  const firstRun = await runCli(updateCliPath, [
    '--repo',
    repoPath,
    '--mode',
    'apply',
    '--add-skill',
    'resilient-processing',
    '--add-skill',
    'alpha-skill',
    '--add-skill',
    'zeta-skill',
    '--add-skill',
    'alpha-skill',
    '--json',
  ], true);
  const firstReport = JSON.parse(firstRun.stdout);

  assert.equal(firstRun.code, 1);
  assert.equal(firstRun.stderr, '');
  assert.equal(firstReport.status, 'failed');
  assert.equal(firstReport.mutated, false);
  assert.equal(await readFile(join(repoPath, 'AGENTS.md'), 'utf8'), customAgents);
  assert.equal(await readFile(join(repoPath, '.opencode/agents/leader.md'), 'utf8'), customLeader);
  assert.equal(await readFile(join(repoPath, 'README.md'), 'utf8'), unmanagedContents);
  assert.deepEqual(firstReport.skills.requested, ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.deepEqual(firstReport.skills.added, ['alpha-skill', 'resilient-processing']);
  assert.deepEqual(firstReport.skills.already_present, ['zeta-skill']);
  assert.deepEqual(firstReport.skills.final_installed, ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.deepEqual(firstReport.skills.warnings, []);
  assert.deepEqual(firstReport.skills.verified.map((entry) => entry.name), ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.deepEqual((await readManifest(repoPath)).installed_skills, ['zeta-skill']);
  assert.equal(firstReport.apply.manifest.written, false);
  assert.equal(firstReport.apply.skipped.some((entry) => entry.path === 'AGENTS.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(firstReport.apply.skipped.some((entry) => entry.path === '.opencode/agents/leader.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(firstReport.validation.valid, false);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('update-harness preserves managed opted-in opencode.json updates and reports user-modified opencode.json as a conflict', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-opencode-config-repo-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-opencode-config-temp-'));
  t.after(() => Promise.all([
    rm(repoPath, { force: true, recursive: true }),
    rm(tempRoot, { force: true, recursive: true }),
  ]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'update-opencode-config-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });
  await installHarness(repoPath, tempRoot, 'seed-opencode-config', ['--enable-opencode-lsp']);

  const before = await snapshotTree(repoPath);
  const dryRun = await runCli(updateCliPath, ['--repo', repoPath, '--json']);
  const dryRunReport = JSON.parse(dryRun.stdout);
  const manifest = await readManifest(repoPath);

  assert.equal(dryRun.code, 0);
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(manifest.files[OPENCODE_LSP_CONFIG_PATH].template, OPENCODE_LSP_CONFIG_TEMPLATE_PATH);
  assert.equal(dryRunReport.plan.actions.some((action) => action.path === OPENCODE_LSP_CONFIG_PATH && action.type === 'update'), true);
  assert.equal(dryRunReport.apply.would_apply.some((entry) => entry.path === OPENCODE_LSP_CONFIG_PATH), true);

  await writeRepoFiles(repoPath, {
    [OPENCODE_LSP_CONFIG_PATH]: `${formatMinimalOpenCodeLspConfig().trimEnd()}\n// user edit\n`,
  });
  const conflictRun = await runCli(updateCliPath, ['--repo', repoPath, '--json'], true);
  const conflictReport = JSON.parse(conflictRun.stdout);

  assert.equal(conflictRun.code, 1);
  assert.equal(conflictReport.plan.actions.some((action) => action.path === OPENCODE_LSP_CONFIG_PATH && action.type === 'conflict' && action.reason === 'managed_checksum_mismatch'), true);
  assert.equal(conflictReport.apply.skipped.some((entry) => entry.path === OPENCODE_LSP_CONFIG_PATH && entry.reason === 'managed_checksum_mismatch'), true);
});

test('update-harness reuses manifest model assignments by default and preserves user-modified managed agents as conflicts', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-models-repo-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-models-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'update-models-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });
  const assignmentPath = join(tempRoot, 'assignment.json');
  await writeRepoFiles(tempRoot, {
    'assignment.json': `${JSON.stringify({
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
    }, null, 2)}\n`,
  });
  await installHarness(repoPath, tempRoot, 'seed-models', ['--agent-model-assignment', assignmentPath]);

  const manifestBefore = await readManifest(repoPath);
  assert.equal(manifestBefore.agent_model_assignment.agents.leader, 'openai/gpt-5');
  await writeRepoFiles(repoPath, { '.opencode/agents/leader.md': '# user edit\n' });
  const result = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json'], true);
  const report = JSON.parse(result.stdout);
  const manifestAfter = await readManifest(repoPath);

  assert.equal(report.plan.agent_model_assignment.agents.leader, 'openai/gpt-5');
  assert.equal(report.apply.skipped.some((entry) => entry.path === '.opencode/agents/leader.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(manifestAfter.agent_model_assignment.agents.leader, 'openai/gpt-5');
  assert.match(await readFile(join(repoPath, '.opencode/agents/reviewer.md'), 'utf8'), /^model: openai\/gpt-5-mini$/m);
  assert.equal(await readFile(join(repoPath, '.opencode/agents/leader.md'), 'utf8'), '# user edit\n');
});

test('normal update preserves seeded mutable drift while updating unchanged managed static files', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-mutable-drift-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-mutable-drift-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);

  const mutableBytes = '# User-maintained checkpoints\n';
  const manifestBefore = await readManifest(repoPath);
  await writeFile(join(repoPath, 'CHECKPOINTS.md'), mutableBytes);
  const result = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);
  const manifestAfter = await readManifest(repoPath);

  assert.equal(result.code, 0);
  assert.equal(await readFile(join(repoPath, 'CHECKPOINTS.md'), 'utf8'), mutableBytes);
  assert.equal(report.plan.actions.some((action) => action.path === 'CHECKPOINTS.md' && action.type === 'skip' && action.reason === 'seeded_mutable_preserved'), true);
  assert.equal(manifestAfter.files['CHECKPOINTS.md'].checksum, manifestBefore.files['CHECKPOINTS.md'].checksum);
  assert.equal(manifestAfter.files['CHECKPOINTS.md'].ownership, 'seeded_mutable');
});

test('explicit seeded repair is dry-run safe, recreates only an absent owned seed, and refuses overwrite or unsafe paths', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-repair-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-repair-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const manifestBefore = await readManifest(repoPath);
  await unlink(join(repoPath, 'CHECKPOINTS.md'));

  const beforeDryRun = await snapshotTree(repoPath);
  const dryRun = await runCli(updateCliPath, ['--repo', repoPath, '--repair-missing-seeded', 'CHECKPOINTS.md', '--mode', 'dry-run', '--json']);
  const dryReport = JSON.parse(dryRun.stdout);
  assert.deepEqual(await snapshotTree(repoPath), beforeDryRun);
  assert.deepEqual(dryReport.repairs, [{ path: 'CHECKPOINTS.md', status: 'would_repair' }]);
  assert.equal(dryReport.apply.would_apply.some((entry) => entry.path === 'CHECKPOINTS.md'), true);

  const apply = await runCli(updateCliPath, ['--repo', repoPath, '--repair-missing-seeded', 'CHECKPOINTS.md', '--mode', 'apply', '--json']);
  const applyReport = JSON.parse(apply.stdout);
  const manifestAfter = await readManifest(repoPath);
  assert.deepEqual(applyReport.repairs, [{ path: 'CHECKPOINTS.md', status: 'repaired' }]);
  assert.equal(manifestAfter.files['CHECKPOINTS.md'].ownership, 'seeded_mutable');
  assert.equal(manifestAfter.files['CHECKPOINTS.md'].checksum, sha256(await readFile(join(repoPath, 'CHECKPOINTS.md'))));
  assert.equal(manifestAfter.files['CHECKPOINTS.md'].checksum, manifestBefore.files['CHECKPOINTS.md'].checksum);

  const beforeRejected = await snapshotTree(repoPath);
  const existing = await runCli(updateCliPath, ['--repo', repoPath, '--repair-missing-seeded', 'CHECKPOINTS.md', '--mode', 'apply', '--json'], true);
  assert.equal(existing.code, 1);
  assert.match(existing.stderr, /already exists and will not be overwritten/);
  const unknown = await runCli(updateCliPath, ['--repo', repoPath, '--repair-missing-seeded', 'README.md', '--json'], true);
  assert.match(unknown.stderr, /Unknown seeded-mutable repair path/);
  const escaping = await runCli(updateCliPath, ['--repo', repoPath, '--repair-missing-seeded', '../CHECKPOINTS.md', '--json'], true);
  assert.match(escaping.stderr, /Unsafe repair path/);
  assert.deepEqual(await snapshotTree(repoPath), beforeRejected);
});

test('v1 migration preserves checksums and bytes, reports dry-run, and persists v2 only after static conflicts resolve', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-v1-migration-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-v1-migration-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const manifest = await readManifest(repoPath);
  manifest.manifest_version = 1;
  for (const entry of Object.values(manifest.files)) delete entry.ownership;
  const originalAgents = await readFile(join(repoPath, 'AGENTS.md'), 'utf8');
  const originalMutableChecksum = manifest.files['CHECKPOINTS.md'].checksum;
  await writeRepoFiles(repoPath, {
    '.agent-harness/manifest.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'AGENTS.md': '# Static user drift\n',
    'CHECKPOINTS.md': '# Legitimate mutable drift\n',
  });

  const beforeDryRun = await snapshotTree(repoPath);
  const dryRun = await runCli(updateCliPath, ['--repo', repoPath, '--json'], true);
  const dryReport = JSON.parse(dryRun.stdout);
  assert.deepEqual(dryReport.apply.migration, { from: 1, planned: true, persisted: false, to: 2 });
  assert.deepEqual(await snapshotTree(repoPath), beforeDryRun);

  const blockedApply = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json'], true);
  assert.equal((await readManifest(repoPath)).manifest_version, 1);
  assert.equal(JSON.parse(blockedApply.stdout).apply.migration.persisted, false);
  assert.equal(await readFile(join(repoPath, 'CHECKPOINTS.md'), 'utf8'), '# Legitimate mutable drift\n');

  await writeFile(join(repoPath, 'AGENTS.md'), originalAgents);
  const migratedRun = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json']);
  const migratedReport = JSON.parse(migratedRun.stdout);
  const migrated = await readManifest(repoPath);
  assert.deepEqual(migratedReport.apply.migration, { from: 1, planned: true, persisted: true, to: 2 }, JSON.stringify(migratedReport.plan.actions.filter((action) => action.type === 'conflict')));
  assert.equal(migrated.manifest_version, 2);
  assert.equal(migrated.files['AGENTS.md'].ownership, 'managed_static');
  assert.equal(migrated.files['CHECKPOINTS.md'].ownership, 'seeded_mutable');
  assert.equal(migrated.files['CHECKPOINTS.md'].checksum, originalMutableChecksum);
  assert.equal(await readFile(join(repoPath, 'CHECKPOINTS.md'), 'utf8'), '# Legitimate mutable drift\n');
});

test('v1 migration conservatively blocks an unknown static entry with checksum drift', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-v1-unknown-static-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-v1-unknown-static-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const manifest = await readManifest(repoPath);
  manifest.manifest_version = 1;
  for (const entry of Object.values(manifest.files)) delete entry.ownership;
  manifest.files['legacy/custom.txt'] = {
    checksum: sha256(Buffer.from('installed legacy bytes\n')),
    template: 'templates/base/AGENTS.md.tmpl',
  };
  await writeRepoFiles(repoPath, {
    '.agent-harness/manifest.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'legacy/custom.txt': 'user-modified legacy bytes\n',
  });
  const before = await snapshotTree(repoPath);

  const result = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json'], true);
  const report = JSON.parse(result.stdout);

  assert.equal(report.apply.migration.persisted, false);
  assert.equal(report.apply.blocked.some((entry) => entry.path === 'legacy/custom.txt' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal((await readManifest(repoPath)).manifest_version, 1);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('seeded repair rejects mismatched seed provenance without mutating the repository', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-repair-provenance-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-repair-provenance-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const manifest = await readManifest(repoPath);
  manifest.files['CHECKPOINTS.md'].template = 'templates/base/AGENTS.md.tmpl';
  await writeFile(join(repoPath, '.agent-harness/manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await unlink(join(repoPath, 'CHECKPOINTS.md'));
  const before = await snapshotTree(repoPath);

  const result = await runCli(updateCliPath, ['--repo', repoPath, '--repair-missing-seeded', 'CHECKPOINTS.md', '--mode', 'apply', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /No approved seed is available for repair path: CHECKPOINTS\.md/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('legacy update without approved model policy is blocked until an explicit approved configuration is supplied', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-legacy-policy-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-legacy-policy-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const manifest = await readManifest(repoPath);
  manifest.manifest_version = 1;
  delete manifest.configuration;
  delete manifest.agent_model_assignment;
  for (const entry of Object.values(manifest.files)) delete entry.ownership;
  await writeFile(join(repoPath, '.agent-harness/manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const before = await snapshotTree(repoPath);
  const blocked = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json'], true);
  assert.equal(blocked.code, 1);
  assert.match(blocked.stderr, /explicitly approved model policy.*--config/);
  assert.deepEqual(await snapshotTree(repoPath), before);

  const approved = await writeApprovedConfiguration(repoPath);
  t.after(() => rm(approved.directory, { force: true, recursive: true }));
  const applied = await runCli(updateCliPath, ['--repo', repoPath, '--config', approved.path, '--mode', 'apply', '--json']);
  const migrated = await readManifest(repoPath);
  assert.equal(applied.code, 0);
  assert.equal(migrated.manifest_version, 2);
  assert.equal(migrated.configuration.model_policy.mode, 'provider_default');
  assert.equal(migrated.configuration.model_policy.approved, true);
});

test('legacy version-1 configuration without architecture context is reused without rewriting its mutable document', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-legacy-architecture-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-legacy-architecture-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const manifest = await readManifest(repoPath);
  delete manifest.configuration.architecture_context;
  await writeFile(join(repoPath, '.agent-harness/manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const architecturePath = join(repoPath, 'docs/architecture.md');
  const before = await readFile(architecturePath, 'utf8');

  const result = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'dry-run', '--json']);
  const output = JSON.parse(result.stdout);
  assert.equal(output.status, 'complete');
  assert.equal(await readFile(architecturePath, 'utf8'), before);
  const architectureAction = output.plan.actions.find((entry) => entry.path === 'docs/architecture.md');
  assert.equal(architectureAction.type, 'skip');
  assert.equal(architectureAction.reason, 'seeded_mutable_preserved');
});

test('update rejects an unapproved replacement model policy before repository mutation', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-unapproved-replacement-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'update-harness-unapproved-replacement-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));
  await createManagedHarnessRepo(repoPath, tempRoot);
  const replacement = await writeApprovedConfiguration(repoPath);
  t.after(() => rm(replacement.directory, { force: true, recursive: true }));
  const configuration = JSON.parse(await readFile(replacement.path, 'utf8'));
  configuration.model_policy.approved = false;
  await writeFile(replacement.path, `${JSON.stringify(configuration, null, 2)}\n`);
  const before = await snapshotTree(repoPath);

  const result = await runCli(updateCliPath, ['--repo', repoPath, '--config', replacement.path, '--mode', 'apply', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Blocked plans cannot be rendered|model_policy\.approved/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('fails clearly when --add-skill is missing its name argument', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-missing-skill-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const before = await snapshotTree(repoPath);
  const result = await runCli(updateCliPath, ['--repo', repoPath, '--add-skill', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Missing required --add-skill <name> argument\./);
  assert.match(result.stderr, /Usage: node scripts\/update-harness\.mjs --repo <path> \[--config <approved-config\.json>\].*\[--repair-missing-seeded <repo-relative-path> \.\.\.\]/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('fails clearly when no installed harness manifest exists', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-missing-manifest-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const before = await snapshotTree(repoPath);
  const result = await runCli(updateCliPath, ['--repo', repoPath, '--add-skill', 'resilient-processing', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Existing harness manifest not found: \.agent-harness\/manifest\.json/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});
