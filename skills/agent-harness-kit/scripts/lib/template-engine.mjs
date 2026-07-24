import { basename } from 'node:path';

import { buildAgentModelLineMap } from './agent-model-assignment.mjs';
import { COMMAND_NAMES, SUPPORTED_REPO_TYPES } from './installation-configuration.mjs';

export const PLACEHOLDER_PATTERN = /\{\{([a-z_]+)\}\}/g;
export const REQUIRED_PLACEHOLDER_PATTERN = /^- `\{\{([a-z_]+)\}\}`$/;
function stringifyValue(value) {
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined);
}

function normalizeInstalledSkills(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('plan installed_skills must be an array when provided.');
  const normalized = value.map((skill, index) => {
    if (typeof skill !== 'string' || skill.trim() === '') {
      throw new Error(`plan installed_skills[${index}] must be a non-empty string.`);
    }
    return skill.trim();
  });
  return [...new Set(normalized)].sort((left, right) => left.localeCompare(right));
}

function formatInstalledSkillsBlock(skills) {
  if (skills.length === 0) {
    return '- none recorded in `.agent-harness/manifest.json`';
  }
  return skills.map((skill) => `- \`${skill}\``).join('\n');
}

const COMMAND_LABELS = {
  build: 'Build',
  lint: 'Lint',
  start: 'Start',
  test: 'Test',
  type_check: 'Type check',
};

const VARIANT_GUIDANCE = {
  backend: {
    conventions: 'For backend changes, follow observed server-side module, data-access, transport, and background-work patterns. Preserve unknowns and ask before introducing a framework, persistence layer, scheduler, or directory layout.',
    verification: 'For backend changes, select configured checks that cover compilation or type safety, server behavior, persistence boundaries, and process startup when those surfaces are actually changed.',
  },
  frontend: {
    conventions: 'For frontend changes, follow observed component, route, state, styling, and accessibility patterns. Preserve unknowns and ask before introducing a framework, state library, design system, or directory layout.',
    verification: 'For frontend changes, select configured checks that cover type safety, component behavior, accessibility, browser behavior, and production builds when those surfaces are actually changed.',
  },
  fullstack: {
    conventions: 'For fullstack changes, follow the observed conventions on each side independently. Keep server, client, and shared-contract rules distinct, and ask before introducing cross-boundary coupling or a new layout.',
    verification: 'For fullstack changes, select configured checks for each affected side and verify the boundary between them. Evidence for one side does not substitute for checks on the other.',
  },
  generic: {
    conventions: 'Follow only conventions evidenced by existing files and approved tooling. Preserve uncertainty and ask before introducing naming, folder, layering, framework, persistence, transport, scheduling, or UI patterns.',
    verification: 'Choose the narrowest configured checks that can disprove the change. Do not assume a runtime, framework, application layer, or test shape that repository evidence has not established.',
  },
};

function normalizeCommands(plan) {
  if (!plan.configuration || plan.plan_status !== 'ready') {
    throw new Error('Rendering requires a ready plan with approved configuration.');
  }
  const commands = plan.configuration.commands;
  if (!commands || typeof commands !== 'object' || Array.isArray(commands)) {
    throw new Error('Ready plan configuration.commands must be an object.');
  }
  const actual = Object.keys(commands).sort();
  const expected = [...COMMAND_NAMES].sort();
  if (actual.length !== expected.length || actual.some((name, index) => name !== expected[index])) {
    throw new Error(`Ready plan configuration.commands must contain exactly: ${COMMAND_NAMES.join(', ')}.`);
  }
  return Object.fromEntries(COMMAND_NAMES.map((name) => {
    const value = commands[name];
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`configuration.commands.${name} must be an object.`);
    if (value.state === 'configured') {
      if (typeof value.command !== 'string' || value.command.trim() === '') throw new Error(`configuration.commands.${name}.command must be a non-empty string when configured.`);
      return [name, { command: value.command.trim(), state: 'configured' }];
    }
    if (value.state === 'not_configured') {
      if (Object.hasOwn(value, 'command')) throw new Error(`configuration.commands.${name}.command must be absent when not_configured.`);
      return [name, { state: 'not_configured' }];
    }
    throw new Error(`configuration.commands.${name}.state must be configured or not_configured.`);
  }));
}

