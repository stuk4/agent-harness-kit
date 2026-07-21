import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { formatMinimalOpenCodeLspConfig, OPENCODE_LSP_CONFIG_PATH, OPENCODE_LSP_CONFIG_TEMPLATE_PATH } from '../lib/opencode-config.mjs';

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
  const planResult = await runCli(planCliPath, ['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', ...planArgs, '--json']);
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
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.validation, null);
  assert.deepEqual(report.plan.installed_skills, ['resilient-processing']);
  assert.deepEqual(report.skills.requested, ['resilient-processing']);
  assert.deepEqual(report.skills.added, ['resilient-processing']);
  assert.deepEqual(report.skills.already_present, []);
  assert.deepEqual(report.skills.final_installed, ['resilient-processing']);
  assert.deepEqual(report.skills.registry, { path: '.agents/skill-registry.md', status: 'missing' });
  assert.deepEqual(report.skills.verified, []);
  assert.deepEqual(report.skills.warnings, [{
    code: 'skill_not_verified',
    path: '.agents/skill-registry.md',
    reason: 'registry_missing',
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
  ]);
  const firstReport = JSON.parse(firstRun.stdout);
  const firstManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');
  const firstManifest = JSON.parse(firstManifestText);
  const firstSnapshot = await snapshotTree(repoPath);
  const renderedImplementer = await readFile(join(repoPath, '.opencode/agents/implementer.md'), 'utf8');

  assert.equal(firstRun.code, 0);
  assert.equal(firstRun.stderr, '');
  assert.equal(await readFile(join(repoPath, 'AGENTS.md'), 'utf8'), customAgents);
  assert.equal(await readFile(join(repoPath, '.opencode/agents/leader.md'), 'utf8'), customLeader);
  assert.equal(await readFile(join(repoPath, 'README.md'), 'utf8'), unmanagedContents);
  assert.deepEqual(firstReport.skills.requested, ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.deepEqual(firstReport.skills.added, ['alpha-skill', 'resilient-processing']);
  assert.deepEqual(firstReport.skills.already_present, ['zeta-skill']);
  assert.deepEqual(firstReport.skills.final_installed, ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.deepEqual(firstReport.skills.warnings, []);
  assert.deepEqual(firstReport.skills.verified.map((entry) => entry.name), ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.deepEqual(firstManifest.installed_skills, ['alpha-skill', 'resilient-processing', 'zeta-skill']);
  assert.equal(firstReport.apply.manifest.written, true);
  assert.equal(firstReport.apply.skipped.some((entry) => entry.path === 'AGENTS.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(firstReport.apply.skipped.some((entry) => entry.path === '.opencode/agents/leader.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(firstReport.validation.valid, false);
  assert.equal(firstReport.validation.errors.some((entry) => entry.code === 'managed_checksum_mismatch' && entry.path === 'AGENTS.md'), true);
  assert.equal(firstReport.validation.errors.some((entry) => entry.code === 'managed_checksum_mismatch' && entry.path === '.opencode/agents/leader.md'), true);
  assert.match(renderedImplementer, /## Installed Skills Context/);
  assert.match(renderedImplementer, /`alpha-skill`/);
  assert.match(renderedImplementer, /`resilient-processing`/);
  assert.match(renderedImplementer, /`zeta-skill`/);
  assert.equal(firstSnapshot.some((entry) => entry.includes('.new')), false);

  const secondRun = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--add-skill', 'resilient-processing', '--json']);
  const secondReport = JSON.parse(secondRun.stdout);
  const secondManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');
  const secondSnapshot = await snapshotTree(repoPath);
  const thirdRun = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--add-skill', 'resilient-processing', '--json']);
  const thirdManifestText = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');
  const thirdSnapshot = await snapshotTree(repoPath);

  assert.equal(secondRun.code, 0);
  assert.equal(secondRun.stderr, '');
  assert.equal(thirdRun.stdout, secondRun.stdout);
  assert.deepEqual(firstSnapshot, secondSnapshot);
  assert.deepEqual(secondSnapshot, thirdSnapshot);
  assert.equal(secondManifestText, firstManifestText);
  assert.equal(thirdManifestText, secondManifestText);
  assert.deepEqual(secondReport.skills.added, []);
  assert.deepEqual(secondReport.skills.already_present, ['resilient-processing']);
  assert.deepEqual(secondReport.skills.final_installed, ['alpha-skill', 'resilient-processing', 'zeta-skill']);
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
  const conflictRun = await runCli(updateCliPath, ['--repo', repoPath, '--json']);
  const conflictReport = JSON.parse(conflictRun.stdout);

  assert.equal(conflictRun.code, 0);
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
      agents: { leader: 'openai/gpt-5', reviewer: 'openai/gpt-5-mini' },
    }, null, 2)}\n`,
  });
  await installHarness(repoPath, tempRoot, 'seed-models', ['--agent-model-assignment', assignmentPath]);

  const manifestBefore = await readManifest(repoPath);
  assert.equal(manifestBefore.agent_model_assignment.agents.leader, 'openai/gpt-5');
  await writeRepoFiles(repoPath, { '.opencode/agents/leader.md': '# user edit\n' });
  const result = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json']);
  const report = JSON.parse(result.stdout);
  const manifestAfter = await readManifest(repoPath);

  assert.equal(report.plan.agent_model_assignment.agents.leader, 'openai/gpt-5');
  assert.equal(report.apply.skipped.some((entry) => entry.path === '.opencode/agents/leader.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(manifestAfter.agent_model_assignment.agents.leader, 'openai/gpt-5');
  assert.match(await readFile(join(repoPath, '.opencode/agents/reviewer.md'), 'utf8'), /^model: openai\/gpt-5-mini$/m);
  assert.equal(await readFile(join(repoPath, '.opencode/agents/leader.md'), 'utf8'), '# user edit\n');
});

test('fails clearly when --add-skill is missing its name argument', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'update-harness-missing-skill-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const before = await snapshotTree(repoPath);
  const result = await runCli(updateCliPath, ['--repo', repoPath, '--add-skill', '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Missing required --add-skill <name> argument\./);
  assert.match(result.stderr, /Usage: node scripts\/update-harness\.mjs --repo <path> \[--add-skill <name> \.\.\.\] \[--agent-model-assignment <path>\] \[--mode dry-run\|apply\] \[--json\]/);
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
