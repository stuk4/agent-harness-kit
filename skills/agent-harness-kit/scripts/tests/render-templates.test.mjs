import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  formatMinimalOpenCodeLspConfig,
  OPENCODE_LSP_CONFIG_PATH,
  parseOpenCodeConfig,
  validateMinimalOpenCodeLspConfig,
} from '../lib/opencode-config.mjs';
import { writeApprovedConfiguration } from './helpers/approved-configuration.mjs';

const execFileAsync = promisify(execFile);
const packageRootPath = fileURLToPath(new URL('../../', import.meta.url));
const planCliPath = fileURLToPath(new URL('../plan-install.mjs', import.meta.url));
const renderCliPath = fileURLToPath(new URL('../render-templates.mjs', import.meta.url));
const unresolvedPattern = /\{\{[a-z_]+\}\}/;
const OPENCODE_AGENT_PATHS = [
  '.opencode/agents/explorer.md',
  '.opencode/agents/implementer.md',
  '.opencode/agents/leader.md',
  '.opencode/agents/repository-steward.md',
  '.opencode/agents/reviewer.md',
  '.opencode/agents/spec-builder.md',
];

function parseOpenCodeFrontmatter(markdown) {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(match, 'expected OpenCode frontmatter');

  const parsed = {};
  let currentObject = null;

  function coerceScalar(value) {
    if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
    return value;
  }

  for (const line of match[1].split('\n')) {
    if (line.trim() === '') continue;
    const nested = line.match(/^  ([A-Za-z_][A-Za-z0-9_-]*):\s*(.+)$/);
    if (nested) {
      assert.ok(currentObject, `unexpected nested frontmatter line: ${line}`);
      currentObject[nested[1]] = coerceScalar(nested[2]);
      continue;
    }

    const topLevel = line.match(/^([A-Za-z_][A-Za-z0-9_-]*):(?:\s*(.+))?$/);
    assert.ok(topLevel, `unexpected frontmatter line: ${line}`);
    const [, key, value = ''] = topLevel;
    if (value === '') {
      parsed[key] = {};
      currentObject = parsed[key];
      continue;
    }

    parsed[key] = coerceScalar(value);
    currentObject = null;
  }

  return parsed;
}

function assertValidOpenCodeAgent(markdown, expectedMode, expectedModel = null) {
  const frontmatter = parseOpenCodeFrontmatter(markdown);

  assert.equal(typeof frontmatter.description, 'string');
  assert.equal(frontmatter.description.length > 0, true);
  assert.equal(frontmatter.mode, expectedMode);
  assert.deepEqual(
    Object.keys(frontmatter).sort((left, right) => left.localeCompare(right)),
    [...(expectedModel ? ['model'] : []), 'description', 'mode', 'permission', 'temperature'].sort((left, right) => left.localeCompare(right)),
  );
  assert.equal(typeof frontmatter.temperature, 'number');
  assert.equal(frontmatter.temperature >= 0 && frontmatter.temperature <= 1, true);
  assert.equal(typeof frontmatter.permission, 'object');
  assert.equal(Array.isArray(frontmatter.permission), false);
  if (expectedModel) assert.equal(frontmatter.model, expectedModel);

  const allowedActions = new Set(['allow', 'ask', 'deny']);
  for (const [key, value] of Object.entries(frontmatter.permission)) {
    assert.equal(allowedActions.has(value), true, `unexpected permission ${key}: ${value}`);
  }

  return frontmatter;
}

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

async function collectFiles(basePath, prefix = '') {
  const directoryPath = prefix ? join(basePath, prefix) : basePath;
  const entries = await readdir(directoryPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...await collectFiles(basePath, relativePath));
      continue;
    }
    files.push(relativePath);
  }
  return files;
}

async function runCli(cliPath, args, expectFailure = false) {
  try {
    return await execFileAsync(process.execPath, [cliPath, ...args]);
  } catch (error) {
    if (!expectFailure) throw error;
    return { code: error.code, stderr: error.stderr, stdout: error.stdout };
  }
}

