import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const inventory = ['leader', 'spec-builder', 'implementer', 'reviewer', 'explorer', 'repository-steward'];

test('model-policy guidance presents existing choices, inventory, and fallback', async () => {
  const [skill, readme] = await Promise.all([
    readFile(join(root, 'SKILL.md'), 'utf8'),
    readFile(join(root, 'README.md'), 'utf8'),
  ]);
  assert.match(skill, /Before asking the user to approve[\s\S]*two existing schema-version-1 choices/iu);
  assert.match(skill, /`provider_default`[\s\S]*omits the `model:` frontmatter line entirely/iu);
  assert.match(skill, /blank, `null`, commented, or placeholder model field/iu);
  assert.match(skill, /`per_agent`[\s\S]*user approves one exact model ID for every currently[\s\S]*generated OpenCode agent/iu);
  for (const role of inventory) assert.match(skill, new RegExp(`"${role}":"provider/model-id"`, 'u'));
  assert.match(skill, /complete inventory and the exact proposed map[\s\S]*before requesting approval/iu);
  assert.match(skill, /discovery is optional, provider-scoped, and read-only/iu);
  assert.match(skill, /manual IDs[\s\S]*explicit `provider_default`[\s\S]*do not[\s\S]*mutate the target, block installation/iu);
  assert.match(skill, /not a model recommendation or new[\s\S]*selection system/iu);
  assert.match(skill, /Do not rank models, infer relative capability/iu);
  assert.match(readme, /complete inventory and exact map before approval/iu);
  assert.match(readme, /Discovery is optional and read-only/iu);
});

test('model-policy schema retains only existing version-one contracts', async () => {
  const source = await readFile(join(root, 'schemas/installation-configuration.schema.json'), 'utf8');
  const schema = JSON.parse(source);
  assert.equal(schema.properties.schema_version.const, 1);
  assert.deepEqual(schema.properties.model_policy.oneOf.map((entry) => entry.$ref), [
    '#/$defs/providerDefaultPolicy', '#/$defs/perAgentPolicy',
  ]);
  assert.deepEqual(schema.$defs.perAgentPolicy.properties.profile.enum, ['economy', 'balanced', 'smart', 'max_performance']);
  assert.deepEqual(schema.$defs.perAgentPolicy.properties.source.enum, ['opencode_models', 'manual_user']);
  for (const field of ['selection_strategy', 'manual_per_agent', 'capability_level', 'role_class', 'rationale', 'recommendation_evidence']) {
    assert.equal(source.includes(field), false, `${field} must not enter the schema`);
  }
});
