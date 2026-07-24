#!/usr/bin/env node

import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { inspectRepository } from './inspect-repo.mjs';
import { normalizeAgentModelAssignment } from './lib/agent-model-assignment.mjs';
import { CHECKSUM_PATTERN, sha256 } from './lib/checksum.mjs';
import {
  modelPolicyToAgentAssignment,
  normalizeInstallationConfiguration,
  SUPPORTED_AI_PROVIDER,
  SUPPORTED_REPO_TYPES,
} from './lib/installation-configuration.mjs';
import {
  OPENCODE_JSONC_CONFIG_PATH,
  OPENCODE_LSP_CONFIG_PATH,
  OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
} from './lib/opencode-config.mjs';
import {
  expectedOwnership,
  migrateManifestFileEntries,
  OWNERSHIP_CLASSES,
  SEEDED_MUTABLE,
} from './lib/manifest-ownership.mjs';

const USAGE = 'Usage: node scripts/plan-install.mjs --repo <path> [--config <approved-config.json>] [--provider opencode] [--variant auto] [--enable-opencode-lsp] [--agent-model-assignment <path>] [--model-discovery <path>] [--json] [--out <path>]';
const SUPPORTED_PROVIDER = SUPPORTED_AI_PROVIDER;
const SUPPORTED_VARIANT = 'auto';
const GENERATED_SOURCES = new Set(['generated:manifest', 'generated:install-report']);
const BASE_OUTPUTS = [
  { path: '.agents/scripts/refresh-skill-registry.mjs', source: 'templates/base/.agents/scripts/refresh-skill-registry.mjs.tmpl' },
  { path: '.agents/skill-registry.md', source: 'templates/base/.agents/skill-registry.md.tmpl' },
  { path: '.agent-harness/install-report.md', source: 'generated:install-report' },
  { path: '.agent-harness/manifest.json', source: 'generated:manifest' },
  { path: 'AGENTS.md', source: 'templates/base/AGENTS.md.tmpl' },
  { path: 'CHECKPOINTS.md', source: 'templates/base/CHECKPOINTS.md.tmpl' },
  { path: 'docs/architecture.md', source: 'templates/base/docs/architecture.md.tmpl' },
  { path: 'docs/conventions.md', source: 'templates/base/docs/conventions.md.tmpl' },
  { path: 'docs/verification.md', source: 'templates/base/docs/verification.md.tmpl' },
  { path: 'feature_list.json', source: 'templates/base/feature_list.json.tmpl' },
  { path: 'progress/archive/.gitkeep', source: 'templates/base/progress/archive/.gitkeep.tmpl' },
  { path: 'progress/current.md', source: 'templates/base/progress/current.md.tmpl' },
  { path: 'progress/history.md', source: 'templates/base/progress/history.md.tmpl' },
];

function sortStrings(values) {
  return [...values].sort((left, right) => left.localeCompare(right));
}

function normalizeRepoRelativePath(value) {
  const normalized = value.replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new Error(`Unsafe planned target path: ${value}`);
  }
  return normalized;
}