async function writePlanFromInstall(repoPath, planPath, extraArgs = [], configurationOverrides = {}) {
  const assignmentIndex = extraArgs.indexOf('--agent-model-assignment');
  let overrides = {};
  let finalExtraArgs = [...extraArgs];
  if (assignmentIndex >= 0) {
    const assignment = JSON.parse(await readFile(extraArgs[assignmentIndex + 1], 'utf8'));
    overrides = { model_policy: { ...assignment, mode: 'per_agent' } };
    finalExtraArgs.splice(assignmentIndex, 2);
  }
  const config = await writeApprovedConfiguration(repoPath, { ...configurationOverrides, ...overrides });
  try {
    const result = await runCli(planCliPath, ['--repo', repoPath, '--provider', 'opencode', '--variant', 'auto', ...finalExtraArgs, '--config', config.path, '--json']);
    await writeFile(planPath, result.stdout);
    return JSON.parse(result.stdout);
  } finally {
    await rm(config.directory, { force: true, recursive: true });
  }
}

test('package usage states OpenCode support, standalone ownership, external stop, restart, and named-agent handoff', async () => {
  for (const relativePath of ['README.md', 'SKILL.md']) {
    const contents = await readFile(join(packageRootPath, relativePath), 'utf8');
    assert.match(contents, /Currently supports OpenCode/i, relativePath);
    assert.match(contents, /other providers are not implemented/i, relativePath);
    assert.match(contents, /standalone outputs[\s\S]{0,40}user-owned|user-owned[\s\S]{0,40}standalone outputs/i, relativePath);
    assert.match(contents, /do not provide the cleanup themselves/i, relativePath);
    assert.match(contents, /external maintenance/i, relativePath);
    assert.match(contents, /stop before (?:changing|editing) `feature_list\.json`/i, relativePath);
    assert.match(contents, /quit and\s+restart OpenCode or begin a fresh session/i, relativePath);
    assert.match(contents, /generic assistant/i, relativePath);
    assert.match(contents, /`spec-builder`[\s\S]*`leader`/i, relativePath);
  }
});

