import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { installHarness } from '../install-harness.mjs';
import { classifyActions, exitCodeForResult } from '../lib/operation-result.mjs';
import { validateHarness } from '../validate-harness.mjs';
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../install-harness.mjs', import.meta.url));
const fixturePath = fileURLToPath(new URL('../../fixtures/generic', import.meta.url));

async function pathExists(path) {
  try { await access(path); return true; } catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

async function createRepo(t, prefix = 'install-harness-repo-') {
  const repoPath = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(repoPath, { force: true, recursive: true }));
  await cp(fixturePath, repoPath, { recursive: true });
  return repoPath;
}

async function runCli(args, options = {}) {
  try {
    return await execFileAsync(process.execPath, [cliPath, ...args], options);
  } catch (error) {
    return { code: error.code, stderr: error.stderr, stdout: error.stdout };
  }
}

test('orchestrated dry-run is non-mutating, preserves config, and cleans its system-temporary workspace', async (t) => {
  const repoPath = await createRepo(t);
  const workspaceParent = await mkdtemp(join(tmpdir(), 'install-workspace-parent-'));
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'generic' });
  t.after(() => rm(workspaceParent, { force: true, recursive: true }));
  t.after(() => rm(config.directory, { force: true, recursive: true }));

  const result = await runCli(['--repo', repoPath, '--config', config.path, '--mode', 'dry-run', '--json'], {
    env: { ...process.env, TMPDIR: workspaceParent },
  });
  assert.equal(result.code, undefined);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, 'install');
  assert.equal(report.operation_mode, 'dry-run');
  assert.equal(report.status, 'complete');
  assert.equal(report.mutated, false);
  assert.equal(report.temporary_workspace.cleanup, 'complete');
  assert.equal(await pathExists(join(repoPath, 'AGENTS.md')), false);
  assert.equal(await pathExists(config.path), true);
  assert.deepEqual(await readdir(workspaceParent), []);
});

test('orchestrated apply writes a coherent persistent report and manifest, validates, reloads, and hands off', async (t) => {
  const repoPath = await createRepo(t);
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'generic' });
  t.after(() => rm(config.directory, { force: true, recursive: true }));

  const result = await runCli(['--repo', repoPath, '--config', config.path, '--mode', 'apply', '--json']);
  assert.equal(result.code, undefined, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.status, 'complete');
  assert.equal(output.authorized_partial, false);
  assert.equal(output.mutated, true);
  assert.equal(output.validation.valid, true);
  assert.equal(output.reload_required, true);
  assert.deepEqual(output.handoff, {
    required: true,
    target: 'named_harness_agents',
    next_agent: 'none',
    reason: 'Harness maintenance is complete; no project task was requested by this command.',
  });

  const reportSource = await readFile(join(repoPath, '.agent-harness/install-report.md'), 'utf8');
  for (const heading of ['Approved Decisions', 'Command States', 'Actions', 'Temporary Workspace Cleanup', 'Validation', 'Reload Required', 'Named-Agent Handoff']) {
    assert.match(reportSource, new RegExp(`## ${heading}`));
  }
  assert.doesNotMatch(reportSource, /agent-harness-kit-install-[A-Za-z0-9]/);
  assert.match(reportSource, /## Architecture Context[\s\S]*approved context remains evidence-bounded/i);
  assert.match(reportSource, /docs\/architecture\.md action: created/);
  assert.match(reportSource, /did not authorize application-code changes/);
  const manifest = JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
  assert.equal(manifest.configuration.schema_version, 1);
  assert.equal(manifest.configuration.architecture_context.approved, true);
  const expectedChecksum = `sha256:${createHash('sha256').update(reportSource).digest('hex')}`;
  assert.deepEqual(manifest.files['.agent-harness/install-report.md'], {
    checksum: expectedChecksum,
    generator: 'install-report',
    ownership: 'managed_static',
  });
  assert.equal((await validateHarness(repoPath, { requireInstallReport: true })).valid, true);
  assert.equal(await pathExists(join(repoPath, '.agent-harness/plan.json')), false);
  assert.equal(await pathExists(join(repoPath, 'rendered')), false);

  await writeFile(join(repoPath, '.agent-harness/install-report.md'), `${reportSource}\nuser edit\n`);
  const staleReportValidation = await validateHarness(repoPath, { requireInstallReport: true });
  assert.equal(staleReportValidation.valid, false);
  assert.equal(staleReportValidation.errors.some((entry) => entry.path === '.agent-harness/install-report.md' && entry.code === 'managed_checksum_mismatch'), true);
});

