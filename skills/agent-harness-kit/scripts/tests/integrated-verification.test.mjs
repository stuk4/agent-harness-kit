import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { access, cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { inspectRepository } from '../inspect-repo.mjs';
import { installHarness } from '../install-harness.mjs';
import { createInstallPlan } from '../plan-install.mjs';
import { renderPlan } from '../render-templates.mjs';
import { validateHarness } from '../validate-harness.mjs';
import { buildApprovedConfiguration, writeApprovedConfiguration } from './helpers/approved-configuration.mjs';
import {
  assertExternalActorStops,
  simulateCloseout,
  simulateImplementation,
  simulateReview,
  simulateSpecification,
  simulateStart,
  simulateSteward,
} from './helpers/lifecycle-simulation.mjs';

const fixturesRoot = fileURLToPath(new URL('../../fixtures/', import.meta.url));

async function exists(path) {
  try { await access(path); return true; } catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

async function treeDigest(rootPath, prefix = '') {
  const entries = await readdir(join(rootPath, prefix), { withFileTypes: true });
  const output = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) output.push(`${path}/`, ...await treeDigest(rootPath, path));
    else output.push(`${path}:${createHash('sha256').update(await readFile(join(rootPath, path))).digest('hex')}`);
  }
  return output;
}

async function disposableFixture(t, fixtureName) {
  const sourcePath = join(fixturesRoot, fixtureName);
  const sourceBefore = await treeDigest(sourcePath);
  const tempRoot = await mkdtemp(join(tmpdir(), `integrated-${fixtureName}-`));
  const repoPath = join(tempRoot, 'repo');
  await cp(sourcePath, repoPath, { recursive: true });
  t.after(() => rm(tempRoot, { force: true, recursive: true }));
  return { repoPath, sourceBefore, sourcePath };
}

async function assertValid(repoPath, transition) {
  const report = await validateHarness(repoPath);
  assert.equal(report.valid, true, `${transition}: ${JSON.stringify(report.errors)}`);
}

test('four-variant orchestrated install/render matrix is complete, clean, deterministic, and source-fixture safe', async (t) => {
  const matrix = [
    ['backend-nest', 'backend'],
    ['frontend-next', 'frontend'],
    ['fullstack-express-react', 'fullstack'],
    ['generic', 'generic'],
  ];

  for (const [fixtureName, repoType] of matrix) {
    await t.test(repoType, async (t) => {
      const { repoPath, sourceBefore, sourcePath } = await disposableFixture(t, fixtureName);
      const inspection = await inspectRepository(repoPath);
      assert.equal(inspection.repo_type, repoType);

      const blocked = await createInstallPlan({ provider: 'opencode', repoPath, variant: 'auto' });
      assert.equal(blocked.plan_status, 'blocked');
      assert.deepEqual(blocked.actions, []);
      assert.ok(blocked.pending_decisions.length > 0);

      const configuration = await buildApprovedConfiguration(repoPath, { repo_type: repoType });
      const plan = await createInstallPlan({ configuration, provider: 'opencode', repoPath, variant: 'auto' });
      assert.equal(plan.plan_status, 'ready');
      assert.equal(plan.repo_type, repoType);

      const renderedPath = await mkdtemp(join(tmpdir(), `integrated-render-${repoType}-`));
      t.after(() => rm(renderedPath, { force: true, recursive: true }));
      const render = await renderPlan({ outPath: renderedPath, plan, repoPath });
      assert.equal(render.summary.rendered, 17);
      assert.equal(render.summary.not_rendered, 2);
      const architecture = await readFile(join(renderedPath, 'docs/architecture.md'), 'utf8');
      if (repoType === 'fullstack') assert.match(architecture, /backend and frontend observations in separate subsections/i);
      if (repoType === 'generic') {
        assert.doesNotMatch(architecture, /^The repository (?:uses|has|implements) .*(?:controller|database|frontend|backend|scheduler|ingestion)/imu);
      }

      const config = await writeApprovedConfiguration(repoPath, { repo_type: repoType });
      t.after(() => rm(config.directory, { force: true, recursive: true }));
      const dryRun = await installHarness({ configurationPath: config.path, operationMode: 'dry-run', repoPath });
      assert.equal(dryRun.status, 'complete');
      assert.equal(dryRun.mutated, false);
      assert.equal(dryRun.temporary_workspace.cleanup, 'complete');
      assert.equal(await exists(join(repoPath, 'AGENTS.md')), false);

      const apply = await installHarness({ configurationPath: config.path, operationMode: 'apply', repoPath });
      assert.equal(apply.status, 'complete', JSON.stringify(apply.validation.errors));
      assert.equal(apply.validation.valid, true);
      assert.equal(apply.temporary_workspace.cleanup, 'complete');
      assert.equal(await exists(join(repoPath, '.agent-harness/plan.json')), false);
      assert.equal(await exists(join(repoPath, 'rendered')), false);
      const manifest = JSON.parse(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'));
      const report = await readFile(join(repoPath, '.agent-harness/install-report.md'), 'utf8');
      assert.equal(manifest.repo_type, repoType);
      assert.match(report, new RegExp(`Repository type: ${repoType}`));
      await assertValid(repoPath, `${repoType} installed`);
      assert.deepEqual(await treeDigest(sourcePath), sourceBefore);
    });
  }
});

test('deterministic named-agent lifecycle validates through explicit user-approved closeout and mutable ownership drift', async (t) => {
  const { repoPath } = await disposableFixture(t, 'fullstack-express-react');
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'fullstack' });
  t.after(() => rm(config.directory, { force: true, recursive: true }));
  const install = await installHarness({ configurationPath: config.path, operationMode: 'apply', repoPath });
  assert.equal(install.status, 'complete');
  await assertValid(repoPath, 'initial idle harness');

  const roleClauses = {
    'spec-builder': /only this named role may create feature entries/i,
    leader: /Existing clear feature: dispatch one `implementer`/i,
    implementer: /Implement exactly one/i,
    'repository-steward': /Editable Allowlist/i,
    reviewer: /APPROVED \| CHANGES_REQUESTED/i,
  };
  for (const [role, clause] of Object.entries(roleClauses)) {
    assert.match(await readFile(join(repoPath, `.opencode/agents/${role}.md`), 'utf8'), clause, role);
  }

  const manifestBefore = await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8');
  const feature = await simulateSpecification(repoPath);
  await assertValid(repoPath, 'specification');
  await simulateStart(repoPath, feature);
  await assertValid(repoPath, 'leader start');
  await simulateImplementation(repoPath, feature);
  await assertValid(repoPath, 'implementation');
  await simulateSteward(repoPath, feature);
  await assertValid(repoPath, 'steward gate');
  await simulateReview(repoPath, feature);
  await assertValid(repoPath, 'approved review');
  await simulateCloseout(repoPath, feature, {
    reviewApproved: true,
    userApproval: { approved: true, source: 'fixture-user' },
  });
  await assertValid(repoPath, 'approved closeout');

  const closed = JSON.parse(await readFile(join(repoPath, 'feature_list.json'), 'utf8'));
  assert.equal(closed.features[0].status, 'done');
  assert.match(await readFile(join(repoPath, 'progress/current.md'), 'utf8'), /## Status\s*\nidle/u);
  assert.match(await readFile(join(repoPath, 'progress/history.md'), 'utf8'), /User approval: explicit fixture-user evidence/u);
  const archived = await readdir(join(repoPath, 'progress/archive'));
  for (const phase of ['impl', 'steward', 'review']) assert.ok(archived.some((name) => name.startsWith(`${phase}_${feature.id}_`)));
  assert.equal(await readFile(join(repoPath, '.agent-harness/manifest.json'), 'utf8'), manifestBefore);
});

