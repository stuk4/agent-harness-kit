import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../discover-models.mjs', import.meta.url));

async function writeRepoFiles(basePath, files) {
  await Promise.all(Object.entries(files).map(async ([relativePath, contents]) => {
    const targetPath = join(basePath, relativePath);
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, contents);
  }));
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
    lines.push(`${relativePath}:file:${await readFile(join(basePath, relativePath), 'utf8')}`);
  }
  return lines;
}

async function runCli(args, options = {}, expectFailure = false) {
  try {
    return await execFileAsync(process.execPath, [cliPath, ...args], options);
  } catch (error) {
    if (!expectFailure) throw error;
    return { code: error.code, stderr: error.stderr, stdout: error.stdout };
  }
}

test('discovers OpenCode models from a provider command without mutating the repo', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'discover-models-repo-'));
  const binPath = await mkdtemp(join(tmpdir(), 'discover-models-bin-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(binPath, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const scriptPath = join(binPath, 'opencode');
  await writeFile(scriptPath, '#!/bin/sh\nprintf "openai/gpt-5\\nanthropic/claude-sonnet-4-5-20250929\\n"\n');
  await chmod(scriptPath, 0o755);

  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'opencode', '--json'], {
    env: { ...process.env, PATH: `${binPath}:${process.env.PATH}` },
  });
  const report = JSON.parse(result.stdout);

  assert.equal(result.stderr, '');
  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(report.status, 'available');
  assert.deepEqual(report.models, ['anthropic/claude-sonnet-4-5-20250929', 'openai/gpt-5']);
});

test('reports unavailable discovery safely when opencode models cannot run', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'discover-models-unavailable-repo-'));
  t.after(() => rm(repoPath, { force: true, recursive: true }));

  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const before = await snapshotTree(repoPath);
  const result = await runCli(['--repo', repoPath, '--provider', 'opencode', '--json'], {
    env: { ...process.env, PATH: '' },
  });
  const report = JSON.parse(result.stdout);

  assert.deepEqual(await snapshotTree(repoPath), before);
  assert.equal(report.status, 'unavailable');
  assert.equal(report.source, 'unavailable');
  assert.equal(report.models.length, 0);
  assert.match(report.warnings[0], /manual model list|provider defaults/i);
});