test('mandatory preflight conflict exits 1 before mutation and still cleans temporary state', async (t) => {
  const repoPath = await createRepo(t);
  const workspaceParent = await mkdtemp(join(tmpdir(), 'install-conflict-workspaces-'));
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'generic' });
  t.after(() => rm(workspaceParent, { force: true, recursive: true }));
  t.after(() => rm(config.directory, { force: true, recursive: true }));
  await writeFile(join(repoPath, 'AGENTS.md'), 'unmanaged\n');

  const result = await runCli(['--repo', repoPath, '--config', config.path, '--mode', 'apply', '--allow-partial', '--json'], {
    env: { ...process.env, TMPDIR: workspaceParent },
  });
  assert.equal(result.code, 1);
  const output = JSON.parse(result.stdout);
  assert.equal(output.status, 'failed');
  assert.equal(output.authorized_partial, false);
  assert.equal(output.mutated, false);
  assert.equal(output.conflicts.some((entry) => entry.path === 'AGENTS.md' && entry.required), true);
  assert.equal(await readFile(join(repoPath, 'AGENTS.md'), 'utf8'), 'unmanaged\n');
  assert.equal(await pathExists(join(repoPath, 'feature_list.json')), false);
  assert.deepEqual(await readdir(workspaceParent), []);
});

test('render failure and cleanup failure are classified without deleting user configuration', async (t) => {
  const repoPath = await createRepo(t);
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'generic' });
  t.after(() => rm(config.directory, { force: true, recursive: true }));
  let ownedWorkspace = null;
  const result = await installHarness({ configurationPath: config.path, operationMode: 'apply', repoPath }, {
    mkdtemp: async (prefix) => {
      ownedWorkspace = await mkdtemp(prefix);
      t.after(() => rm(ownedWorkspace, { force: true, recursive: true }));
      return ownedWorkspace;
    },
    renderPlan: async () => { throw new Error('synthetic render failure'); },
    rm: async () => { throw new Error('synthetic cleanup failure'); },
  });
  assert.equal(result.status, 'failed');
  assert.equal(result.failure_kind, 'operational');
  assert.equal(result.temporary_workspace.cleanup, 'failed');
  assert.equal(result.temporary_workspace.path, ownedWorkspace);
  assert.equal(result.validation.errors.some((entry) => entry.message === 'synthetic render failure'), true);
  assert.equal(result.warnings.some((entry) => entry.includes(ownedWorkspace)), true);
  assert.equal(await pathExists(config.path), true);
});

test('partial authorization cannot downgrade required failures and exit codes remain stable', () => {
  const optionalPlan = { actions: [{ path: 'optional.txt', type: 'skip', reason: 'optional_unavailable', required: false }] };
  const applyReport = { applied: [], blocked: [], would_apply: [] };
  const unauthorized = classifyActions({ allowPartial: false, applyReport, operationMode: 'dry-run', plan: optionalPlan });
  const authorized = classifyActions({ allowPartial: true, applyReport, operationMode: 'dry-run', plan: optionalPlan });
  assert.equal(unauthorized.status, 'partial');
  assert.equal(unauthorized.authorized_partial, false);
  assert.equal(authorized.status, 'partial');
  assert.equal(authorized.authorized_partial, true);
  assert.equal(exitCodeForResult(unauthorized), 3);
  assert.equal(exitCodeForResult(authorized), 0);

  const required = classifyActions({
    allowPartial: true,
    applyReport,
    operationMode: 'dry-run',
    plan: { actions: [{ path: 'required.txt', type: 'conflict', reason: 'unsafe', required: true }] },
  });
  assert.equal(required.status, 'failed');
  assert.equal(required.authorized_partial, false);
  assert.equal(exitCodeForResult({ ...required, failure_kind: 'operational' }), 1);
  assert.equal(exitCodeForResult({ ...required, failure_kind: 'validation' }), 2);
});

test('invalid CLI uses exact contract and does not create a workspace', async (t) => {
  const repoPath = await createRepo(t);
  const result = await runCli(['--repo', repoPath, '--mode', 'dry-run']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Missing required --config <approved-config\.json> argument/);
  assert.match(result.stderr, /Usage: node scripts\/install-harness\.mjs --repo <path> --config <approved-config\.json> --mode dry-run\|apply \[--allow-partial\] \[--json\]/);
});
