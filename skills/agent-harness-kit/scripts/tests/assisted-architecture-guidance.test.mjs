import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
const skillPath = join(packageRoot, 'SKILL.md');
const readmePath = join(packageRoot, 'README.md');

async function collectFiles(root, relative = '') {
  const files = [];
  for (const entry of await readdir(join(root, relative), { withFileTypes: true })) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await collectFiles(root, child));
    if (entry.isFile()) files.push(child);
  }
  return files;
}

test('assisted guidance is optional and gathers the required context before alternatives', async () => {
  const skill = await readFile(skillPath, 'utf8');

  assert.match(skill, /only when the user asks for architecture help or[\s\S]*cannot directly provide the basic architecture context/iu);
  assert.match(skill, /Otherwise, use[\s\S]*basic questionnaire without introducing alternatives or a recommendation/iu);
  assert.match(skill, /Before proposing alternatives, ask about product intent, expected scale, team[\s\S]*ownership, deployment, integrations, and material constraints/iu);
  assert.match(skill, /Accept an[\s\S]*explicit `unknown` for any answer/iu);
});

test('two or three complete alternatives and one advisory recommendation are required', async () => {
  const skill = await readFile(skillPath, 'utf8');

  assert.match(skill, /exactly two or three named alternatives/iu);
  for (const detail of ['structure', 'advantages', 'disadvantages', 'risks', 'unresolved assumptions']) {
    assert.match(skill, new RegExp(`For each alternative,[\\s\\S]*${detail}`, 'iu'));
  }
  assert.match(skill, /Identify one alternative as the advisory recommendation/iu);
  assert.match(skill, /recommendation is neither a user selection nor approval/iu);
});

test('selection, revision, custom outcome, deferral, and final approval normalize to Feature 24', async () => {
  const skill = await readFile(skillPath, 'utf8');

  assert.match(skill, /select the recommendation, select another alternative, request a[\s\S]*revision, provide a custom outcome, or deliberately defer unresolved details/iu);
  assert.match(skill, /After any selection, revision, custom outcome, or deferral/iu);
  assert.match(skill, /only Feature 24's existing `architecture_context`/iu);
  for (const field of ['approved: true', 'summary', 'observed_structure', 'approved_decisions', 'constraints', 'unknowns']) {
    assert.ok(skill.includes(`\`${field}\``), `missing normalized field guidance: ${field}`);
  }
  assert.match(skill, /Display that complete[\s\S]*normalized summary and ask for explicit user approval/iu);
  assert.match(skill, /Do not set approval on[\s\S]*user's behalf, and do not plan until[\s\S]*explicitly[\s\S]*approved/iu);
});

test('assistance remains transient and introduces no persistent or mutation contract', async () => {
  const [skill, readme, schema, runtimeFiles] = await Promise.all([
    readFile(skillPath, 'utf8'),
    readFile(readmePath, 'utf8'),
    readFile(join(packageRoot, 'schemas/installation-configuration.schema.json'), 'utf8'),
    collectFiles(join(packageRoot, 'scripts')),
  ]);

  const transientItems = 'alternatives, recommendation, rejected choices, raw conversation, research\nmaterial, credentials, and internal reasoning';
  assert.ok(skill.includes(transientItems));
  assert.match(skill, /Do not place them[\s\S]*configuration, plans, rendered files, manifests, or reports/iu);
  assert.match(skill, /Deterministic scripts only validate and consume[\s\S]*do not design or recommend architecture/iu);
  assert.match(readme, /Only that existing schema-version-1[\s\S]*context may persist/iu);
  assert.match(readme, /Unknown details[\s\S]*remain in `unknowns`/iu);

  const prohibitedFields = [
    ['assisted', 'choice'].join('_'),
    ['assistance', 'attestation'].join('_'),
  ];
  assert.equal(JSON.parse(schema).properties.schema_version.const, 1);
  for (const field of prohibitedFields) {
    assert.equal(schema.includes(field), false, `${field} must not enter the configuration schema`);
  }

  const runtimeSources = await Promise.all(runtimeFiles
    .filter((path) => path.endsWith('.mjs') && !path.startsWith('tests/'))
    .map((path) => readFile(join(packageRoot, 'scripts', path), 'utf8')));
  for (const source of runtimeSources) {
    for (const field of prohibitedFields) assert.equal(source.includes(field), false);
    assert.equal(source.includes('Optional assisted architecture guidance'), false);
  }
});
