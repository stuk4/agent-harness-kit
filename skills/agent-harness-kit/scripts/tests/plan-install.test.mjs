import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { OPENCODE_LSP_CONFIG_PATH, OPENCODE_LSP_CONFIG_TEMPLATE_PATH } from '../lib/opencode-config.mjs';
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../plan-install.mjs', import.meta.url));
const OPENCODE_AGENT_PATHS = [
  '.opencode/agents/explorer.md',
  '.opencode/agents/implementer.md',
  '.opencode/agents/leader.md',
  '.opencode/agents/repository-steward.md',
  '.opencode/agents/reviewer.md',
  '.opencode/agents/spec-builder.md',
];

function sha256(contents) {
  return `sha256:${createHash('sha256').update(contents).digest('hex')}`;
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

function diffTree(before, after) {
  return after.filter((entry) => !before.includes(entry));
}

async function runCli(args, expectFailure = false, withApprovedConfig = true) {
  let configDirectory = null;
  try {
    let finalArgs = [...args];
    const repoIndex = finalArgs.indexOf('--repo');
    const providerIndex = finalArgs.indexOf('--provider');
    const provider = providerIndex >= 0 ? finalArgs[providerIndex + 1] : 'opencode';
    if (withApprovedConfig && repoIndex >= 0 && provider === 'opencode' && !finalArgs.includes('--config') && !finalArgs.includes('--agent-model-assignment')) {
      const config = await writeApprovedConfiguration(finalArgs[repoIndex + 1]);
      configDirectory = config.directory;
      finalArgs = [...finalArgs, '--config', config.path];
    }
    return await execFileAsync(process.execPath, [cliPath, ...finalArgs]);
  } catch (error) {
    if (!expectFailure) throw error;
    return {
      code: error.code,
      stderr: error.stderr,
      stdout: error.stdout,
    };
  } finally {
    if (configDirectory) await rm(configDirectory, { force: true, recursive: true });
  }
}

test('plans backend installation deterministically without mutating the repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-backend-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({
      name: 'backend-app',
      scripts: { lint: 'eslint .', test: 'node --test' },
      dependencies: { express: '^1.0.0' },
    }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    'server/index.js': 'export default true;\n',
  });

  const before = await snapshotTree(repoPath);
  const firstRun = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json']);
  const secondRun = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json']);
  const after = await snapshotTree(repoPath);
  const plan = JSON.parse(firstRun.stdout);

  assert.equal(firstRun.stderr, '');
  assert.equal(secondRun.stdout, firstRun.stdout);
  assert.deepEqual(after, before);
  assert.equal(plan.provider, 'opencode');
  assert.equal(plan.plan_status, 'ready');
  assert.deepEqual(plan.pending_decisions, []);
  assert.deepEqual(plan.generated_agents, ['explorer', 'implementer', 'leader', 'repository-steward', 'reviewer', 'spec-builder']);
  assert.deepEqual(plan.model_policy, { approved: true, mode: 'provider_default', provider: 'opencode' });
  assert.equal(plan.actions.every((action) => action.required === true), true);
  assert.equal(plan.repo_type, 'backend');
  assert.equal(plan.package_manager, 'pnpm');
  assert.equal(plan.use_feature_list, true);
  assert.equal(plan.summary.create, 19);
  assert.equal(plan.summary.skip, 0);
  assert.equal(plan.summary.update, 0);
  assert.equal(plan.summary.conflict, 0);
  assert.deepEqual(plan.actions.map((action) => action.path), [...plan.actions.map((action) => action.path)].sort((left, right) => left.localeCompare(right)));
  assert.deepEqual(
    plan.actions.filter((action) => action.type === 'create').map((action) => action.path),
    ['.agent-harness/install-report.md', '.agent-harness/manifest.json', '.agents/scripts/refresh-skill-registry.mjs', '.agents/skill-registry.md', ...OPENCODE_AGENT_PATHS, 'AGENTS.md', 'CHECKPOINTS.md', 'docs/architecture.md', 'docs/conventions.md', 'docs/verification.md', 'feature_list.json', 'progress/archive/.gitkeep', 'progress/current.md', 'progress/history.md'],
  );
  assert.deepEqual(
    plan.actions.filter((action) => action.type === 'skip').map((action) => action.path),
    [],
  );
  assert.deepEqual(
    plan.actions.filter((action) => action.path.startsWith('.opencode/agents/')).map((action) => action.path),
    OPENCODE_AGENT_PATHS,
  );
  assert.doesNotMatch(plan.warnings.join('\n'), /progress\/archive\/\.gitkeep/);
});