test('renders backend plans deterministically without mutating final repo targets', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-backend-repo-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-backend-out-'));
  const planPath = join(await mkdtemp(join(tmpdir(), 'render-backend-plan-')), 'plan.json');
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true }), rm(dirname(planPath), { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({
      name: 'backend-app',
      scripts: { lint: 'eslint .', build: 'node build.mjs', test: 'node --test' },
      dependencies: { express: '^1.0.0' },
    }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    'server/index.js': 'export default true;\n',
  });

  const repoBefore = await snapshotTree(repoPath);
  const plan = await writePlanFromInstall(repoPath, planPath);
  const firstRun = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);
  const firstReport = JSON.parse(firstRun.stdout);
  const renderedTree = await snapshotTree(outPath);
  const renderedFiles = await collectFiles(outPath);
  const featureList = JSON.parse(await readFile(join(outPath, 'feature_list.json'), 'utf8'));
  const renderedAgents = await readFile(join(outPath, 'AGENTS.md'), 'utf8');
  const renderedPaths = new Set(firstReport.rendered.map((entry) => entry.path));
  const opencodeAgents = Object.fromEntries(await Promise.all(OPENCODE_AGENT_PATHS.map(async (relativePath) => [relativePath, await readFile(join(outPath, relativePath), 'utf8')])));

  assert.deepEqual(await snapshotTree(repoPath), repoBefore);
  assert.equal(firstReport.summary.rendered, firstReport.rendered.length);
  assert.equal(firstReport.summary.not_rendered, firstReport.not_rendered.length);
  assert.equal(firstReport.repo_type, 'backend');
  assert.equal(firstReport.provider, 'opencode');
  assert.equal(firstRun.stderr, '');
  assert.equal(featureList._meta.description, 'Feature backlog for backend-app');
  assert.match(renderedAgents, /provider-native semantic navigation/i);
  assert.match(renderedAgents, /Installed skills/i);
  assert.match(renderedAgents, /none recorded in `\.agent-harness\/manifest\.json`/i);
  assert.match(renderedAgents, /do not\s+invent configuration/i);
  assert.doesNotMatch(renderedAgents, /code-nav|code_nav_supported_languages/);
  assert.equal(renderedPaths.has('AGENTS.md'), true);
  assert.equal(renderedPaths.has('CHECKPOINTS.md'), true);
  assert.equal(renderedPaths.has('docs/architecture.md'), true);
  assert.equal(renderedPaths.has('feature_list.json'), true);
  assert.deepEqual(
    [...renderedPaths].filter((path) => path.startsWith('.opencode/agents/')).sort((left, right) => left.localeCompare(right)),
    OPENCODE_AGENT_PATHS,
  );
  assert.equal(renderedFiles.includes('.agent-harness/install-report.md'), false);
  assert.equal(renderedFiles.includes('.agent-harness/manifest.json'), false);
  assert.deepEqual(firstReport.not_rendered.map((entry) => entry.path), ['.agent-harness/install-report.md', '.agent-harness/manifest.json']);
  assertValidOpenCodeAgent(opencodeAgents['.opencode/agents/leader.md'], 'primary');
  assertValidOpenCodeAgent(opencodeAgents['.opencode/agents/spec-builder.md'], 'primary');
  assertValidOpenCodeAgent(opencodeAgents['.opencode/agents/implementer.md'], 'subagent');
  assertValidOpenCodeAgent(opencodeAgents['.opencode/agents/reviewer.md'], 'subagent');
  assertValidOpenCodeAgent(opencodeAgents['.opencode/agents/explorer.md'], 'subagent');
  assertValidOpenCodeAgent(opencodeAgents['.opencode/agents/repository-steward.md'], 'subagent');
  assert.match(opencodeAgents['.opencode/agents/leader.md'], /Never implement product files/i);
  assert.match(opencodeAgents['.opencode/agents/leader.md'], /Installed Skills Context/i);
  assert.match(opencodeAgents['.opencode/agents/leader.md'], /none recorded in `\.agent-harness\/manifest\.json`/i);
  assert.match(opencodeAgents['.opencode/agents/spec-builder.md'], /Do not implement it/i);
  assert.match(opencodeAgents['.opencode/agents/reviewer.md'], /Never edit product files/i);
  assert.match(opencodeAgents['.opencode/agents/explorer.md'], /The caller owns\s+diagnosis, scope, planning, recommendations, and decisions/i);
  assert.match(opencodeAgents['.opencode/agents/repository-steward.md'], /docs\/architecture\.md[\s\S]*docs\/conventions\.md[\s\S]*docs\/verification\.md[\s\S]*CHECKPOINTS\.md/i);
  for (const [path, contents] of Object.entries(opencodeAgents)) {
    const normalized = contents.replace(/\s+/g, ' ');
    assert.match(normalized, /https:\/\/opencode\.ai\/docs\/lsp/);
    assert.match(normalized, /OpenCode LSP is disabled by default/i, path);
    assert.match(normalized, /prompt wording alone does not enable it/i, path);
    assert.match(normalized, /verify current official OpenCode documentation/i, path);
    assert.match(normalized, /existing OpenCode configuration has enabled it/i, path);
    assert.match(normalized, /If that link is stale, unavailable, or unusable, search for current official OpenCode LSP documentation/i, path);
    assert.match(normalized, /do not invent configuration/i, path);
    assert.match(normalized, /Do not create or modify `opencode\.json` or `opencode\.jsonc` just to enable LSP/i, path);
    assert.match(normalized, /quit and restart OpenCode or begin a fresh session/i, path);
    assert.match(normalized, /generic assistant/i, path);
    assert.match(normalized, /never install, update, repair, or rewrite harness infrastructure/i, path);
    assert.match(normalized, /`SPEC\.md` when it exists/i, path);
    assert.doesNotMatch(contents, /code-nav|code_nav_supported_languages/);
    assert.doesNotMatch(contents, /^model:/m);
    assert.doesNotMatch(contents, /^tools:/m);
  }
  for (const file of renderedFiles) {
    assert.doesNotMatch(await readFile(join(outPath, file), 'utf8'), unresolvedPattern, `unexpected unresolved placeholder in ${file}`);
  }

  await rm(outPath, { force: true, recursive: true });
  await mkdir(outPath, { recursive: true });
  const secondRun = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);

  assert.equal(secondRun.stdout, firstRun.stdout);
  assert.deepEqual(await snapshotTree(outPath), renderedTree);
  assert.equal(plan.summary.create >= 10, true);
  assert.equal(plan.summary.skip, 0);
});