test('actor, phase, approval, progress-state, mutable-structure, and managed-drift negatives are rejected', async (t) => {
  const { repoPath } = await disposableFixture(t, 'generic');
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'generic' });
  t.after(() => rm(config.directory, { force: true, recursive: true }));
  assert.equal((await installHarness({ configurationPath: config.path, operationMode: 'apply', repoPath })).status, 'complete');

  assert.throws(() => assertExternalActorStops({ agentsAvailable: true, requestedPhase: 'implement' }), /must hand off implement to implementer/u);
  assert.throws(() => assertExternalActorStops({ agentsAvailable: false, requestedPhase: 'start' }), /reload required.*generic fallback is forbidden/u);
  const feature = await simulateSpecification(repoPath);
  await assert.rejects(simulateImplementation(repoPath, feature, { actor: 'spec-builder' }), /required actor is implementer/u);
  await simulateStart(repoPath, feature);
  await assert.rejects(simulateCloseout(repoPath, feature, { actor: 'implementer' }), /required actor is leader/u);
  await simulateImplementation(repoPath, feature);
  await assert.rejects(simulateReview(repoPath, feature, { editProduct: true }), /cannot edit product files/u);
  await assert.rejects(simulateSteward(repoPath, feature, { targetPath: 'src/forbidden.js' }), /outside allowlist/u);
  await assert.rejects(simulateCloseout(repoPath, feature, { userApproval: { approved: true, source: 'fixture-user' } }), /requires APPROVED review/u);
  await simulateSteward(repoPath, feature);
  await simulateReview(repoPath, feature);
  await assert.rejects(simulateCloseout(repoPath, feature, { reviewApproved: true }), /explicit fixture user approval/u);

  const currentPath = join(repoPath, 'progress/current.md');
  const validCurrent = await readFile(currentPath, 'utf8');
  await writeFile(currentPath, validCurrent.replace(`${feature.id} / ${feature.name}`, '99 / wrong_feature'));
  let invalid = await validateHarness(repoPath);
  assert.equal(invalid.errors.some((entry) => entry.code === 'progress_active_feature_mismatch'), true);
  await writeFile(currentPath, validCurrent);
  await assertValid(repoPath, 'restored mutable progress');

  const featureListPath = join(repoPath, 'feature_list.json');
  const validFeatureList = await readFile(featureListPath, 'utf8');
  await writeFile(featureListPath, '{ invalid json\n');
  invalid = await validateHarness(repoPath);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.some((entry) => entry.path === 'feature_list.json'), true);
  await writeFile(featureListPath, validFeatureList);

  const agentsPath = join(repoPath, 'AGENTS.md');
  await writeFile(agentsPath, `${await readFile(agentsPath, 'utf8')}\nmanaged drift\n`);
  invalid = await validateHarness(repoPath);
  assert.equal(invalid.errors.some((entry) => entry.code === 'managed_checksum_mismatch' && entry.path === 'AGENTS.md'), true);
});