test('blocks a new plan without approved architecture context and exposes no actions', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-architecture-blocked-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));
  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const config = await writeApprovedConfiguration(repoPath);
  t.after(() => rm(config.directory, { force: true, recursive: true }));
  const value = JSON.parse(await readFile(config.path, 'utf8'));
  delete value.architecture_context;
  await writeFile(config.path, `${JSON.stringify(value, null, 2)}\n`);

  const result = await runCli(['--repo', repoPath, '--config', config.path, '--json']);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.plan_status, 'blocked');
  assert.deepEqual(plan.pending_decisions, ['architecture_context']);
  assert.deepEqual(plan.actions, []);

  value.architecture_context = {
    approved: true, summary: '', observed_structure: [], approved_decisions: [], constraints: [], unknowns: ['Unknown.'],
  };
  await writeFile(config.path, `${JSON.stringify(value, null, 2)}\n`);
  const malformed = JSON.parse((await runCli(['--repo', repoPath, '--config', config.path, '--json'])).stdout);
  assert.equal(malformed.plan_status, 'blocked');
  assert.deepEqual(malformed.actions, []);
  assert.match(malformed.pending_decisions[0], /architecture_context\.summary/);
});

test('reports unmanaged required files as conflicts in a frontend-shaped repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-frontend-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({
      name: 'frontend-app',
      scripts: { dev: 'next dev' },
      dependencies: { react: '^18.0.0', next: '^14.0.0' },
    }, null, 2),
    'package-lock.json': '{"lockfileVersion":3}',
    'src/components/App.jsx': 'export default function App() { return null; }\n',
    'feature_list.json': '{"features":[]}',
  });

  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto']);
  const jsonResult = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json']);
  const after = await snapshotTree(repoPath);
  const plan = JSON.parse(jsonResult.stdout);
  const featureListAction = plan.actions.find((action) => action.path === 'feature_list.json');

  assert.deepEqual(after, before);
  assert.equal(plan.repo_type, 'frontend');
  assert.equal(featureListAction.type, 'conflict');
  assert.equal(featureListAction.reason, 'exists_unmanaged');
  assert.match(result.stdout, /feature_list.json: exists_unmanaged/);
});

test('uses manifest ownership for update and conflict decisions in a generic repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-generic-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  const agentsContents = '# Managed agents\n';
  const checkpointsContents = '# Modified checkpoints\n';
  await writeRepoFiles(repoPath, {
    'AGENTS.md': agentsContents,
    'CHECKPOINTS.md': checkpointsContents,
    '.agent-harness/manifest.json': JSON.stringify({
      manifest_version: 1,
      files: {
        'AGENTS.md': { checksum: sha256(Buffer.from(agentsContents)) },
        'CHECKPOINTS.md': { checksum: sha256(Buffer.from('# Original checkpoints\n')) },
      },
    }, null, 2),
    'README.md': '# Sparse repo\n',
  });

  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json']);
  const after = await snapshotTree(repoPath);
  const plan = JSON.parse(result.stdout);
  const agentsAction = plan.actions.find((action) => action.path === 'AGENTS.md');
  const checkpointsAction = plan.actions.find((action) => action.path === 'CHECKPOINTS.md');

  assert.deepEqual(after, before);
  assert.equal(plan.repo_type, 'generic');
  assert.equal(plan.detected.repo_type, 'generic');
  assert.equal(plan.detected.status, 'detected_not_approved');
  assert.equal(plan.configuration.repo_type, 'generic');
  assert.equal(agentsAction.type, 'update');
  assert.equal(agentsAction.reason, 'managed_checksum_match');
  assert.equal(agentsAction.ownership, 'managed_static');
  assert.equal(checkpointsAction.ownership, 'seeded_mutable');
  assert.equal(checkpointsAction.type, 'skip');
  assert.equal(checkpointsAction.reason, 'seeded_mutable_preserved');
});

test('reports unmanaged existing OpenCode agent files as conflicts', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-opencode-conflict-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'README.md': '# Repo\n',
    '.opencode/agents/leader.md': '# Existing unmanaged leader\n',
  });

  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json']);
  const after = await snapshotTree(repoPath);
  const plan = JSON.parse(result.stdout);
  const leaderAction = plan.actions.find((action) => action.path === '.opencode/agents/leader.md');

  assert.deepEqual(after, before);
  assert.equal(leaderAction.type, 'conflict');
  assert.equal(leaderAction.reason, 'exists_unmanaged');
  assert.equal(leaderAction.managed, false);
  assert.equal(plan.summary.conflict >= 1, true);
});