test('renders all four approved repository variants with neutral evidence boundaries and safe command states', async (t) => {
  const cases = [
    {
      name: 'backend',
      marker: /Approved Architecture Summary/i,
    },
    {
      name: 'frontend',
      marker: /Approved Architecture Summary/i,
    },
    {
      name: 'fullstack',
      marker: /Approved Architecture Summary/i,
    },
    {
      name: 'generic',
      marker: /Approved Architecture Summary/i,
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      const repoPath = await mkdtemp(join(tmpdir(), `render-${scenario.name}-repo-`));
      const planDir = await mkdtemp(join(tmpdir(), `render-${scenario.name}-plan-`));
      const outPath = await mkdtemp(join(tmpdir(), `render-${scenario.name}-out-`));
      t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));

      await writeRepoFiles(repoPath, { 'README.md': '# Sparse repo\n' });
      const planPath = join(planDir, 'plan.json');
      const plan = await writePlanFromInstall(repoPath, planPath, [], {
        repo_type: scenario.name,
        commands: {
          lint: { command: 'npm run lint', state: 'configured' },
          build: { state: 'not_configured' },
          test: { command: 'node --test', state: 'configured' },
          type_check: { state: 'not_configured' },
          start: { state: 'not_configured' },
        },
      });
      const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);
      const report = JSON.parse(result.stdout);
      const architecture = await readFile(join(outPath, 'docs/architecture.md'), 'utf8');
      const conventions = await readFile(join(outPath, 'docs/conventions.md'), 'utf8');
      const verification = await readFile(join(outPath, 'docs/verification.md'), 'utf8');
      const checkpoints = await readFile(join(outPath, 'CHECKPOINTS.md'), 'utf8');
      const agents = await readFile(join(outPath, 'AGENTS.md'), 'utf8');

      assert.equal(report.repo_type, scenario.name);
      assert.equal(report.rendered.some((entry) => entry.path === 'AGENTS.md'), true);
      assert.deepEqual(
        report.rendered.filter((entry) => entry.path.startsWith('.opencode/agents/')).map((entry) => entry.path).sort((left, right) => left.localeCompare(right)),
        OPENCODE_AGENT_PATHS,
      );
      assert.equal(plan.repo_type, scenario.name);
      for (const relativePath of OPENCODE_AGENT_PATHS) {
        assertValidOpenCodeAgent(await readFile(join(outPath, relativePath), 'utf8'), relativePath.endsWith('leader.md') || relativePath.endsWith('spec-builder.md') ? 'primary' : 'subagent');
      }
      assert.match(architecture, scenario.marker);
      assert.match(architecture, /Application architecture is not yet documented/);
      assert.match(architecture, /no intended structure is presented as implemented/i);
      assert.match(verification, /```bash\nnpm run lint\n```/);
      assert.match(verification, /```bash\nnode --test\n```/);
      assert.equal((verification.match(/No configurado — confirmado por el usuario\./g) ?? []).length, 3);
      assert.doesNotMatch(verification, /```(?:bash)?\n(?:null|undefined|\s*)\n```/);
      assert.doesNotMatch(`${agents}\n${checkpoints}\n${conventions}`, /`(?:null|undefined)`|```bash\n\s*\n```/);
      assert.match(agents, /Read `SPEC\.md` when it exists/);
      assert.match(agents, /external maintenance actor/i);
      assert.match(agents, /generic assistant\s+must not execute their workflow as a fallback/i);
      if (scenario.name === 'generic') {
        assert.doesNotMatch(architecture, /handlers or controllers|guards|DTOs|mappers|repositories|database entities|HTTP clients|databases|schedulers|cron workers|ingestion pipelines|checkpoints|frontend component\/page layouts/i);
        assert.doesNotMatch(conventions, /src\/<domain>|src\/clients|controller|DTO|mapper|database|scheduler|cron|ingestion/i);
      }
    });
  }
});

