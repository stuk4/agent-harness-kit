import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';
import { validateHarness as validateInstalledCandidate } from '../validate-harness.mjs';

const execFileAsync = promisify(execFile);
const fixturesRootPath = fileURLToPath(new URL('../../fixtures/', import.meta.url));
const inspectCliPath = fileURLToPath(new URL('../inspect-repo.mjs', import.meta.url));
const planCliPath = fileURLToPath(new URL('../plan-install.mjs', import.meta.url));
const renderCliPath = fileURLToPath(new URL('../render-templates.mjs', import.meta.url));
const applyCliPath = fileURLToPath(new URL('../apply-harness.mjs', import.meta.url));
const updateCliPath = fileURLToPath(new URL('../update-harness.mjs', import.meta.url));
const validateCliPath = fileURLToPath(new URL('../validate-harness.mjs', import.meta.url));

function sha256(contents) {
  return `sha256:${createHash('sha256').update(contents).digest('hex')}`;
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

async function copyFixtureToTemp(t, fixtureName) {
  const sourcePath = join(fixturesRootPath, fixtureName);
  const tempRootPath = await mkdtemp(join(tmpdir(), `fixture-${fixtureName}-`));
  const repoPath = join(tempRootPath, 'repo');
  t.after(() => rm(tempRootPath, { recursive: true, force: true }));
  await cp(sourcePath, repoPath, { recursive: true });
  return { repoPath, sourcePath, tempRootPath };
}

async function createWorkingPaths(t, label) {
  const workPath = await mkdtemp(join(tmpdir(), `${label}-`));
  t.after(() => rm(workPath, { recursive: true, force: true }));
  return {
    planPath: join(workPath, 'plan.json'),
    renderedPath: join(workPath, 'rendered'),
  };
}

async function createPlan(repoPath, planPath) {
  const config = await writeApprovedConfiguration(repoPath);
  const result = await runCli(planCliPath, ['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', '--config', config.path, '--json']);
  await rm(config.directory, { recursive: true, force: true });
  assert.equal(result.code, 0);
  assert.equal(result.stderr, '');
  await writeFile(planPath, result.stdout);
  return JSON.parse(result.stdout);
}

async function installHarness(repoPath, t, label) {
  const { planPath, renderedPath } = await createWorkingPaths(t, label);
  const inspection = JSON.parse((await runCli(inspectCliPath, ['--repo', repoPath, '--json'])).stdout);
  const plan = await createPlan(repoPath, planPath);
  const render = JSON.parse((await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', renderedPath, '--json'])).stdout);
  const dryRunApply = JSON.parse((await runCli(applyCliPath, ['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'dry-run', '--json'])).stdout);
  const apply = JSON.parse((await runCli(applyCliPath, ['--repo', repoPath, '--plan', planPath, '--rendered', renderedPath, '--mode', 'apply', '--json'])).stdout);
  const validation = await validateInstalledCandidate(repoPath, { requireInstallReport: false });
  return { apply, dryRunApply, inspection, plan, render, validation };
}

test('backend, frontend, and generic fixtures support representative inspect, plan, and render flows on disposable copies', async (t) => {
  const expected = [
    { fixtureName: 'backend-nest', projectName: 'backend-nest-fixture', repoType: 'backend' },
    { fixtureName: 'frontend-next', projectName: 'frontend-next-fixture', repoType: 'frontend' },
    { fixtureName: 'generic', projectName: 'generic-fixture', repoType: 'generic' },
  ];

  for (const fixture of expected) {
    const sourceSnapshotBefore = await snapshotTree(join(fixturesRootPath, fixture.fixtureName));
    const { repoPath } = await copyFixtureToTemp(t, fixture.fixtureName);
    const { planPath, renderedPath } = await createWorkingPaths(t, `acceptance-${fixture.fixtureName}`);
    const inspection = JSON.parse((await runCli(inspectCliPath, ['--repo', repoPath, '--json'])).stdout);
    const plan = await createPlan(repoPath, planPath);
    const render = JSON.parse((await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', renderedPath, '--json'])).stdout);
    const sourceSnapshotAfter = await snapshotTree(join(fixturesRootPath, fixture.fixtureName));

    assert.equal(inspection.project_name, fixture.projectName);
    assert.equal(inspection.repo_type, fixture.repoType);
    assert.equal(plan.repo_type, fixture.repoType);
    assert.equal(plan.summary.create, 19);
    assert.equal(plan.summary.skip, 0);
    assert.equal(plan.summary.conflict, 0);
    assert.equal(render.summary.rendered, 17);
    assert.equal(render.summary.not_rendered, 2);
    assert.deepEqual(sourceSnapshotAfter, sourceSnapshotBefore);
    assert.equal(sourceSnapshotBefore.some((entry) => entry.includes('node_modules/')), false);
    assert.equal(sourceSnapshotBefore.some((entry) => entry.startsWith('.agent-harness/')), false);
  }
});

test('initial install flow succeeds against a disposable fixture copy and validates the installed harness', async (t) => {
  const sourceSnapshotBefore = await snapshotTree(join(fixturesRootPath, 'backend-nest'));
  const { repoPath } = await copyFixtureToTemp(t, 'backend-nest');
  const result = await installHarness(repoPath, t, 'acceptance-install-backend');
  const manifest = JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
  const sourceSnapshotAfter = await snapshotTree(join(fixturesRootPath, 'backend-nest'));

  assert.equal(result.inspection.repo_type, 'backend');
  assert.equal(result.plan.summary.create, 19);
  assert.equal(result.render.summary.rendered, 17);
  assert.deepEqual(result.dryRunApply.summary, { applied: 0, blocked: 0, skipped: 2, would_apply: 17 });
  assert.deepEqual(result.apply.summary, { applied: 17, blocked: 0, skipped: 1, would_apply: 0 });
  assert.equal(result.apply.manifest.written, true);
  assert.equal(result.validation.valid, true);
  assert.deepEqual(result.validation.errors, []);
  assert.equal(Object.keys(manifest.files).length, 17);
  assert.deepEqual(sourceSnapshotAfter, sourceSnapshotBefore);
});

test('user-modified managed files are preserved and reported as conflicts during update on a disposable installed fixture copy', async (t) => {
  const sourceSnapshotBefore = await snapshotTree(join(fixturesRootPath, 'backend-nest'));
  const { repoPath } = await copyFixtureToTemp(t, 'backend-nest');
  await installHarness(repoPath, t, 'acceptance-update-seed');

  const manifestBefore = JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
  const modifiedAgents = '# User-modified agents\n';
  await writeFile(join(repoPath, 'AGENTS.md'), modifiedAgents);

  const updateResult = await runCli(updateCliPath, ['--repo', repoPath, '--mode', 'apply', '--json'], true);
  const updateReport = JSON.parse(updateResult.stdout);
  const manifestAfter = JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
  const sourceSnapshotAfter = await snapshotTree(join(fixturesRootPath, 'backend-nest'));

  assert.equal(updateResult.code, 1);
  assert.equal(updateResult.stderr, '');
  assert.equal(await readFile(join(repoPath, 'AGENTS.md'), 'utf8'), modifiedAgents);
  assert.equal(updateReport.plan.actions.some((action) => action.path === 'AGENTS.md' && action.type === 'conflict' && action.reason === 'managed_checksum_mismatch'), true);
  assert.equal(updateReport.apply.skipped.some((entry) => entry.path === 'AGENTS.md' && entry.reason === 'managed_checksum_mismatch'), true);
  assert.equal(updateReport.validation.valid, false);
  assert.equal(updateReport.status, 'failed');
  assert.equal(updateReport.mutated, false);
  assert.equal(manifestAfter.files['AGENTS.md'].checksum, manifestBefore.files['AGENTS.md'].checksum);
  assert.notEqual(manifestAfter.files['AGENTS.md'].checksum, sha256(Buffer.from(modifiedAgents)));
  assert.deepEqual(sourceSnapshotAfter, sourceSnapshotBefore);
});
