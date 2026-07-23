import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const PHASE_ACTORS = Object.freeze({
  closeout: 'leader',
  implement: 'implementer',
  review: 'reviewer',
  specify: 'spec-builder',
  start: 'leader',
  steward: 'repository-steward',
});

const STEWARD_ALLOWLIST = new Set([
  'CHECKPOINTS.md',
  'docs/architecture.md',
  'docs/conventions.md',
  'docs/verification.md',
]);

function requireActor(actor, phase) {
  const expected = PHASE_ACTORS[phase];
  if (actor !== expected) throw new Error(`${actor} cannot perform ${phase}; required actor is ${expected}`);
}

async function readFeatureList(repoPath) {
  return JSON.parse(await readFile(join(repoPath, 'feature_list.json'), 'utf8'));
}

async function writeFeatureList(repoPath, featureList) {
  await writeFile(join(repoPath, 'feature_list.json'), `${JSON.stringify(featureList, null, 2)}\n`);
}

async function writeRelative(repoPath, path, contents) {
  await mkdir(dirname(join(repoPath, path)), { recursive: true });
  await writeFile(join(repoPath, path), contents);
}

export function assertExternalActorStops({ agentsAvailable, requestedPhase }) {
  if (!agentsAvailable) throw new Error(`reload required before ${requestedPhase}; generic fallback is forbidden`);
  throw new Error(`external maintenance actor must hand off ${requestedPhase} to ${PHASE_ACTORS[requestedPhase]}`);
}

export async function simulateSpecification(repoPath, { actor = 'spec-builder' } = {}) {
  requireActor(actor, 'specify');
  const featureList = await readFeatureList(repoPath);
  const id = featureList._meta.next_id;
  const feature = {
    id,
    name: 'fixture_lifecycle',
    title: 'Exercise the fixture lifecycle',
    description: 'Create one deterministic fixture product artifact.',
    acceptance: ['The fixture artifact and lifecycle evidence exist.'],
    status: 'pending',
    spec: `docs/specs/${id}_fixture_lifecycle.md`,
  };
  featureList.features.push(feature);
  featureList._meta.next_id += 1;
  await writeFeatureList(repoPath, featureList);
  await writeRelative(repoPath, feature.spec, '# Fixture Lifecycle Spec\n\nCreate one deterministic fixture artifact.\n');
  return feature;
}

export async function simulateStart(repoPath, feature, { actor = 'leader' } = {}) {
  requireActor(actor, 'start');
  const featureList = await readFeatureList(repoPath);
  const current = featureList.features.find((entry) => entry.id === feature.id);
  if (!current || current.status !== 'pending') throw new Error('leader can start only the selected pending feature');
  current.status = 'in_progress';
  await writeFeatureList(repoPath, featureList);
  await writeRelative(repoPath, 'progress/current.md', `# Current Session\n\n## Status\nin_progress\n\n## Feature\n${feature.id} / ${feature.name}\n\n## Plan\n- Execute the deterministic fixture lifecycle.\n`);
}

export async function simulateImplementation(repoPath, feature, { actor = 'implementer' } = {}) {
  requireActor(actor, 'implement');
  await writeRelative(repoPath, 'fixture-product/lifecycle.txt', 'implemented by named fixture implementer\n');
  await writeRelative(repoPath, `progress/impl_${feature.id}_${feature.name}.md`, `# Implementation: Feature ${feature.id}\n\nStatus: complete\n\nVerification: deterministic fixture assertion passed.\n`);
}

export async function simulateSteward(repoPath, feature, { actor = 'repository-steward', targetPath = null } = {}) {
  requireActor(actor, 'steward');
  if (targetPath && !STEWARD_ALLOWLIST.has(targetPath)) throw new Error(`repository-steward path is outside allowlist: ${targetPath}`);
  await writeRelative(repoPath, `progress/steward_${feature.id}_${feature.name}.md`, `# Steward Gate: Feature ${feature.id}\n\nStatus: no durable documentation change required.\n`);
}

export async function simulateReview(repoPath, feature, { actor = 'reviewer', editProduct = false } = {}) {
  requireActor(actor, 'review');
  if (editProduct) throw new Error('reviewer cannot edit product files');
  await writeRelative(repoPath, `progress/review_${feature.id}_${feature.name}.md`, `# Review: Feature ${feature.id}\n\nVerdict: APPROVED\n\nProduct files edited by reviewer: no.\n`);
}

export async function simulateCloseout(repoPath, feature, {
  actor = 'leader',
  reviewApproved = false,
  userApproval = null,
} = {}) {
  requireActor(actor, 'closeout');
  if (!reviewApproved) throw new Error('leader closeout requires APPROVED review evidence');
  if (userApproval?.approved !== true || userApproval?.source !== 'fixture-user') {
    throw new Error('leader closeout requires explicit fixture user approval evidence');
  }
  const review = await readFile(join(repoPath, `progress/review_${feature.id}_${feature.name}.md`), 'utf8');
  if (!/Verdict:\s*APPROVED/u.test(review)) throw new Error('review report is not APPROVED');

  const featureList = await readFeatureList(repoPath);
  const current = featureList.features.find((entry) => entry.id === feature.id);
  if (!current || current.status !== 'in_progress') throw new Error('leader can close only the active feature');
  current.status = 'done';
  await writeFeatureList(repoPath, featureList);

  const historyPath = join(repoPath, 'progress/history.md');
  const history = await readFile(historyPath, 'utf8');
  await writeFile(historyPath, `${history}\n## Fixture closeout — Feature ${feature.id}: ${feature.name}\n\n- Reviewer: APPROVED\n- User approval: explicit fixture-user evidence\n- Closeout: done\n`);
  await writeRelative(repoPath, 'progress/current.md', '# Current Session\n\n## Status\nidle\n\n## Feature\n—\n');

  for (const phase of ['impl', 'steward', 'review']) {
    const name = `${phase}_${feature.id}_${feature.name}.md`;
    await rename(join(repoPath, 'progress', name), join(repoPath, 'progress/archive', name));
  }
}