test('renders approved architecture fields in distinct neutral sections', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-architecture-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-architecture-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-architecture-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));
  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const context = {
    approved: true, summary: 'A deliberately neutral library boundary.',
    observed_structure: ['One package manifest is observed.'],
    approved_decisions: ['A public API boundary is intended.'],
    constraints: ['No application file changes are authorized.'],
    unknowns: ['Runtime integration is unknown.'],
  };
  const planPath = join(planDir, 'plan.json');
  await writePlanFromInstall(repoPath, planPath, [], { architecture_context: context });
  await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);
  const source = await readFile(join(outPath, 'docs/architecture.md'), 'utf8');
  for (const heading of ['Observed Structure', 'Approved Decisions', 'Constraints', 'Unknowns And Follow-Up Questions']) assert.match(source, new RegExp(`## ${heading}`));
  for (const value of [context.summary, ...context.observed_structure, ...context.approved_decisions, ...context.constraints, ...context.unknowns]) assert.match(source, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(source, /controller|database|frontend|scheduler|ingestion|src\//i);
});

test('fails before writing when a ready plan command state is invalid', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-invalid-command-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-invalid-command-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-invalid-command-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));
  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const planPath = join(planDir, 'plan.json');
  const plan = await writePlanFromInstall(repoPath, planPath);
  plan.configuration.commands.start = { command: null, state: 'configured' };
  await writeFile(planPath, `${JSON.stringify(plan, null, 2)}\n`);
  const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json'], true);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /configuration\.commands\.start\.command must be a non-empty string/);
  assert.deepEqual(await snapshotTree(outPath), []);
});

test('renders opted-in OpenCode LSP config exactly and does not generate forbidden alternatives', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-opencode-config-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-opencode-config-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-opencode-config-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'config-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });

  const planPath = join(planDir, 'plan.json');
  await writePlanFromInstall(repoPath, planPath, ['--enable-opencode-lsp']);
  const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);
  const report = JSON.parse(result.stdout);
  const renderedConfigText = await readFile(join(outPath, OPENCODE_LSP_CONFIG_PATH), 'utf8');
  const parsedConfig = parseOpenCodeConfig(renderedConfigText);
  const renderedFiles = await collectFiles(outPath);

  assert.equal(report.rendered.some((entry) => entry.path === OPENCODE_LSP_CONFIG_PATH), true);
  assert.equal(renderedConfigText, formatMinimalOpenCodeLspConfig());
  assert.deepEqual(parsedConfig.errors, []);
  assert.deepEqual(validateMinimalOpenCodeLspConfig(parsedConfig.value), []);
  assert.equal(renderedFiles.includes('opencode.jsonc'), false);
  assert.equal(renderedFiles.includes('.opencode/opencode.json'), false);
});

test('renders approved OpenCode agent model assignments without changing temperatures', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-model-assignment-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-model-assignment-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-model-assignment-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'model-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });

  const assignmentPath = join(planDir, 'assignment.json');
  await writeFile(assignmentPath, `${JSON.stringify({
    provider: 'opencode',
    profile: 'balanced',
    source: 'manual_user',
    approved: true,
    agents: {
      explorer: 'openai/gpt-5-mini',
      implementer: 'openai/gpt-5',
      leader: 'anthropic/claude-sonnet-4-5-20250929',
      'repository-steward': 'openai/gpt-5-mini',
      reviewer: 'openai/gpt-5-mini',
      'spec-builder': 'openai/gpt-5',
    },
  }, null, 2)}\n`);

  const planPath = join(planDir, 'plan.json');
  await writePlanFromInstall(repoPath, planPath, ['--agent-model-assignment', assignmentPath]);
  const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);
  const report = JSON.parse(result.stdout);

  assert.equal(report.summary.rendered > 0, true);
  assertValidOpenCodeAgent(await readFile(join(outPath, '.opencode/agents/leader.md'), 'utf8'), 'primary', 'anthropic/claude-sonnet-4-5-20250929');
  assertValidOpenCodeAgent(await readFile(join(outPath, '.opencode/agents/implementer.md'), 'utf8'), 'subagent', 'openai/gpt-5');
  assertValidOpenCodeAgent(await readFile(join(outPath, '.opencode/agents/explorer.md'), 'utf8'), 'subagent', 'openai/gpt-5-mini');
  assertValidOpenCodeAgent(await readFile(join(outPath, '.opencode/agents/reviewer.md'), 'utf8'), 'subagent', 'openai/gpt-5-mini');
  assert.match(await readFile(join(outPath, '.opencode/agents/leader.md'), 'utf8'), /^model: anthropic\/claude-sonnet-4-5-20250929$/m);
  assert.match(await readFile(join(outPath, '.opencode/agents/reviewer.md'), 'utf8'), /^model: openai\/gpt-5-mini$/m);
  assert.match(await readFile(join(outPath, '.opencode/agents/leader.md'), 'utf8'), /^temperature: 0\.3$/m);
  assert.match(await readFile(join(outPath, '.opencode/agents/implementer.md'), 'utf8'), /^temperature: 0\.2$/m);
  assert.match(await readFile(join(outPath, '.opencode/agents/explorer.md'), 'utf8'), /^temperature: 0\.0$/m);
});

