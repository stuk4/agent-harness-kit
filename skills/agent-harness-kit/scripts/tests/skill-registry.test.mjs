import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import { installHarness } from '../install-harness.mjs';
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);

async function createRepo(t) {
  const repoPath = await mkdtemp(join(tmpdir(), 'registry-installed-'));
  const config = await writeApprovedConfiguration(repoPath, { repo_type: 'generic' });
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(config.directory, { force: true, recursive: true })]));
  assert.equal((await installHarness({ configurationPath: config.path, operationMode: 'apply', repoPath })).status, 'complete');
  return repoPath;
}

async function addSkill(repoPath, directory, name, description) {
  const path = join(repoPath, directory, name, 'SKILL.md');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `---\nname: ${name}\ndescription: ${description}\n---\n`);
}

async function run(repoPath, args = []) {
  try { return { code: 0, ...await execFileAsync(process.execPath, ['.agents/scripts/refresh-skill-registry.mjs', ...args], { cwd: repoPath }) }; }
  catch (error) { return { code: error.code, stderr: error.stderr, stdout: error.stdout }; }
}

async function tree(repoPath, prefix = '') {
  const output = [];
  for (const entry of (await readdir(join(repoPath, prefix), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) output.push(`${path}/`, ...await tree(repoPath, path));
    else output.push(`${path}:${await readFile(join(repoPath, path), 'utf8')}`);
  }
  return output;
}

test('generated registry refresh is deterministic, sorted, project-preferred, and touches only registry output', async (t) => {
  const repoPath = await createRepo(t);
  await addSkill(repoPath, 'skills', 'zeta-skill', 'Zeta skill');
  await addSkill(repoPath, '.agents/skills', 'alpha-skill', 'Alpha skill');
  const before = await tree(repoPath);
  const first = await run(repoPath);
  const firstRegistry = await readFile(join(repoPath, '.agents/skill-registry.md'), 'utf8');
  const afterFirst = await tree(repoPath);
  const second = await run(repoPath);
  const afterSecond = await tree(repoPath);
  assert.equal(first.code, 0, first.stderr);
  assert.equal(second.code, 0, second.stderr);
  assert.equal(await readFile(join(repoPath, '.agents/skill-registry.md'), 'utf8'), firstRegistry);
  assert.ok(firstRegistry.indexOf('alpha-skill') < firstRegistry.indexOf('zeta-skill'));
  assert.deepEqual(afterSecond, afterFirst);
  const changed = afterFirst.filter((entry) => !before.includes(entry)).map((entry) => entry.split(':')[0]);
  assert.deepEqual(changed, ['.agents/skill-registry.md']);
});

test('--require resolves every valid name and failure preserves previous registry bytes', async (t) => {
  const repoPath = await createRepo(t);
  await addSkill(repoPath, 'skills', 'required-skill', 'Required skill');
  await addSkill(repoPath, 'skills', 'second-skill', 'Second skill');
  const success = await run(repoPath, ['--require', 'required-skill', 'second-skill']);
  assert.equal(success.code, 0, success.stderr);
  assert.match(success.stdout, /required-skill\t\.\/skills\/required-skill\/SKILL\.md/);
  assert.match(success.stdout, /second-skill\t\.\/skills\/second-skill\/SKILL\.md/);
  const previous = await readFile(join(repoPath, '.agents/skill-registry.md'));
  const missing = await run(repoPath, ['--require', 'missing-skill']);
  assert.equal(missing.code, 1);
  assert.match(missing.stderr, /Missing required skill\(s\): missing-skill/);
  assert.deepEqual(await readFile(join(repoPath, '.agents/skill-registry.md')), previous);
  const invalid = await run(repoPath, ['--require', '../unsafe']);
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /Invalid required skill name/);
  assert.deepEqual(await readFile(join(repoPath, '.agents/skill-registry.md')), previous);
});
