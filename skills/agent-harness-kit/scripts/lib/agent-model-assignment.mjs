export const BASE_OPENCODE_AGENT_ROLES = [
  'leader',
  'spec-builder',
  'implementer',
  'reviewer',
  'explorer',
  'repository-steward',
];

export const SUPPORTED_MODEL_ASSIGNMENT_PROFILES = [
  'economy',
  'balanced',
  'smart',
  'max_performance',
];

const MODEL_ID_PATTERN = /^[^\s/]+\/[^\s]+$/u;

function normalizeString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string.`);
  return value.trim();
}

export function isValidModelId(value) {
  return typeof value === 'string' && MODEL_ID_PATTERN.test(value.trim());
}

export function normalizeAvailableModels(value, label = 'available_models') {
  if (value === undefined) return null;
  if (!Array.isArray(value)) throw new Error(`${label} must be an array when provided.`);
  const models = value.map((model, index) => {
    const normalized = normalizeString(model, `${label}[${index}]`);
    if (!isValidModelId(normalized)) throw new Error(`${label}[${index}] must use provider/model-id format with no whitespace.`);
    return normalized;
  });
  return [...new Set(models)].sort((left, right) => left.localeCompare(right));
}

function normalizeAgentAssignments(value, { agentRoles, allowUnlistedModels, availableModels }) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('agent_model_assignment.agents must be a JSON object.');

  const assignments = {};
  for (const [agent, model] of Object.entries(value)) {
    if (!agentRoles.includes(agent)) throw new Error(`agent_model_assignment.agents contains an unsupported agent: ${agent}`);
    const normalizedModel = normalizeString(model, `agent_model_assignment.agents.${agent}`);
    if (!isValidModelId(normalizedModel)) {
      throw new Error(`agent_model_assignment.agents.${agent} must use provider/model-id format with no whitespace.`);
    }
    if (availableModels && !allowUnlistedModels && !availableModels.includes(normalizedModel)) {
      throw new Error(`agent_model_assignment.agents.${agent} must be selected from the available model list.`);
    }
    assignments[agent] = normalizedModel;
  }

  return Object.fromEntries(Object.entries(assignments).sort(([left], [right]) => left.localeCompare(right)));
}

export function normalizeAgentModelAssignment(value, { agentRoles = BASE_OPENCODE_AGENT_ROLES, provider }) {
  if (value === undefined) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('agent_model_assignment must be a JSON object.');

  const assignmentProvider = normalizeString(value.provider, 'agent_model_assignment.provider');
  if (assignmentProvider !== provider) throw new Error(`agent_model_assignment.provider must match the plan provider (${provider}).`);
  if (value.approved !== true) throw new Error('agent_model_assignment.approved must be true.');

  const profile = normalizeString(value.profile, 'agent_model_assignment.profile');
  if (!SUPPORTED_MODEL_ASSIGNMENT_PROFILES.includes(profile)) {
    throw new Error(`agent_model_assignment.profile must be one of: ${SUPPORTED_MODEL_ASSIGNMENT_PROFILES.join(', ')}`);
  }

  const source = normalizeString(value.source, 'agent_model_assignment.source');
  if (source !== 'opencode_models' && source !== 'manual_user') {
    throw new Error('agent_model_assignment.source must be opencode_models or manual_user.');
  }

  const availableModels = normalizeAvailableModels(value.available_models);
  const allowUnlistedModels = value.allow_unlisted_models === true;
  const agents = normalizeAgentAssignments(value.agents ?? {}, { agentRoles, allowUnlistedModels, availableModels });

  return { agents, approved: true, profile, provider: assignmentProvider, source };
}

export function serializeAgentModelAssignment(value) {
  if (!value) return undefined;
  return {
    agents: { ...value.agents },
    profile: value.profile,
    provider: value.provider,
    source: value.source,
  };
}

export function buildAgentModelLineMap(assignment) {
  const lines = {};
  for (const role of BASE_OPENCODE_AGENT_ROLES) {
    const placeholder = `${role.replace(/-/g, '_')}_model_line`;
    lines[placeholder] = assignment?.agents?.[role] ? `model: ${assignment.agents[role]}\n` : '';
  }
  return lines;
}

export function summarizeAgentModelAssignment(assignment) {
  if (!assignment || Object.keys(assignment.agents).length === 0) {
    return {
      agents: [],
      status: 'provider_default',
      summary: 'Generated OpenCode agents rely on the provider default model.',
    };
  }

  const agents = Object.entries(assignment.agents)
    .map(([agent, model]) => ({ agent, model }))
    .sort((left, right) => left.agent.localeCompare(right.agent));

  return {
    agents,
    profile: assignment.profile,
    source: assignment.source,
    status: 'approved',
    summary: `Approved OpenCode model assignment (${assignment.source}, profile ${assignment.profile}).`,
  };
}

export function getBaseOpenCodeRoleForPath(path) {
  const match = path.match(/^\.opencode\/agents\/([a-z-]+)\.md$/u);
  if (!match) return null;
  return BASE_OPENCODE_AGENT_ROLES.includes(match[1]) ? match[1] : null;
}