function formatCommandCatalog(commands) {
  return COMMAND_NAMES.map((name) => {
    const value = commands[name];
    const heading = `### ${COMMAND_LABELS[name]}`;
    return value.state === 'configured'
      ? `${heading}\n\n\`\`\`bash\n${value.command}\n\`\`\``
      : `${heading}\n\nNo configurado — confirmado por el usuario.`;
  }).join('\n\n');
}

function formatConfiguredCommandList(commands) {
  const configured = COMMAND_NAMES.filter((name) => commands[name].state === 'configured');
  if (configured.length === 0) return '- No executable project commands are configured. Do not invent or run a placeholder command.';
  return configured.map((name) => `- ${COMMAND_LABELS[name]}: \`${commands[name].command}\``).join('\n');
}

function formatArchitectureContext(context) {
  if (!context) return [
    '## Approved Architecture Summary', '', 'Legacy installation: no approved architecture context is recorded.',
    '', '## Observed Structure', '', 'None recorded.', '', '## Approved Decisions', '', 'None recorded.',
    '', '## Constraints', '', 'None recorded.', '', '## Unknowns And Follow-Up Questions', '', 'Pending user clarification.',
  ].join('\n');
  const section = (heading, values, empty) => [
    `## ${heading}`, '', ...(values.length ? values.map((value) => `- ${value}`) : [empty]),
  ];
  return [
    '## Approved Architecture Summary', '', context.summary, '',
    ...section('Observed Structure', context.observed_structure, 'None recorded.'), '',
    ...section('Approved Decisions', context.approved_decisions, 'None recorded; no intended structure is presented as implemented.'), '',
    ...section('Constraints', context.constraints, 'None recorded.'), '',
    ...section('Unknowns And Follow-Up Questions', context.unknowns, 'None recorded.'),
  ].join('\n');
}

export function extractPlaceholders(templateText) {
  return [...new Set([...templateText.matchAll(PLACEHOLDER_PATTERN)].map((match) => match[1]))].sort((left, right) => left.localeCompare(right));
}

export function parseRequiredPlaceholders(contractText) {
  return contractText
    .split(/\r?\n/)
    .map((line) => line.trim().match(REQUIRED_PLACEHOLDER_PATTERN)?.[1] ?? null)
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
}

export function buildRenderContext({ inspection, plan, repoPath }) {
  const installedSkills = normalizeInstalledSkills(plan.installed_skills);
  const commands = normalizeCommands(plan);
  const repoType = firstDefined(plan.configuration?.repo_type, plan.repo_type);
  if (!SUPPORTED_REPO_TYPES.includes(repoType)) throw new Error(`Unsupported ready-plan repository type: ${repoType}`);
  const variant = VARIANT_GUIDANCE[repoType];
  return {
     ai_provider: firstDefined(plan.configuration?.ai_provider, plan.ai_provider, plan.provider),
     architecture_context_block: formatArchitectureContext(plan.configuration.architecture_context),
     command_catalog: formatCommandCatalog(commands),
     configured_command_list: formatConfiguredCommandList(commands),
     conventions_variant_guidance: variant.conventions,
     installed_skills_block: formatInstalledSkillsBlock(installedSkills),
     package_manager: firstDefined(plan.configuration?.package_manager, plan.package_manager),
     project_name: firstDefined(plan.configuration?.project_name, plan.project_name, basename(repoPath)),
     repo_type: repoType,
     verification_variant_guidance: variant.verification,
     ...buildAgentModelLineMap(plan.agent_model_assignment ?? null),
   };
}

export function renderTemplate({ context, requiredPlaceholders, templatePath, templateText }) {
  const missingRequired = requiredPlaceholders.filter((name) => stringifyValue(context[name]) === null);
  if (missingRequired.length > 0) {
    throw new Error(`Missing required placeholder values for ${templatePath}: ${missingRequired.join(', ')}`);
  }

  const placeholders = extractPlaceholders(templateText);
  const missingValues = placeholders.filter((name) => stringifyValue(context[name]) === null);
  if (missingValues.length > 0) {
    throw new Error(`Missing placeholder values for ${templatePath}: ${missingValues.join(', ')}`);
  }

  const renderedText = templateText.replace(PLACEHOLDER_PATTERN, (_match, name) => stringifyValue(context[name]));
  const unresolved = extractPlaceholders(renderedText);
  if (unresolved.length > 0) {
    throw new Error(`Unresolved placeholders remain in ${templatePath}: ${unresolved.join(', ')}`);
  }
  return renderedText;
}
