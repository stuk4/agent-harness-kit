import { isValidModelId, SUPPORTED_MODEL_ASSIGNMENT_PROFILES } from './agent-model-assignment.mjs';

export const INSTALLATION_CONFIGURATION_SCHEMA_VERSION = 1;
export const SUPPORTED_AI_PROVIDER = 'opencode';
export const SUPPORTED_REPO_TYPES = ['backend', 'frontend', 'fullstack', 'generic'];
export const SUPPORTED_PACKAGE_MANAGERS = ['pnpm', 'npm', 'yarn', 'bun', 'none'];
export const COMMAND_NAMES = ['lint', 'build', 'test', 'type_check', 'start'];
export const COMMAND_STATES = ['configured', 'not_configured'];
export const MODEL_POLICY_MODES = ['per_agent', 'provider_default'];
export const ARCHITECTURE_CONTEXT_LISTS = ['observed_structure', 'approved_decisions', 'constraints', 'unknowns'];

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sortedUnique(values) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function rejectExtraKeys(value, allowedKeys, label) {
  if (!isPlainObject(value)) return;
  const extras = Object.keys(value).filter((key) => !allowedKeys.includes(key)).sort((left, right) => left.localeCompare(right));
  if (extras.length > 0) throw new Error(`${label} contains unsupported keys: ${extras.join(', ')}`);
}

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string.`);
  return value.trim();
}

function normalizeCommand(command, name, pendingDecisions) {
  const path = `commands.${name}`;
  if (command === undefined) {
    pendingDecisions.push(path);
    return null;
  }
  if (!isPlainObject(command)) throw new Error(`${path} must be a JSON object.`);
  rejectExtraKeys(command, ['state', 'command'], path);
  if (command.state === undefined) {
    pendingDecisions.push(`${path}.state`);
    return null;
  }
  if (!COMMAND_STATES.includes(command.state)) {
    throw new Error(`${path}.state must be one of: ${COMMAND_STATES.join(', ')}`);
  }
  if (command.state === 'configured') {
    return { command: requireNonEmptyString(command.command, `${path}.command`), state: 'configured' };
  }
  if (Object.hasOwn(command, 'command')) {
    throw new Error(`${path}.command must be absent when state is not_configured.`);
  }
  return { state: 'not_configured' };
}

function normalizeArchitectureContext(context, pendingDecisions) {
  if (context === undefined) return null;
  if (!isPlainObject(context)) throw new Error('architecture_context must be a JSON object.');
  rejectExtraKeys(context, ['approved', 'summary', ...ARCHITECTURE_CONTEXT_LISTS], 'architecture_context');
  if (context.approved !== true) pendingDecisions.push('architecture_context.approved');
  let summary = null;
  if (context.summary === undefined) pendingDecisions.push('architecture_context.summary');
  else summary = requireNonEmptyString(context.summary, 'architecture_context.summary');
  const lists = {};
  for (const name of ARCHITECTURE_CONTEXT_LISTS) {
    const value = context[name];
    if (value === undefined) {
      pendingDecisions.push(`architecture_context.${name}`);
      continue;
    }
    if (!Array.isArray(value)) throw new Error(`architecture_context.${name} must be an array.`);
    lists[name] = value.map((entry, index) => requireNonEmptyString(entry, `architecture_context.${name}[${index}]`));
  }
  if (ARCHITECTURE_CONTEXT_LISTS.every((name) => lists[name]?.length === 0)) {
    throw new Error('architecture_context must contain at least one observation, decision, constraint, or unknown.');
  }
  if (pendingDecisions.some((decision) => decision.startsWith('architecture_context.'))) return null;
  return { approved: true, summary, ...lists };
}

function normalizeProviderDefaultPolicy(policy, pendingDecisions) {
  rejectExtraKeys(policy, ['mode', 'approved', 'provider'], 'model_policy');
  if (policy.approved !== true) pendingDecisions.push('model_policy.approved');
  if (policy.provider === undefined) pendingDecisions.push('model_policy.provider');
  else if (policy.provider !== SUPPORTED_AI_PROVIDER) {
    throw new Error(`model_policy.provider must equal ${SUPPORTED_AI_PROVIDER}.`);
  }
  return {
    approved: policy.approved === true,
    mode: 'provider_default',
    ...(policy.provider === SUPPORTED_AI_PROVIDER ? { provider: SUPPORTED_AI_PROVIDER } : {}),
  };
}

function normalizePerAgentPolicy(policy, generatedAgents, pendingDecisions) {
  rejectExtraKeys(policy, ['mode', 'approved', 'provider', 'profile', 'source', 'agents', 'available_models', 'allow_unlisted_models'], 'model_policy');
  if (policy.approved !== true) pendingDecisions.push('model_policy.approved');
  if (policy.provider === undefined) pendingDecisions.push('model_policy.provider');
  else if (policy.provider !== SUPPORTED_AI_PROVIDER) throw new Error(`model_policy.provider must equal ${SUPPORTED_AI_PROVIDER}.`);
  if (policy.profile === undefined) pendingDecisions.push('model_policy.profile');
  else if (!SUPPORTED_MODEL_ASSIGNMENT_PROFILES.includes(policy.profile)) {
    throw new Error(`model_policy.profile must be one of: ${SUPPORTED_MODEL_ASSIGNMENT_PROFILES.join(', ')}`);
  }
  if (policy.source === undefined) pendingDecisions.push('model_policy.source');
  else if (policy.source !== 'opencode_models' && policy.source !== 'manual_user') {
    throw new Error('model_policy.source must be opencode_models or manual_user.');
  }
  if (policy.agents === undefined) {
    pendingDecisions.push('model_policy.agents');
    return { ...policy, agents: {} };
  }
  if (!isPlainObject(policy.agents)) throw new Error('model_policy.agents must be a JSON object.');

  const expectedAgents = sortedUnique(generatedAgents);
  const actualAgents = Object.keys(policy.agents).sort((left, right) => left.localeCompare(right));
  const missingAgents = expectedAgents.filter((agent) => !actualAgents.includes(agent));
  const extraAgents = actualAgents.filter((agent) => !expectedAgents.includes(agent));
  for (const agent of missingAgents) pendingDecisions.push(`model_policy.agents.${agent}`);
  if (extraAgents.length > 0) throw new Error(`model_policy.agents contains agents not selected by the plan: ${extraAgents.join(', ')}`);

  if (policy.available_models !== undefined && !Array.isArray(policy.available_models)) {
    throw new Error('model_policy.available_models must be an array when provided.');
  }
  if (policy.allow_unlisted_models !== undefined && typeof policy.allow_unlisted_models !== 'boolean') {
    throw new Error('model_policy.allow_unlisted_models must be a boolean when provided.');
  }
  const availableModels = policy.available_models === undefined
    ? null
    : sortedUnique(policy.available_models.map((model, index) => {
      const normalized = requireNonEmptyString(model, `model_policy.available_models[${index}]`);
      if (!isValidModelId(normalized)) throw new Error(`model_policy.available_models[${index}] must use provider/model-id format with no whitespace.`);
      return normalized;
    }));
  const allowUnlistedModels = policy.allow_unlisted_models === true;
  const agents = {};
  for (const agent of actualAgents) {
    const model = requireNonEmptyString(policy.agents[agent], `model_policy.agents.${agent}`);
    if (!isValidModelId(model)) throw new Error(`model_policy.agents.${agent} must use provider/model-id format with no whitespace.`);
    if (availableModels && !allowUnlistedModels && !availableModels.includes(model)) {
      throw new Error(`model_policy.agents.${agent} must be selected from the available model list.`);
    }
    agents[agent] = model;
  }

  return {
    agents,
    approved: policy.approved === true,
    ...(SUPPORTED_MODEL_ASSIGNMENT_PROFILES.includes(policy.profile) ? { profile: policy.profile } : {}),
    mode: 'per_agent',
    ...(policy.provider === SUPPORTED_AI_PROVIDER ? { provider: SUPPORTED_AI_PROVIDER } : {}),
    ...(policy.source === 'opencode_models' || policy.source === 'manual_user' ? { source: policy.source } : {}),
  };
}

function normalizeModelPolicy(policy, generatedAgents, pendingDecisions) {
  if (policy === undefined) {
    pendingDecisions.push('model_policy');
    return null;
  }
  if (!isPlainObject(policy)) throw new Error('model_policy must be a JSON object.');
  if (policy.mode === undefined) {
    pendingDecisions.push('model_policy.mode');
    return null;
  }
  if (!MODEL_POLICY_MODES.includes(policy.mode)) {
    throw new Error(`model_policy.mode must be one of: ${MODEL_POLICY_MODES.join(', ')}`);
  }
  return policy.mode === 'provider_default'
    ? normalizeProviderDefaultPolicy(policy, pendingDecisions)
    : normalizePerAgentPolicy(policy, generatedAgents, pendingDecisions);
}

export function normalizeInstallationConfiguration(value, { generatedAgents }) {
  if (!isPlainObject(value)) throw new Error('Installation configuration must be a JSON object.');
  rejectExtraKeys(value, ['schema_version', 'approved', 'project_name', 'repo_type', 'ai_provider', 'package_manager', 'commands', 'model_policy', 'architecture_context'], 'Installation configuration');

  const pendingDecisions = [];
  if (value.schema_version === undefined) pendingDecisions.push('schema_version');
  else if (value.schema_version !== INSTALLATION_CONFIGURATION_SCHEMA_VERSION) {
    throw new Error(`schema_version must equal ${INSTALLATION_CONFIGURATION_SCHEMA_VERSION}.`);
  }
  if (value.approved !== true) pendingDecisions.push('approved');

  let projectName = null;
  if (value.project_name === undefined) pendingDecisions.push('project_name');
  else projectName = requireNonEmptyString(value.project_name, 'project_name');

  if (value.repo_type === undefined) pendingDecisions.push('repo_type');
  else if (!SUPPORTED_REPO_TYPES.includes(value.repo_type)) throw new Error(`repo_type must be one of: ${SUPPORTED_REPO_TYPES.join(', ')}`);

  if (value.ai_provider === undefined) pendingDecisions.push('ai_provider');
  else if (value.ai_provider !== SUPPORTED_AI_PROVIDER) throw new Error(`ai_provider must equal ${SUPPORTED_AI_PROVIDER}.`);

  if (value.package_manager === undefined) pendingDecisions.push('package_manager');
  else if (!SUPPORTED_PACKAGE_MANAGERS.includes(value.package_manager)) {
    throw new Error(`package_manager must be one of: ${SUPPORTED_PACKAGE_MANAGERS.join(', ')}`);
  }

  const commands = {};
  if (value.commands === undefined) {
    pendingDecisions.push('commands');
  } else {
    if (!isPlainObject(value.commands)) throw new Error('commands must be a JSON object.');
    rejectExtraKeys(value.commands, COMMAND_NAMES, 'commands');
    for (const name of COMMAND_NAMES) {
      const normalized = normalizeCommand(value.commands[name], name, pendingDecisions);
      if (normalized) commands[name] = normalized;
    }
  }

  const modelPolicy = normalizeModelPolicy(value.model_policy, generatedAgents, pendingDecisions);
  const architectureContext = normalizeArchitectureContext(value.architecture_context, pendingDecisions);
  const normalizedPending = sortedUnique(pendingDecisions);
  const configuration = normalizedPending.length === 0
    ? {
      schema_version: INSTALLATION_CONFIGURATION_SCHEMA_VERSION,
      approved: true,
      project_name: projectName,
      repo_type: value.repo_type,
      ai_provider: SUPPORTED_AI_PROVIDER,
      package_manager: value.package_manager,
      commands,
      model_policy: modelPolicy,
      ...(architectureContext ? { architecture_context: architectureContext } : {}),
    }
    : null;

  return { configuration, pending_decisions: normalizedPending, ready: normalizedPending.length === 0 };
}

export function modelPolicyToAgentAssignment(modelPolicy) {
  if (!modelPolicy || modelPolicy.mode !== 'per_agent') return null;
  return {
    agents: { ...modelPolicy.agents },
    approved: true,
    profile: modelPolicy.profile,
    provider: modelPolicy.provider,
    source: modelPolicy.source,
  };
}
