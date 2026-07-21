import { basename } from 'node:path';

import { buildAgentModelLineMap } from './agent-model-assignment.mjs';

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
  return {
     ai_provider: firstDefined(plan.ai_provider, plan.provider, inspection.ai_provider, 'Unknown'),
     build_command: firstDefined(plan.build_command, inspection.build_command, null),
     installed_skills_block: formatInstalledSkillsBlock(installedSkills),
     lint_command: firstDefined(plan.lint_command, inspection.lint_command, null),
     package_manager: firstDefined(plan.package_manager, inspection.package_manager, 'none'),
     project_name: firstDefined(plan.project_name, inspection.project_name, basename(repoPath)),
     repo_type: firstDefined(plan.repo_type, inspection.repo_type, 'generic'),
     test_command: firstDefined(plan.test_command, inspection.test_command, null),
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
