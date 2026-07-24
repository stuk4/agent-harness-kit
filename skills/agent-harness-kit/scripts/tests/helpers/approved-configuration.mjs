import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { inspectRepository } from '../../inspect-repo.mjs';

const COMMAND_CANDIDATES = {
  build: 'build_command',
  lint: 'lint_command',
  start: 'start_command',
  test: 'test_command',
  type_check: 'type_check_command',
};

export async function buildApprovedConfiguration(repoPath, overrides = {}) {
  const inspection = await inspectRepository(repoPath);
  const commands = Object.fromEntries(Object.entries(COMMAND_CANDIDATES).map(([name, field]) => [
    name,
    inspection[field]
      ? { command: inspection[field], state: 'configured' }
      : { state: 'not_configured' },
  ]));
  return {
    schema_version: 1,
    approved: true,
    project_name: inspection.project_name,
    repo_type: inspection.repo_type,
    ai_provider: 'opencode',
    package_manager: inspection.package_manager,
    commands,
    model_policy: { approved: true, mode: 'provider_default', provider: 'opencode' },
    architecture_context: {
      approved: true,
      summary: 'The approved context remains evidence-bounded.',
      observed_structure: [],
      approved_decisions: [],
      constraints: [],
      unknowns: ['Application architecture is not yet documented.'],
    },
    ...overrides,
  };
}

export async function writeApprovedConfiguration(repoPath, overrides = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'approved-harness-config-'));
  const path = join(directory, 'config.json');
  await writeFile(path, `${JSON.stringify(await buildApprovedConfiguration(repoPath, overrides), null, 2)}\n`);
  return { directory, path };
}
