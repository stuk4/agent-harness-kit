import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { installHarness } from '../install-harness.mjs';
import { validateHarness } from '../validate-harness.mjs';
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../validate-harness.mjs', import.meta.url));
const fixturePath = fileURLToPath(new URL('../../fixtures/generic', import.meta.url));

async function createInstalledRepo(t, options = {}) {
  const repoPath = await mkdtemp(join(tmpdir(), 'complete-validator-'));
  await cp(fixturePath, repoPath, { recursive: true });
  const config = await writeApprovedConfiguration(repoPath, { repo_type: options.repo_type ?? 'generic', ...(options.configuration ?? {}) });
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(config.directory, { force: true, recursive: true })]));
  const result = await installHarness({ configurationPath: config.path, operationMode: 'apply', repoPath });
  assert.equal(result.status, 'complete', JSON.stringify(result.validation.errors));
  return repoPath;
}

async function writeRepoFile(repoPath, path, contents) {
  await mkdir(dirname(join(repoPath, path)), { recursive: true });
  await writeFile(join(repoPath, path), contents);
}

async function runCli(args) {
  try { return { code: 0, ...await execFileAsync(process.execPath, [cliPath, ...args]) }; }
  catch (error) { return { code: error.code, stderr: error.stderr, stdout: error.stdout }; }
}

async function snapshot(repoPath, prefix = '') {
  const entries = await readdir(join(repoPath, prefix), { withFileTypes: true });
  const output = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) output.push(`${path}/`, ...await snapshot(repoPath, path));
    else output.push(`${path}:${(await readFile(join(repoPath, path))).length}`);
  }
  return output;
}

test('complete validation is deterministic, read-only, and CLI failures exit 2', async (t) => {
  const repoPath = await createInstalledRepo(t);
  const before = await snapshot(repoPath);
  const first = await runCli(['--repo', repoPath, '--json']);
  const second = await runCli(['--repo', repoPath, '--json']);
  assert.equal(first.code, 0, first.stderr);
  assert.equal(first.stdout, second.stdout);
  assert.equal(JSON.parse(first.stdout).valid, true);
  assert.deepEqual(await snapshot(repoPath), before);

  await unlink(join(repoPath, 'CHECKPOINTS.md'));
  const invalid = await runCli(['--repo', repoPath, '--json']);
  assert.equal(invalid.code, 2);
  assert.equal(JSON.parse(invalid.stdout).errors.some((entry) => entry.code === 'required_file_missing' && entry.path === 'CHECKPOINTS.md'), true);
});

