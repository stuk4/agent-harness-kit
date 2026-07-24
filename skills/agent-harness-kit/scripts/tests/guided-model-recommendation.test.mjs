import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const inventory = ['leader', 'spec-builder', 'implementer', 'reviewer', 'explorer', 'repository-steward'];
const profiles = ['economy', 'balanced', 'smart', 'max_performance'];

test('guided recommendation is request-only, priority-led, revisable, and evidence-bounded', async () => {
  const [skill, readme] = await Promise.all([
    readFile(join(root, 'SKILL.md'), 'utf8'),
    readFile(join(root, 'README.md'), 'utf8'),
  ]);

  assert.match(skill, /Activate this conversational flow only when the user explicitly asks for help[\s\S]*choosing OpenCode models/iu);
  assert.match(skill, /quality[\s\S]*latency[\s\S]*cost[\s\S]*`unknown` or `no preference`/iu);
  for (const profile of profiles) assert.match(skill, new RegExp(`\\b${profile}\\b`, 'u'));
  assert.match(skill, /profile values, not permanent[\s\S]*rankings or capability levels/iu);
  assert.match(skill, /discovery only as evidence that identifiers[\s\S]*currently available[\s\S]*not evidence that one model is better/iu);
  assert.match(skill, /verified facts[\s\S]*limitations[\s\S]*advisory judgement/iu);
  assert.match(skill, /Permit the user to revise priorities, profile, source,[\s\S]*assignment[\s\S]*complete revised proposal and map/iu);
  assert.match(readme, /starts[\s\S]*only when the user asks for help choosing OpenCode models/iu);
});

test('proposal covers the current inventory and requires existing per-agent approval', async () => {
  const skill = await readFile(join(root, 'SKILL.md'), 'utf8');

  for (const role of inventory) assert.match(skill, new RegExp(`\\b${role}\\b`, 'u'));
  assert.match(skill, /Every row must show the exact suggested[\s\S]*provider\/model-id[\s\S]*concise visible fit explanation/iu);
  assert.match(skill, /existing profile, source[\s\S]*exact[\s\S]*`per_agent` map/iu);
  assert.match(skill, /explicit approval[\s\S]*existing schema-version-1 policy/iu);
  assert.match(skill, /reliable recommendation is[\s\S]*unavailable[\s\S]*manual assignment[\s\S]*explicit `provider_default`/iu);
  assert.match(skill, /Neither fallback is implicit[\s\S]*neither may[\s\S]*mutate the target/iu);
});

test('guided material remains transient and durable version-one contracts stay unchanged', async () => {
  const [skill, configurationSource, manifestSource] = await Promise.all([
    readFile(join(root, 'SKILL.md'), 'utf8'),
    readFile(join(root, 'schemas/installation-configuration.schema.json'), 'utf8'),
    readFile(join(root, 'schemas/harness-manifest.schema.json'), 'utf8'),
  ]);
  const schema = JSON.parse(configurationSource);

  assert.equal(schema.properties.schema_version.const, 1);
  assert.deepEqual(schema.$defs.perAgentPolicy.properties.profile.enum, profiles);
  assert.deepEqual(schema.$defs.perAgentPolicy.properties.source.enum, ['opencode_models', 'manual_user']);
  assert.match(skill, /URLs and dates, comparisons, fit explanations,[\s\S]*research material[\s\S]*internal reasoning are[\s\S]*transient/iu);
  assert.match(skill, /Deterministic scripts perform no research, network lookup,[\s\S]*classification, recommendation, execution, or benchmarking/iu);

  const durableContracts = `${configurationSource}\n${manifestSource}`;
  for (const field of [
    'selection_strategy', 'capability_level', 'role_class', 'rationale',
    'research_evidence', 'model_ranking', 'recommendation', 'url', 'date',
    'comparison', 'rejected_proposal',
  ]) {
    assert.equal(durableContracts.toLowerCase().includes(field), false, `${field} must not enter durable schemas`);
  }
});
