import { expectedOwnership } from './manifest-ownership.mjs';

export const REPORT_PATH = '.agent-harness/install-report.md';

function acceptedSkip(action) {
  return action.reason === 'seeded_mutable_preserved' || action.generator === 'manifest' || action.generator === 'install-report';
}

export function classifyActions({ allowPartial, applyReport, operationMode, plan }) {
  const appliedPaths = new Set((operationMode === 'apply' ? applyReport.applied : applyReport.would_apply).map((entry) => entry.path));
  const blockedByPath = new Map(applyReport.blocked.map((entry) => [entry.path, entry]));
  const actions = plan.actions.map((action) => {
    let outcome = 'incomplete';
    if (appliedPaths.has(action.path)) outcome = operationMode === 'apply' ? 'applied' : 'would_apply';
    else if (acceptedSkip(action)) outcome = 'accepted';
    else if (blockedByPath.has(action.path) || action.type === 'conflict') outcome = 'blocked';
    else if (action.type === 'skip') outcome = 'skipped';
    return { action: action.type, outcome, ownership: action.ownership ?? expectedOwnership(action.path), path: action.path, required: action.required !== false };
  });
  const plannedPaths = new Set(actions.map((entry) => entry.path));
  for (const blocked of applyReport.blocked) {
    if (!plannedPaths.has(blocked.path)) {
      actions.push({ action: blocked.type ?? 'preflight', outcome: 'blocked', ownership: expectedOwnership(blocked.path), path: blocked.path, required: true });
    }
  }
  actions.sort((left, right) => left.path.localeCompare(right.path));
  const requiredFailures = actions.filter((entry) => entry.required && !['applied', 'would_apply', 'accepted'].includes(entry.outcome));
  const optionalFailures = actions.filter((entry) => !entry.required && !['applied', 'would_apply', 'accepted'].includes(entry.outcome));
  const status = requiredFailures.length > 0 ? 'failed' : optionalFailures.length > 0 ? 'partial' : 'complete';
  return {
    actions,
    authorized_partial: status === 'partial' && allowPartial,
    conflicts: [
      ...plan.actions.filter((action) => action.type === 'conflict').map((action) => ({ path: action.path, reason: action.reason ?? 'conflict', required: action.required !== false })),
      ...applyReport.blocked.filter((entry) => !plan.actions.some((action) => action.path === entry.path)).map((entry) => ({ path: entry.path, reason: entry.reason ?? 'blocked', required: true })),
    ].sort((left, right) => left.path.localeCompare(right.path)),
    status,
  };
}

export function exitCodeForResult(result) {
  if (result.status === 'complete' || result.authorized_partial) return 0;
  if (result.status === 'partial') return 3;
  if (result.failure_kind === 'validation') return 2;
  return 1;
}

export function createBaseResult({ allowPartial = false, operationMode }) {
  return {
    mode: 'install',
    operation_mode: operationMode,
    status: 'failed',
    authorized_partial: false,
    mutated: false,
    summary: { applied: 0, repaired: 0, skipped: 0, blocked: 0, failed: 0 },
    pending_decisions: [],
    conflicts: [],
    validation: { valid: false, errors: [], warnings: [] },
    reload_required: false,
    handoff: { required: false, target: 'named_harness_agents', next_agent: 'none', reason: '' },
    report_path: REPORT_PATH,
    temporary_workspace: { cleanup: 'pending' },
    warnings: [],
    allow_partial: allowPartial,
  };
}
