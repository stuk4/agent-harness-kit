import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { sha256 } from './checksum.mjs';
import { MANAGED_STATIC } from './manifest-ownership.mjs';

export const INSTALL_REPORT_PATH = '.agent-harness/install-report.md';
export const MANIFEST_PATH = '.agent-harness/manifest.json';

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort((left, right) => left.localeCompare(right)).map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function configurationChecksum(configuration) {
  return sha256(Buffer.from(stableJson(configuration)));
}

function markdownCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', '<br>');
}

function commandRows(configuration) {
  return Object.entries(configuration.commands).map(([name, command]) => (
    `| ${name} | ${command.state} | ${markdownCell(command.command ?? '')} |`
  ));
}

function modelRows(configuration) {
  const policy = configuration.model_policy;
  if (policy.mode !== 'per_agent') return ['Provider default use was explicitly approved for every generated agent.'];
  return [
    '| Agent | Model |',
    '| --- | --- |',
    ...Object.entries(policy.agents).map(([agent, model]) => `| ${agent} | ${markdownCell(model)} |`),
  ];
}

function replacementRows(plan) {
  const replacements = [];
  const detected = plan.detected ?? {};
  const configuration = plan.configuration;
  for (const key of ['project_name', 'repo_type', 'ai_provider', 'package_manager']) {
    if (detected[key] != null && detected[key] !== configuration[key]) replacements.push(`| ${key} | ${markdownCell(detected[key])} | ${markdownCell(configuration[key])} |`);
  }
  for (const [name, command] of Object.entries(configuration.commands)) {
    const detectedCommand = detected.commands?.[name] ?? null;
    const approvedCommand = command.command ?? null;
    if (detectedCommand !== approvedCommand) replacements.push(`| commands.${name} | ${markdownCell(detectedCommand ?? 'not detected')} | ${markdownCell(approvedCommand ?? 'not configured')} |`);
  }
  return replacements.length > 0 ? replacements : ['| none | none | none |'];
}

function actionRows(actions) {
  return actions.length > 0
    ? actions.map((entry) => `| ${markdownCell(entry.path)} | ${entry.action} | ${entry.required ? 'required' : 'optional'} | ${entry.ownership} | ${markdownCell(entry.outcome)} |`)
    : ['| none | none | none | none | none |'];
}

function architectureDocumentAction(actions) {
  const entry = actions.find((action) => action.path === 'docs/architecture.md');
  if (!entry) return 'skipped';
  if (entry.action === 'create' && entry.outcome === 'applied') return 'created';
  if (entry.action === 'skip' && entry.outcome === 'accepted') return 'preserved';
  if (entry.action === 'conflict' || entry.outcome === 'blocked') return 'conflicted';
  return 'skipped';
}

function bulletRows(entries, formatter = (entry) => entry) {
  return entries.length > 0 ? entries.map((entry) => `- ${formatter(entry)}`) : ['- none'];
}