test('fixed required artifacts and provider roles are independent of manifest enumeration', async (t) => {
  const required = [
    'AGENTS.md', 'feature_list.json', 'CHECKPOINTS.md', 'docs/architecture.md',
    'docs/conventions.md', 'docs/verification.md', 'progress/current.md',
    'progress/history.md', '.agent-harness/install-report.md',
    '.agents/scripts/refresh-skill-registry.mjs', '.agents/skill-registry.md',
    '.opencode/agents/leader.md',
  ];
  const baseline = await createInstalledRepo(t);
  for (const path of required) {
    const copy = await mkdtemp(join(tmpdir(), 'missing-required-'));
    t.after(() => rm(copy, { force: true, recursive: true }));
    await cp(baseline, copy, { recursive: true });
    const manifestPath = join(copy, '.agent-harness/manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    delete manifest.files[path];
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    await unlink(join(copy, path));
    const report = await validateHarness(copy);
    assert.equal(report.valid, false, path);
    assert.equal(report.errors.some((entry) => entry.path === path), true, path);
  }
});

test('OpenCode inventory, frontmatter, model policy, temperature, and role clauses are enforced', async (t) => {
  const repoPath = await createInstalledRepo(t);
  const leaderPath = join(repoPath, '.opencode/agents/leader.md');
  let leader = await readFile(leaderPath, 'utf8');
  leader = leader.replace('temperature: 0.3', 'model: unapproved/model\ntemperature: 0.9').replace('Never implement product files.', 'Implement product files when useful.');
  await writeFile(leaderPath, leader);
  await writeRepoFile(repoPath, '.opencode/agents/unknown.md', '---\ndescription: Unknown\nmode: subagent\ntemperature: 0.0\npermission:\n  read: allow\n---\n');
  const report = await validateHarness(repoPath);
  for (const code of ['opencode_inventory_manifest_mismatch', 'opencode_temperature_mismatch', 'opencode_model_policy_mismatch', 'opencode_role_clause_missing']) {
    assert.equal(report.errors.some((entry) => entry.code === code), true, code);
  }
});

test('manifest provider, configuration, ownership, provenance, static checksum, and registry consistency are enforced', async (t) => {
  const repoPath = await createInstalledRepo(t);
  const manifestPath = join(repoPath, '.agent-harness/manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.provider = 'other';
  manifest.variant = 'frontend';
  delete manifest.files['AGENTS.md'].ownership;
  delete manifest.files['AGENTS.md'].template;
  manifest.installed_skills = ['missing-skill'];
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const report = await validateHarness(repoPath);
  for (const code of ['manifest_unsupported_provider', 'manifest_variant_mismatch', 'manifest_invalid_configuration', 'manifest_invalid_ownership', 'manifest_missing_entry_source', 'installed_skill_missing_from_registry']) {
    assert.equal(report.errors.some((entry) => entry.code === code), true, code);
  }
});

test('legitimate seeded lifecycle mutation validates and active progress mismatches fail', async (t) => {
  const repoPath = await createInstalledRepo(t);
  const featureList = {
    _meta: { rules: { valid_status: ['pending', 'in_progress', 'done', 'blocked'] }, next_id: 2 },
    features: [{ id: 1, name: 'sample_feature', status: 'in_progress' }],
  };
  await writeFile(join(repoPath, 'feature_list.json'), `${JSON.stringify(featureList, null, 2)}\n`);
  await writeFile(join(repoPath, 'progress/current.md'), '# Current Session\n\n## Status\nin_progress\n\n## Feature\n1 / sample_feature\n');
  assert.equal((await validateHarness(repoPath)).valid, true);

  await writeFile(join(repoPath, 'progress/current.md'), '# Current Session\n\n## Status\nin_progress\n\n## Feature\n2 / other_feature\n');
  const report = await validateHarness(repoPath);
  assert.equal(report.errors.some((entry) => entry.code === 'progress_active_feature_mismatch'), true);
});

test('current report phase relationships and review-active-feature coherence are enforced', async (t) => {
  const repoPath = await createInstalledRepo(t);
  const featureList = {
    _meta: { rules: { valid_status: ['pending', 'in_progress', 'done'] }, next_id: 3 },
    features: [{ id: 1, name: 'one', status: 'done' }, { id: 2, name: 'two', status: 'in_progress' }],
  };
  await writeFile(join(repoPath, 'feature_list.json'), `${JSON.stringify(featureList, null, 2)}\n`);
  await writeFile(join(repoPath, 'progress/current.md'), '# Current Session\n\n## Status\nin_progress\n\n## Feature\n2 / two\n');
  await writeFile(join(repoPath, 'progress/review_1_one.md'), '# Review\n\nVerdict: APPROVED\n');
  const report = await validateHarness(repoPath);
  assert.equal(report.errors.some((entry) => entry.code === 'review_active_feature_mismatch'), true);
  assert.equal(report.errors.some((entry) => entry.code === 'review_without_implementation'), true);
});

test('command/template/reference constraints and report coherence are checked', async (t) => {
  const repoPath = await createInstalledRepo(t);
  const verificationPath = join(repoPath, 'docs/verification.md');
  await writeFile(verificationPath, `${await readFile(verificationPath, 'utf8')}\n{{unresolved}}\n\`docs/missing.md\`\n\`\`\`bash\nnull\n\`\`\`\n`);
  const reportPath = join(repoPath, '.agent-harness/install-report.md');
  await writeFile(reportPath, (await readFile(reportPath, 'utf8')).replace('reload_required: true', 'reload_required: false'));
  const report = await validateHarness(repoPath);
  for (const code of ['unresolved_placeholder', 'mandatory_local_reference_missing', 'invalid_executable_command', 'install_report_reload_missing', 'managed_checksum_mismatch', 'install_report_false_complete']) {
    assert.equal(report.errors.some((entry) => entry.code === code), true, code);
  }
});

test('usage errors exit 1', async () => {
  const result = await runCli(['--json']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Missing required --repo <path> argument/);
});
