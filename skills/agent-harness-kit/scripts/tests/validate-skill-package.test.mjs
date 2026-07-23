import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL('../validate-skill-package.mjs', import.meta.url));
const REQUIRED_SCRIPTS = [
  'scripts/apply-harness.mjs',
  'scripts/discover-models.mjs',
  'scripts/install-harness.mjs',
  'scripts/inspect-repo.mjs',
  'scripts/plan-install.mjs',
  'scripts/render-templates.mjs',
  'scripts/update-harness.mjs',
  'scripts/validate-harness.mjs',
  'scripts/validate-skill-package.mjs',
];

function sha256(contents) {
  return createHash('sha256').update(contents).digest('hex');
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

async function runCli({ args = [], cwd, expectFailure = false }) {
  try {
    const result = await execFileAsync(process.execPath, [cliPath, ...args], { cwd });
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

function createSkillFrontmatter({
  description = 'Install, inspect, validate, and safely update repository agent harnesses. Use when the user asks to set up or maintain a multi-provider harness.',
  name = 'agent-harness-kit',
} = {}) {
  return [
    '---',
    `name: ${name}`,
    `description: ${description}`,
    '---',
    '',
    '# Skill',
    '',
  ].join('\n');
}

async function createValidPackage(rootPath, options = {}) {
  const files = {
    'SKILL.md': createSkillFrontmatter(options.frontmatter ?? {}),
    'README.md': '# Package\n',
    'templates/base/AGENTS.md.tmpl': '# Agents\n',
    'schemas/installation-configuration.schema.json': `${JSON.stringify({ type: 'object' }, null, 2)}\n`,
    'schemas/harness-manifest.schema.json': `${JSON.stringify({ type: 'object' }, null, 2)}\n`,
    'references/datoschile-observed-decisions.md': '# Reference\n',
    'fixtures/example/README.md': '# Fixture\n',
    ...(options.files ?? {}),
  };

  for (const relativePath of REQUIRED_SCRIPTS) {
    if (!Object.hasOwn(files, relativePath)) files[relativePath] = '#!/usr/bin/env node\n';
  }

  await writeRepoFiles(rootPath, files);
}

async function createPackageWorkspace(prefix) {
  const workspacePath = await mkdtemp(join(tmpdir(), prefix));
  const packageRoot = join(workspacePath, 'agent-harness-kit');
  await mkdir(packageRoot, { recursive: true });
  return { packageRoot, workspacePath };
}

test('valid provider-independent package returns deterministic human and JSON output without mutating files', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-valid-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await createValidPackage(rootPath);
  const before = await snapshotTree(rootPath);
  const firstJsonRun = await runCli({ args: ['--json'], cwd: rootPath });
  const secondJsonRun = await runCli({ args: ['--json'], cwd: rootPath });
  const humanRun = await runCli({ cwd: rootPath });
  const after = await snapshotTree(rootPath);
  const report = JSON.parse(firstJsonRun.stdout);

  assert.equal(firstJsonRun.code, 0);
  assert.equal(firstJsonRun.stderr, '');
  assert.equal(secondJsonRun.stdout, firstJsonRun.stdout);
  assert.deepEqual(after, before);
  assert.equal(report.valid, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings, []);
  assert.match(humanRun.stdout, new RegExp(`Root: ${report.root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.match(humanRun.stdout, /Valid: yes/);
  assert.match(humanRun.stdout, /Summary: errors=0, warnings=0, files_scanned=/);
});

test('validator supports --root from outside the package directory', async (t) => {
  const workspacePath = await mkdtemp(join(tmpdir(), 'validate-skill-package-root-'));
  const packageRoot = join(workspacePath, 'agent-harness-kit');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await mkdir(packageRoot, { recursive: true });
  await createValidPackage(packageRoot);
  const result = await runCli({ args: ['--root', 'agent-harness-kit', '--json'], cwd: workspacePath });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 0);
  assert.equal(report.valid, true);
  assert.equal(report.root, await realpath(packageRoot));
});

test('missing required artifacts fail with exit code 2 and do not mutate files', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-missing-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await createValidPackage(rootPath);
  await rm(join(rootPath, 'README.md'));
  await rm(join(rootPath, 'scripts', 'plan-install.mjs'));
  const before = await snapshotTree(rootPath);
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const after = await snapshotTree(rootPath);
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.deepEqual(after, before);
  assert.equal(report.errors.some((issue) => issue.code === 'required_artifact_missing' && issue.path === 'README.md'), true);
  assert.equal(report.errors.some((issue) => issue.code === 'required_artifact_missing' && issue.path === 'scripts/plan-install.mjs'), true);
});

test('invalid SKILL.md frontmatter fails validation', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-frontmatter-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await createValidPackage(rootPath, {
    files: {
      'SKILL.md': ['---', 'name: ', 'description: useful', '---', '', '# Skill', ''].join('\n'),
    },
  });
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'skill_frontmatter_field_missing' && issue.path === 'SKILL.md#name'), true);
});

test('unexpected or placeholder SKILL.md names fail validation', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-name-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await createValidPackage(rootPath, {
    frontmatter: {
      name: '<skill-package-name>',
    },
  });
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'skill_frontmatter_name_invalid' && issue.path === 'SKILL.md#name'), true);
  assert.equal(report.errors.some((issue) => issue.code === 'skill_frontmatter_name_unexpected' && issue.path === 'SKILL.md#name'), true);
});

test('package root directory name must match the expected skill name', async (t) => {
  const workspacePath = await mkdtemp(join(tmpdir(), 'validate-skill-package-dirname-'));
  const packageRoot = join(workspacePath, 'wrong-name');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await mkdir(packageRoot, { recursive: true });
  await createValidPackage(packageRoot);
  const result = await runCli({ args: ['--root', 'wrong-name', '--json'], cwd: workspacePath, expectFailure: true });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'package_root_name_unexpected' && issue.path === '.'), true);
  assert.equal(report.errors.some((issue) => issue.code === 'skill_frontmatter_name_parent_mismatch' && issue.path === 'SKILL.md#name'), true);
});

test('fixtures directory with only .gitkeep is not publication ready', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-fixtures-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await createValidPackage(rootPath);
  await rm(join(rootPath, 'fixtures'), { recursive: true, force: true });
  await writeRepoFiles(rootPath, { 'fixtures/.gitkeep': '' });
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'fixtures_not_publication_ready' && issue.path === 'fixtures'), true);
});

test('obvious local absolute paths fail validation', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-paths-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  const localPath = ['/Use', 'rs/alice/project/file.txt'].join('');
  await createValidPackage(rootPath, {
    files: {
      'references/datoschile-observed-decisions.md': `Path: ${localPath}\n`,
    },
  });
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'obvious_local_absolute_path' && issue.path === 'references/datoschile-observed-decisions.md'), true);
});

test('obvious secrets fail validation without echoing the secret value', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-secrets-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  const secretLine = ['pass', 'word', ' = "VerySecretValue123"'].join('');
  await createValidPackage(rootPath, {
    files: {
      'scripts/apply-harness.mjs': `${secretLine}\n`,
    },
  });
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const report = JSON.parse(result.stdout);
  const finding = report.errors.find((issue) => issue.code === 'obvious_secret' && issue.path === 'scripts/apply-harness.mjs');

  assert.equal(result.code, 2);
  assert.ok(finding);
  assert.equal(finding.detail.includes('VerySecretValue123'), false);
});

test('active placeholder, skeleton, and legacy command guidance fail validation', async (t) => {
  const { packageRoot: rootPath, workspacePath } = await createPackageWorkspace('validate-skill-package-docs-');
  t.after(() => rm(workspacePath, { recursive: true, force: true }));

  await createValidPackage(rootPath, {
    files: {
      'README.md': [
        '# Package',
        '',
        'Usage (future)',
        '',
        '```bash',
        'skill install <placeholder-package-name>',
        '```',
        '',
        'This package is a skeleton.',
      ].join('\n'),
    },
  });
  const result = await runCli({ args: ['--json'], cwd: rootPath, expectFailure: true });
  const report = JSON.parse(result.stdout);

  assert.equal(result.code, 2);
  assert.equal(report.errors.some((issue) => issue.code === 'active_skeleton_status' && issue.path === 'README.md'), true);
  assert.equal(report.errors.some((issue) => issue.code === 'legacy_skill_command' && issue.path === 'README.md'), true);
  assert.equal(report.errors.some((issue) => issue.code === 'active_placeholder_metadata' && issue.path === 'README.md'), true);
});

test('usage errors return exit code 1', async () => {
  const result = await runCli({ args: ['--repo', '.'], cwd: process.cwd(), expectFailure: true });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Unknown argument: --repo/);
  assert.match(result.stderr, /Usage: node scripts\/validate-skill-package\.mjs \[--root <path>] \[--json\]/);
});