export function renderInstallReport({ actions, cleanup, conflicts, migration, operation = 'install', plan, repairs, result }) {
  const configuration = plan.configuration;
  const metadata = {
    action_paths: actions.filter((entry) => entry.outcome === 'applied' || entry.outcome === 'accepted').map((entry) => entry.path).sort(),
    authorized_partial: result.authorized_partial,
    configuration_checksum: configurationChecksum(configuration),
    provider: configuration.ai_provider,
    repo_type: configuration.repo_type,
    status: result.status,
  };
  const validation = result.validation;
  const nextStep = result.reload_required
    ? 'Quit and restart OpenCode, or begin a fresh session. Then hand off to the named harness agents; the external installer must not continue project lifecycle work.'
    : 'Resolve the reported failure without overwriting unmanaged or user-modified files, then rerun dry-run.';

  return `${[
    '# Agent Harness Installation Report',
    '',
    `<!-- agent-harness-install-report: ${JSON.stringify(metadata)} -->`,
    '',
    '## Tool And Harness Versions',
    '',
    '- Tool: agent-harness-kit',
    '- Harness version: 0.1.0',
    '- Manifest version: 2',
    '',
    '## Operation And Final Status',
    '',
    `- Operation: ${operation}`,
    `- Mode: ${result.operation_mode}`,
    `- Final status: ${result.status}`,
    `- Partial explicitly authorized: ${result.authorized_partial ? 'yes' : 'no'}`,
    '',
    '## Approved Decisions',
    '',
    `- Project: ${configuration.project_name}`,
    `- Repository type: ${configuration.repo_type}`,
    `- Provider: ${configuration.ai_provider}`,
    `- Package manager: ${configuration.package_manager}`,
    '',
    '## Command States',
    '',
    '| Command | State | Approved command |',
    '| --- | --- | --- |',
    ...commandRows(configuration),
    '',
    '## Model Policy',
    '',
    `- Mode: ${configuration.model_policy.mode}`,
    ...modelRows(configuration),
    '',
    '## Architecture Context',
    '',
    `- Configuration schema version: ${configuration.schema_version}`,
    `- Approved summary: ${markdownCell(configuration.architecture_context?.summary ?? 'legacy context not recorded')}`,
    `- Observations recorded: ${configuration.architecture_context?.observed_structure.length ? 'yes' : 'no'}`,
    `- Decisions recorded: ${configuration.architecture_context?.approved_decisions.length ? 'yes' : 'no'}`,
    `- Constraints recorded: ${configuration.architecture_context?.constraints.length ? 'yes' : 'no'}`,
    `- Unknowns recorded: ${configuration.architecture_context?.unknowns.length ? 'yes' : 'no'}`,
    `- docs/architecture.md action: ${architectureDocumentAction(actions)}`,
    '- Architecture context did not authorize application-code changes.',
    '',
    '## Detection Replacements',
    '',
    '| Decision | Detected proposal | Approved value |',
    '| --- | --- | --- |',
    ...replacementRows(plan),
    '',
    '## Unresolved Decisions',
    '',
    ...bulletRows(result.pending_decisions),
    '',
    '## Actions',
    '',
    '| Path | Action | Classification | Ownership | Outcome |',
    '| --- | --- | --- | --- | --- |',
    ...actionRows(actions),
    '',
    '## Conflicts',
    '',
    ...bulletRows(conflicts, (entry) => `${entry.path}: ${entry.reason}`),
    '',
    '## Repairs',
    '',
    ...bulletRows(repairs, (entry) => entry.path),
    '',
    '## Manifest Migration',
    '',
    `- ${migration?.planned ? `Version ${migration.from} to ${migration.to}; ${migration.persisted ? 'persisted' : 'not persisted'}.` : 'none'}`,
    '',
    '## Temporary Workspace Cleanup',
    '',
    `- Result: ${cleanup.status}`,
    ...(cleanup.error ? [`- Error: ${cleanup.error}`] : []),
    '',
    '## Validation',
    '',
    `- Valid: ${validation.valid ? 'yes' : 'no'}`,
    ...bulletRows(validation.errors, (entry) => `${entry.path ?? 'operation'}: ${entry.message ?? entry}`),
    '',
    '## Applied Before Later Failure',
    '',
    ...bulletRows(actions.filter((entry) => entry.outcome === 'applied'), (entry) => entry.path),
    '',
    '## Reload Required',
    '',
    `- reload_required: ${result.reload_required ? 'true' : 'false'}`,
    ...(result.reload_required ? ['- Quit and restart OpenCode or begin a fresh session before project work.'] : []),
    '',
    '## Named-Agent Handoff',
    '',
    `- Required: ${result.handoff.required ? 'yes' : 'no'}`,
    `- Target: ${result.handoff.target}`,
    `- Next agent: ${result.handoff.next_agent}`,
    `- Reason: ${result.handoff.reason}`,
    '- The external installer must not perform project lifecycle work.',
    '',
    '## Next Safe Step',
    '',
    nextStep,
    '',
  ].join('\n')}`;
}

async function writeAtomically(path, contents) {
  const temporaryPath = `${path}.tmp-${process.pid}`;
  try {
    await writeFile(temporaryPath, contents);
    await rename(temporaryPath, path);
  } catch (error) {
    try { await unlink(temporaryPath); } catch (cleanupError) { if (cleanupError?.code !== 'ENOENT') throw cleanupError; }
    throw error;
  }
}

export async function writeReportAndManifest({ repoPath, reportContents }) {
  const reportPath = join(repoPath, INSTALL_REPORT_PATH);
  const manifestPath = join(repoPath, MANIFEST_PATH);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  await mkdir(dirname(reportPath), { recursive: true });
  await writeAtomically(reportPath, reportContents);
  manifest.files[INSTALL_REPORT_PATH] = {
    checksum: sha256(Buffer.from(reportContents)),
    generator: 'install-report',
    ownership: MANAGED_STATIC,
  };
  manifest.files = Object.fromEntries(Object.entries(manifest.files).sort(([left], [right]) => left.localeCompare(right)));
  await writeAtomically(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
