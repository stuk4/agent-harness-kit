export const MANIFEST_VERSION = 2;
export const MANAGED_STATIC = 'managed_static';
export const SEEDED_MUTABLE = 'seeded_mutable';
export const OWNERSHIP_CLASSES = [MANAGED_STATIC, SEEDED_MUTABLE];

export const MANAGED_STATIC_PATHS = Object.freeze([
  'AGENTS.md',
  '.agents/scripts/refresh-skill-registry.mjs',
  'progress/archive/.gitkeep',
  '.agent-harness/install-report.md',
]);

export const SEEDED_MUTABLE_PATHS = Object.freeze([
  'feature_list.json',
  'CHECKPOINTS.md',
  'docs/architecture.md',
  'docs/conventions.md',
  'docs/verification.md',
  'progress/current.md',
  'progress/history.md',
  '.agents/skill-registry.md',
]);

const SEEDED_MUTABLE_SET = new Set(SEEDED_MUTABLE_PATHS);

export function isSeededMutablePath(path) {
  return SEEDED_MUTABLE_SET.has(path);
}

export function expectedOwnership(path) {
  return isSeededMutablePath(path) ? SEEDED_MUTABLE : MANAGED_STATIC;
}

export function migrateManifestFileEntries(files, manifestVersion) {
  const migrated = {};
  for (const [path, entry] of Object.entries(files)) {
    migrated[path] = {
      ...entry,
      ownership: manifestVersion === 1 ? expectedOwnership(path) : entry.ownership,
    };
  }
  return migrated;
}