test('fails clearly when a required placeholder cannot resolve', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-missing-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-missing-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-missing-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const repoBefore = await snapshotTree(repoPath);
  const planPath = join(planDir, 'plan.json');
  await writeFile(planPath, `${JSON.stringify({
    plan_status: 'ready',
    architecture_context_status: 'legacy_absent',
    mode: 'install',
    provider: 'opencode',
    configuration: {
      project_name: {},
      repo_type: 'generic',
      ai_provider: 'opencode',
      package_manager: 'none',
      commands: {
        lint: { state: 'not_configured' }, build: { state: 'not_configured' }, test: { state: 'not_configured' },
        type_check: { state: 'not_configured' }, start: { state: 'not_configured' },
      },
    },
    project_name: {},
    repo_type: 'generic',
    package_manager: 'none',
    actions: [{ type: 'create', path: 'AGENTS.md', template: 'templates/base/AGENTS.md.tmpl' }],
  }, null, 2)}\n`);

  const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json'], true);

  assert.equal(result.code, 1);
  assert.deepEqual(await snapshotTree(repoPath), repoBefore);
  assert.match(result.stderr, /Missing required placeholder values.*project_name/);
  assert.deepEqual(await snapshotTree(outPath), []);
});

test('rejects blocked draft plans before writing standalone render output', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-blocked-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-blocked-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-blocked-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));
  await writeRepoFiles(repoPath, { 'README.md': '# Repo\n' });
  const planPath = join(planDir, 'plan.json');
  await writeFile(planPath, `${JSON.stringify({ actions: [], mode: 'install', pending_decisions: ['model_policy'], plan_status: 'blocked' }, null, 2)}\n`);
  const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json'], true);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Blocked plans cannot be rendered/);
  assert.deepEqual(await snapshotTree(outPath), []);
});

test('refuses to overwrite existing files in --out', async (t) => {
  const repoPath = await mkdtemp(join(tmpdir(), 'render-overwrite-repo-'));
  const planDir = await mkdtemp(join(tmpdir(), 'render-overwrite-plan-'));
  const outPath = await mkdtemp(join(tmpdir(), 'render-overwrite-out-'));
  t.after(() => Promise.all([rm(repoPath, { force: true, recursive: true }), rm(planDir, { force: true, recursive: true }), rm(outPath, { force: true, recursive: true })]));

  await writeRepoFiles(repoPath, {
    'package.json': JSON.stringify({ name: 'overwrite-app', dependencies: { express: '^1.0.0' } }, null, 2),
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  });

  const planPath = join(planDir, 'plan.json');
  await writePlanFromInstall(repoPath, planPath);
  await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json']);
  const outBefore = await snapshotTree(outPath);
  const result = await runCli(renderCliPath, ['--repo', repoPath, '--plan', planPath, '--out', outPath, '--json'], true);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /Refusing to overwrite existing output path/);
  assert.deepEqual(await snapshotTree(outPath), outBefore);
});