test('plans root OpenCode LSP config only with explicit opt-in and never adds forbidden config paths', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-opencode-lsp-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'README.md': '# Repo\n',
  });

  const before = await snapshotTree(repoPath);
  const withoutOptIn = JSON.parse((await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json'])).stdout);
  const withOptIn = JSON.parse((await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--enable-opencode-lsp', '--json'])).stdout);

  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(withoutOptIn.actions.some((action) => action.path === OPENCODE_LSP_CONFIG_PATH), false);

  const opencodeConfigAction = withOptIn.actions.find((action) => action.path === OPENCODE_LSP_CONFIG_PATH);
  assert.deepEqual(opencodeConfigAction, {
    managed: false,
    ownership: 'managed_static',
    path: OPENCODE_LSP_CONFIG_PATH,
    reason: 'missing_target',
    required: true,
    template: OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
    type: 'create',
  });
  assert.equal(withOptIn.actions.some((action) => action.path === 'opencode.jsonc'), false);
  assert.equal(withOptIn.actions.some((action) => action.path === '.opencode/opencode.json'), false);
});

test('reports unmanaged existing root opencode.json as a conflict when LSP opt-in is requested', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-opencode-json-conflict-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'README.md': '# Repo\n',
    'opencode.json': '{"$schema":"https://opencode.ai/config.json","lsp":true}\n',
  });

  const before = await snapshotTree(repoPath);
  const plan = JSON.parse((await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--enable-opencode-lsp', '--json'])).stdout);
  const opencodeConfigAction = plan.actions.find((action) => action.path === OPENCODE_LSP_CONFIG_PATH);

  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(opencodeConfigAction.type, 'conflict');
  assert.equal(opencodeConfigAction.reason, 'exists_unmanaged');
  assert.equal(opencodeConfigAction.managed, false);
});

test('reports existing unmanaged opencode.jsonc as a blocker when LSP opt-in is requested', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-opencode-jsonc-conflict-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'README.md': '# Repo\n',
    'opencode.jsonc': '{"$schema":"https://opencode.ai/config.json","lsp":true}// keep jsonc\n',
  });

  const before = await snapshotTree(repoPath);
  const plan = JSON.parse((await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--enable-opencode-lsp', '--json'])).stdout);
  const opencodeConfigAction = plan.actions.find((action) => action.path === OPENCODE_LSP_CONFIG_PATH);

  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(opencodeConfigAction.type, 'conflict');
  assert.equal(opencodeConfigAction.reason, 'opencode_jsonc_exists_unmanaged');
  assert.equal(opencodeConfigAction.blocking_path, 'opencode.jsonc');
  assert.equal(opencodeConfigAction.managed, false);
});

test('writes only the requested plan file and parent directories when --out is provided', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-out-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'out-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });

  const outPath = join(repoPath, '.agent-harness/plan/install-plan.json');
  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--out', outPath]);
  const after = await snapshotTree(repoPath);
  const createdEntries = diffTree(before, after);
  const planFromDisk = JSON.parse(await readFile(outPath, 'utf8'));

  assert.equal(result.stderr, '');
  assert.deepEqual(createdEntries, [
    '.agent-harness/:dir',
    '.agent-harness/plan/:dir',
    `.agent-harness/plan/install-plan.json:file:${sha256(Buffer.from(`${JSON.stringify(planFromDisk, null, 2)}\n`))}`,
  ]);
  assert.equal(planFromDisk.mode, 'install');
  assert.equal(planFromDisk.provider, 'opencode');
});

test('legacy assignment input cannot bypass the approved configuration gate', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-models-'));
  const tempRoot = await mkdtemp(join(tmpdir(), 'plan-install-models-temp-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(tempRoot, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'model-plan-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });
  const before = await snapshotTree(repoPath);
  const assignmentPath = join(tempRoot, 'assignment.json');
  await writeFile(assignmentPath, `${JSON.stringify({
    provider: 'opencode',
    profile: 'smart',
    source: 'manual_user',
    approved: true,
    agents: { reviewer: 'openai/gpt-5' },
  }, null, 2)}\n`);

  const plan = JSON.parse((await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--agent-model-assignment', assignmentPath, '--json'], false, false)).stdout);
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(plan.plan_status, 'blocked');
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.pending_decisions.includes('model_policy'), true);

  await writeFile(assignmentPath, `${JSON.stringify({
    provider: 'opencode',
    profile: 'invalid',
    source: 'manual_user',
    approved: true,
    agents: { reviewer: 'not a model id' },
  }, null, 2)}\n`);
  const invalid = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--agent-model-assignment', assignmentPath, '--json'], true, false);
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /agent_model_assignment\.profile|provider\/model-id/);
  assert.deepEqual(await snapshotTree(repoPath), before);
});

test('without approved config planning returns a deterministic blocked draft with detected proposals', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-blocked-config-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));
  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'detected-only', dependencies: { express: '^1.0.0' } }),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });
  const before = await snapshotTree(repoPath);
  const first = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json'], false, false);
  const second = await runCli(['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--json'], false, false);
  const plan = JSON.parse(first.stdout);
  assert.equal(second.stdout, first.stdout);
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(plan.plan_status, 'blocked');
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.detected.status, 'detected_not_approved');
  assert.equal(plan.detected.project_name, 'detected-only');
  assert.equal(plan.pending_decisions.includes('approved'), true);
  assert.equal(plan.pending_decisions.includes('model_policy'), true);
});

test('fails clearly for unsupported providers even when the OpenCode LSP flag is passed', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'plan-install-provider-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, {
    'README.md': '# Repo\n',
  });

  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'other', '--variant', 'auto', '--enable-opencode-lsp', '--json'], true);
  const after = await snapshotTree(repoPath);

  assert.equal(result.code, 1);
  assert.deepEqual(after, before);
  assert.match(result.stderr, /Unsupported provider: other/);
});
