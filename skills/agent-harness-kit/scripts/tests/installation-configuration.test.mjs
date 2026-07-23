import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeInstallationConfiguration } from '../lib/installation-configuration.mjs';

const agents = ['explorer', 'implementer', 'leader', 'repository-steward', 'reviewer', 'spec-builder'];

function validConfiguration(modelPolicy = { approved: true, mode: 'provider_default', provider: 'opencode' }) {
  return {
    schema_version: 1,
    approved: true,
    project_name: 'Example',
    repo_type: 'generic',
    ai_provider: 'opencode',
    package_manager: 'none',
    commands: {
      lint: { state: 'not_configured' },
      build: { state: 'not_configured' },
      test: { command: 'node --test', state: 'configured' },
      type_check: { state: 'not_configured' },
      start: { state: 'not_configured' },
    },
    model_policy: modelPolicy,
  };
}

test('normalizes an explicitly approved provider-default configuration', () => {
  const result = normalizeInstallationConfiguration(validConfiguration(), { generatedAgents: agents });
  assert.equal(result.ready, true);
  assert.deepEqual(result.pending_decisions, []);
  assert.deepEqual(result.configuration.model_policy, { approved: true, mode: 'provider_default', provider: 'opencode' });
  assert.deepEqual(Object.keys(result.configuration.commands), ['lint', 'build', 'test', 'type_check', 'start']);
});

test('reports every absent decision deterministically without manufacturing approval', () => {
  const result = normalizeInstallationConfiguration({}, { generatedAgents: agents });
  assert.equal(result.ready, false);
  assert.equal(result.configuration, null);
  assert.deepEqual(result.pending_decisions, [
    'ai_provider',
    'approved',
    'commands',
    'model_policy',
    'package_manager',
    'project_name',
    'repo_type',
    'schema_version',
  ]);
});

test('requires every command and enforces configured/not-configured shapes', () => {
  const missing = validConfiguration();
  delete missing.commands.type_check;
  assert.deepEqual(
    normalizeInstallationConfiguration(missing, { generatedAgents: agents }).pending_decisions,
    ['commands.type_check'],
  );

  assert.throws(
    () => normalizeInstallationConfiguration({ ...validConfiguration(), commands: { ...validConfiguration().commands, lint: { state: 'configured' } } }, { generatedAgents: agents }),
    /commands\.lint\.command must be a non-empty string/,
  );
  assert.throws(
    () => normalizeInstallationConfiguration({ ...validConfiguration(), commands: { ...validConfiguration().commands, lint: { state: 'not_configured', command: 'npm lint' } } }, { generatedAgents: agents }),
    /must be absent/,
  );
  assert.throws(
    () => normalizeInstallationConfiguration({ ...validConfiguration(), commands: { ...validConfiguration().commands, deploy: { state: 'not_configured' } } }, { generatedAgents: agents }),
    /commands contains unsupported keys: deploy/,
  );
});

test('per-agent policy must exactly cover the generated inventory', () => {
  const assignments = Object.fromEntries(agents.map((agent) => [agent, `provider/${agent}`]));
  const complete = normalizeInstallationConfiguration(validConfiguration({
    agents: assignments,
    approved: true,
    mode: 'per_agent',
    profile: 'balanced',
    provider: 'opencode',
    source: 'manual_user',
  }), { generatedAgents: agents });
  assert.equal(complete.ready, true);
  assert.deepEqual(Object.keys(complete.configuration.model_policy.agents), agents);

  const missing = { ...assignments };
  delete missing.reviewer;
  assert.deepEqual(
    normalizeInstallationConfiguration(validConfiguration({
      agents: missing,
      approved: true,
      mode: 'per_agent',
      profile: 'balanced',
      provider: 'opencode',
      source: 'manual_user',
    }), { generatedAgents: agents }).pending_decisions,
    ['model_policy.agents.reviewer'],
  );

  assert.throws(() => normalizeInstallationConfiguration(validConfiguration({
    agents: { ...assignments, unknown: 'provider/model' },
    approved: true,
    mode: 'per_agent',
    profile: 'balanced',
    provider: 'opencode',
    source: 'manual_user',
  }), { generatedAgents: agents }), /not selected by the plan: unknown/);
});

test('rejects unsupported scalar decisions and unapproved model defaults', () => {
  assert.throws(() => normalizeInstallationConfiguration({ ...validConfiguration(), ai_provider: 'other' }, { generatedAgents: agents }), /ai_provider must equal opencode/);
  assert.throws(() => normalizeInstallationConfiguration({ ...validConfiguration(), repo_type: 'mobile' }, { generatedAgents: agents }), /repo_type must be one of/);
  assert.throws(() => normalizeInstallationConfiguration({ ...validConfiguration(), package_manager: 'deno' }, { generatedAgents: agents }), /package_manager must be one of/);
  const result = normalizeInstallationConfiguration(validConfiguration({ mode: 'provider_default', provider: 'opencode' }), { generatedAgents: agents });
  assert.equal(result.ready, false);
  assert.deepEqual(result.pending_decisions, ['model_policy.approved']);
});