async function getPathKind(targetPath) {
  try {
    const stats = await lstat(targetPath);
    if (stats.isFile()) return 'file';
    if (stats.isDirectory()) return 'directory';
    return 'other';
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function readCurrentChecksum(targetPath) {
  const contents = await readFile(targetPath);
  return sha256(contents);
}

async function readManifest(repoPath) {
  const manifestPath = join(repoPath, '.agent-harness/manifest.json');
  const kind = await getPathKind(manifestPath);
  if (kind === null) return { exists: false, files: {}, manifest_version: null };
  if (kind !== 'file') {
    throw new Error(`Manifest path is not a file: ${manifestPath}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (error) {
    throw new Error(`Malformed manifest JSON: ${manifestPath}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Manifest must be a JSON object: ${manifestPath}`);
  }
  if (parsed.manifest_version !== 1 && parsed.manifest_version !== 2) {
    throw new Error(`Unsupported manifest_version in ${manifestPath}; expected 1 or 2.`);
  }
  if (parsed.files === undefined) return { exists: true, files: {}, manifest_version: parsed.manifest_version };
  if (!parsed.files || typeof parsed.files !== 'object' || Array.isArray(parsed.files)) {
    throw new Error(`Manifest files must be a JSON object: ${manifestPath}`);
  }
  return {
    exists: true,
    files: migrateManifestFileEntries(parsed.files, parsed.manifest_version),
    manifest_version: parsed.manifest_version,
  };
}

async function resolveSourceAvailability(source) {
  if (GENERATED_SOURCES.has(source)) {
    return { available: true, generator: source.replace('generated:', '') };
  }
  const sourcePath = fileURLToPath(new URL(`../${source}`, import.meta.url));
  return { available: await getPathKind(sourcePath) === 'file', template: source };
}

async function listProviderOutputs(provider, { enableOpencodeLsp = false } = {}) {
  const providerDir = fileURLToPath(new URL(`../templates/providers/${provider}/agents`, import.meta.url));
  const kind = await getPathKind(providerDir);
  if (kind === null) {
    return { outputs: [], warnings: [`No provider templates are available for ${provider}; provider-specific actions were omitted.`] };
  }
  if (kind !== 'directory') {
    throw new Error(`Provider template path is not a directory: ${providerDir}`);
  }
  const entries = await readdir(providerDir, { withFileTypes: true });
  const outputs = entries
    .filter((entry) => entry.isFile() && extname(entry.name) === '.tmpl' && entry.name.endsWith('.md.tmpl'))
    .map((entry) => ({
      path: `.opencode/agents/${entry.name.replace(/\.tmpl$/, '')}`,
      source: `templates/providers/${provider}/agents/${entry.name}`,
    }))
    .sort((left, right) => left.path.localeCompare(right.path));

  if (provider === SUPPORTED_PROVIDER && enableOpencodeLsp) {
    outputs.push({
      path: OPENCODE_LSP_CONFIG_PATH,
      source: OPENCODE_LSP_CONFIG_TEMPLATE_PATH,
    });
    outputs.sort((left, right) => left.path.localeCompare(right.path));
  }

  return { outputs, warnings: [] };
}

function validateManifestEntry(path, entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.checksum !== 'string' || !CHECKSUM_PATTERN.test(entry.checksum)) {
    throw new Error(`Invalid manifest checksum entry for ${path}`);
  }
  if (!OWNERSHIP_CLASSES.includes(entry.ownership)) throw new Error(`Invalid manifest ownership entry for ${path}`);
  const expected = expectedOwnership(path);
  if (entry.ownership !== expected) throw new Error(`Manifest ownership for ${path} must be ${expected}.`);
  return entry.checksum;
}

async function planAction({ manifestFiles, repoPath, warnings }, output) {
  const path = normalizeRepoRelativePath(output.path);
  const absolutePath = join(repoPath, path);
  const kind = await getPathKind(absolutePath);
  const sourceState = await resolveSourceAvailability(output.source);
  const manifestEntry = manifestFiles[path];
  const manifestChecksum = manifestEntry ? validateManifestEntry(path, manifestEntry) : null;
  const ownership = manifestEntry?.ownership ?? expectedOwnership(path);
  const action = { ownership, path };

  if (sourceState.template) action.template = sourceState.template;
  if (sourceState.generator) action.generator = sourceState.generator;

  if (path === '.agent-harness/manifest.json' && sourceState.generator === 'manifest' && kind === 'file') {
    return { ...action, managed: true, reason: 'installer_metadata', type: 'update' };
  }

  if (path === OPENCODE_LSP_CONFIG_PATH) {
    const opencodeJsoncPath = join(repoPath, OPENCODE_JSONC_CONFIG_PATH);
    const opencodeJsoncKind = await getPathKind(opencodeJsoncPath);
    if (opencodeJsoncKind !== null && !manifestFiles[OPENCODE_JSONC_CONFIG_PATH]) {
      return {
        ...action,
        blocking_path: OPENCODE_JSONC_CONFIG_PATH,
        current_kind: opencodeJsoncKind,
        managed: false,
        reason: 'opencode_jsonc_exists_unmanaged',
        type: 'conflict',
      };
    }
  }

  if (kind !== null) {
    if (!manifestEntry) {
      return {
        ...action,
        current_kind: kind,
        managed: false,
        reason: 'exists_unmanaged',
        type: 'conflict',
      };
    }

    if (ownership === SEEDED_MUTABLE) {
      return {
        ...action,
        current_checksum: kind === 'file' ? await readCurrentChecksum(absolutePath) : undefined,
        managed: true,
        manifest_checksum: manifestChecksum,
        reason: kind === 'file' ? 'seeded_mutable_preserved' : 'seeded_mutable_not_regular_file',
        type: kind === 'file' ? 'skip' : 'conflict',
      };
    }

    if (kind !== 'file') {
      return {
        ...action,
        current_kind: kind,
        managed: true,
        manifest_checksum: manifestChecksum,
        reason: 'managed_checksum_mismatch',
        type: 'conflict',
      };
    }

    const currentChecksum = await readCurrentChecksum(absolutePath);
    if (currentChecksum !== manifestChecksum) {
      return {
        ...action,
        current_checksum: currentChecksum,
        managed: true,
        manifest_checksum: manifestChecksum,
        reason: 'managed_checksum_mismatch',
        type: 'conflict',
      };
    }
    if (!sourceState.available) {
      warnings.add(`No source template or generator is available for ${path}; the action was skipped.`);
      return {
        ...action,
        current_checksum: currentChecksum,
        managed: true,
        manifest_checksum: manifestChecksum,
        reason: 'template_unavailable',
        type: 'skip',
      };
    }
    return {
      ...action,
      current_checksum: currentChecksum,
      managed: true,
      manifest_checksum: manifestChecksum,
      reason: 'managed_checksum_match',
      type: 'update',
    };
  }


  if (manifestEntry && ownership === SEEDED_MUTABLE) {
    return {
      ...action,
      managed: true,
      manifest_checksum: manifestChecksum,
      reason: 'seeded_mutable_missing_requires_repair',
      type: 'skip',
    };
  }

  if (!sourceState.available) {
    warnings.add(`No source template or generator is available for ${path}; the action was skipped.`);
    return {
      ...action,
      managed: false,
      reason: 'template_unavailable',
      type: 'skip',
    };
  }

  return {
    ...action,
    managed: Boolean(manifestEntry),
    ...(manifestChecksum ? { manifest_checksum: manifestChecksum } : {}),
    reason: 'missing_target',
    type: 'create',
  };
}

function summarizeActions(actions) {
  return actions.reduce(
    (summary, action) => ({
      ...summary,
      [action.type]: summary[action.type] + 1,
    }),
    { create: 0, update: 0, skip: 0, conflict: 0 },
  );
}

function generatedAgentInventory(outputs) {
  return outputs
    .map((output) => output.path.match(/^\.opencode\/agents\/([a-z0-9-]+)\.md$/u)?.[1] ?? null)
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
}

function detectedConfigurationProposals(inspection) {
  return {
    ai_provider: inspection.ai_provider,
    commands: {
      build: inspection.build_command,
      lint: inspection.lint_command,
      start: inspection.start_command ?? null,
      test: inspection.test_command,
      type_check: inspection.type_check_command ?? null,
    },
    package_manager: inspection.package_manager,
    project_name: inspection.project_name,
    repo_type: inspection.repo_type,
    status: 'detected_not_approved',
  };
}

async function loadJsonFile(path, label) {
  let parsed;
  try {
    parsed = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`${label} is not valid JSON: ${path}`);
    if (error?.code === 'ENOENT') throw new Error(`${label} does not exist: ${path}`);
    throw error;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${label} must be a JSON object: ${path}`);
  return parsed;
}

async function loadModelDiscovery(path, provider) {
  if (!path) return null;
  const discovery = await loadJsonFile(path, 'Model discovery file');
  if (discovery.provider !== provider) throw new Error(`Model discovery provider must match the plan provider (${provider}).`);
  if (discovery.status !== 'available' && discovery.status !== 'unavailable') throw new Error('Model discovery status must be available or unavailable.');
  return discovery;
}

async function loadAgentModelAssignment(path, provider, modelDiscovery = null) {
  if (!path) return null;
  const rawAssignment = await loadJsonFile(path, 'Agent model assignment file');
  return normalizeAgentModelAssignment({
    ...rawAssignment,
    ...(modelDiscovery?.status === 'available' ? { available_models: modelDiscovery.models } : {}),
  }, { provider });
}

function resolveModelAssignmentStatus({ agentModelAssignment, modelDiscovery }) {
  if (agentModelAssignment) return agentModelAssignment.source === 'manual_user' ? 'supplied_manually' : 'approved';
  if (modelDiscovery?.status === 'unavailable') return 'unavailable_and_skipped';
  return 'not_requested';
}

export async function createInstallPlan({ allowLegacyArchitectureContext = false, configuration: rawConfiguration = null, enableOpencodeLsp = false, modelDiscovery = null, provider = SUPPORTED_PROVIDER, repoPath, variant = SUPPORTED_VARIANT }) {
  if (provider !== SUPPORTED_PROVIDER) {
    throw new Error(`Unsupported provider: ${provider}. Supported providers: ${SUPPORTED_PROVIDER}`);
  }
  if (variant !== SUPPORTED_VARIANT && !SUPPORTED_REPO_TYPES.includes(variant)) {
    throw new Error(`Unsupported variant: ${variant}. Supported variants: ${[SUPPORTED_VARIANT, ...SUPPORTED_REPO_TYPES].join(', ')}`);
  }

  const inspection = await inspectRepository(repoPath);
  const warnings = new Set(inspection.warnings.filter((warning) => !warning.includes('compatible AI/code provider')));
  const providerOutputs = await listProviderOutputs(provider, { enableOpencodeLsp });
  for (const warning of providerOutputs.warnings) warnings.add(warning);
  const generatedAgents = generatedAgentInventory(providerOutputs.outputs);
  const configurationCandidate = rawConfiguration?.model_policy?.source === 'opencode_models' && modelDiscovery?.status === 'available'
    ? {
      ...rawConfiguration,
      model_policy: { ...rawConfiguration.model_policy, available_models: modelDiscovery.models },
    }
    : (rawConfiguration ?? {});
  const detected = detectedConfigurationProposals(inspection);
  let normalized;
  try {
    normalized = normalizeInstallationConfiguration(configurationCandidate, { generatedAgents });
  } catch (error) {
    if (!error.message.startsWith('architecture_context')) throw error;
    return {
      actions: [], detected, generated_agents: generatedAgents, mode: 'install',
      pending_decisions: [error.message], plan_status: 'blocked', provider,
      summary: summarizeActions([]), unknowns: [], variant, warnings: sortStrings(warnings),
    };
  }
  if (!allowLegacyArchitectureContext && normalized.ready && !normalized.configuration.architecture_context) {
    normalized.configuration = null;
    normalized.pending_decisions = ['architecture_context'];
    normalized.ready = false;
  }
  if (!normalized.ready) {
    return {
      actions: [],
      detected,
      generated_agents: generatedAgents,
      mode: 'install',
      pending_decisions: normalized.pending_decisions,
      plan_status: 'blocked',
      provider,
      summary: summarizeActions([]),
      unknowns: [],
      variant,
      warnings: sortStrings(warnings),
    };
  }

  const configuration = normalized.configuration;
  if (configuration.ai_provider !== provider) throw new Error(`Approved ai_provider must match the plan provider (${provider}).`);
  const manifest = await readManifest(repoPath);

  const actions = [];
  for (const output of [...BASE_OUTPUTS, ...providerOutputs.outputs]) {
    actions.push({
      ...await planAction({ manifestFiles: manifest.files, repoPath, warnings }, output),
      required: true,
    });
  }
  actions.sort((left, right) => left.path.localeCompare(right.path));
  const agentModelAssignment = modelPolicyToAgentAssignment(configuration.model_policy);

  return {
    plan_status: 'ready',
    pending_decisions: [],
    mode: 'install',
    ...(agentModelAssignment ? { agent_model_assignment: agentModelAssignment } : {}),
    architecture_context_status: configuration.architecture_context ? 'approved' : 'legacy_absent',
    configuration,
    detected,
    generated_agents: generatedAgents,
    model_policy: configuration.model_policy,
    model_assignment_status: configuration.model_policy.mode === 'provider_default'
      ? 'provider_default_approved'
      : 'approved',
    provider,
    variant: configuration.repo_type,
    repo_type: configuration.repo_type,
    project_name: configuration.project_name,
    package_manager: configuration.package_manager,
    commands: configuration.commands,
    use_feature_list: true,
    actions,
    summary: summarizeActions(actions),
    unknowns: [],
    warnings: sortStrings(warnings),
  };
}

function formatPlanReport(plan) {
  const lines = [
    `Plan status: ${plan.plan_status}`,
    `Install plan for ${plan.project_name ?? plan.detected?.project_name ?? 'unapproved project'}`,
    `Provider: ${plan.provider}`,
    `Variant: ${plan.variant}`,
    `Repo type: ${plan.repo_type ?? 'unapproved'}`,
    `Model assignment: ${plan.model_assignment_status === 'approved'
      ? `approved for ${Object.keys(plan.agent_model_assignment?.agents ?? {}).sort((left, right) => left.localeCompare(right)).join(', ') || 'no agents'}`
      : plan.model_assignment_status === 'provider_default_approved'
        ? 'provider default explicitly approved for every generated agent'
      : plan.model_assignment_status === 'supplied_manually'
        ? 'supplied manually'
        : plan.model_assignment_status === 'unavailable_and_skipped'
          ? 'unavailable and skipped'
          : 'not requested'}`,
    `Summary: create=${plan.summary.create}, update=${plan.summary.update}, skip=${plan.summary.skip}, conflict=${plan.summary.conflict}`,
  ];
  if (plan.pending_decisions.length > 0) {
    lines.push('Pending decisions:');
    for (const decision of plan.pending_decisions) lines.push(`  - ${decision}`);
  }
  const conflicts = plan.actions.filter((action) => action.type === 'conflict');
  if (conflicts.length > 0) {
    lines.push('Conflicts:');
    for (const conflict of conflicts) lines.push(`  - ${conflict.path}: ${conflict.reason}`);
  }
  if (plan.warnings.length > 0) {
    lines.push('Warnings:');
    for (const warning of plan.warnings) lines.push(`  - ${warning}`);
  }
  if (plan.unknowns.length > 0) {
    lines.push('Unknowns:');
    for (const unknown of plan.unknowns) lines.push(`  - ${unknown}`);
  }
  return lines.join('\n');
}

function parseCliArgs(argv) {
  const args = { agentModelAssignment: null, config: null, enableOpencodeLsp: false, json: false, modelDiscovery: null, out: null, provider: null, repo: null, variant: null };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--enable-opencode-lsp') {
      args.enableOpencodeLsp = true;
      continue;
    }
    if (value === '--json') {
      args.json = true;
      continue;
    }
    if (['--agent-model-assignment', '--config', '--model-discovery', '--out', '--provider', '--repo', '--variant'].includes(value)) {
      const nextValue = argv[index + 1] ?? null;
      if (!nextValue || nextValue.startsWith('--')) {
        throw new Error(`Missing required ${value} <value> argument.`);
      }
      const key = value.slice(2).replace(/-([a-z])/g, (_match, char) => char.toUpperCase());
      args[key] = nextValue;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${value}`);
  }
  if (!args.repo) throw new Error('Missing required --repo <path> argument.');
  return args;
}

function isInsideDirectory(directoryPath, targetPath) {
  const relativePath = relative(directoryPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && !relativePath.startsWith(`..${'/'}`) && relativePath !== '..');
}

async function writePlanFile(outPath, plan, repoPath, plannedPaths) {
  const resolvedOutPath = resolve(outPath);
  const outKind = await getPathKind(resolvedOutPath);
  if (outKind === 'directory') {
    throw new Error(`Output path is a directory: ${resolvedOutPath}`);
  }
  if (isInsideDirectory(repoPath, resolvedOutPath)) {
    const relativeOutPath = relative(repoPath, resolvedOutPath).replace(/\\/g, '/');
    if (plannedPaths.has(relativeOutPath)) {
      throw new Error(`Output path collides with a planned harness target: ${relativeOutPath}`);
    }
  }
  await mkdir(dirname(resolvedOutPath), { recursive: true });
  const tempPath = `${resolvedOutPath}.tmp-${process.pid}`;
  await writeFile(tempPath, `${JSON.stringify(plan, null, 2)}\n`);
  await rename(tempPath, resolvedOutPath);
}

export async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }

  const repoPath = resolve(args.repo);
  const repoKind = await getPathKind(repoPath);
  if (repoKind === null) {
    console.error(`Repository path does not exist: ${repoPath}`);
    process.exitCode = 1;
    return;
  }
  if (repoKind !== 'directory') {
    console.error(`Repository path is not a directory: ${repoPath}`);
    process.exitCode = 1;
    return;
  }

  let plan;
  try {
    const rawConfiguration = args.config ? await loadJsonFile(resolve(args.config), 'Installation configuration file') : null;
    const provider = rawConfiguration?.ai_provider ?? args.provider ?? SUPPORTED_PROVIDER;
    if (args.provider && rawConfiguration?.ai_provider && args.provider !== rawConfiguration.ai_provider) {
      throw new Error(`--provider ${args.provider} conflicts with approved ai_provider ${rawConfiguration.ai_provider}.`);
    }
    const modelDiscovery = await loadModelDiscovery(args.modelDiscovery, provider);
    const legacyAssignment = await loadAgentModelAssignment(args.agentModelAssignment, provider, modelDiscovery);
    if (legacyAssignment && rawConfiguration?.model_policy) {
      throw new Error('--agent-model-assignment cannot be combined with config.model_policy.');
    }
    plan = await createInstallPlan({
      configuration: rawConfiguration,
      enableOpencodeLsp: args.enableOpencodeLsp,
      modelDiscovery,
      provider,
      repoPath,
      variant: args.variant ?? SUPPORTED_VARIANT,
    });
    if (args.out) {
      await writePlanFile(args.out, plan, repoPath, new Set(plan.actions.map((action) => action.path)));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  if (args.json) {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${formatPlanReport(plan)}\n`);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
