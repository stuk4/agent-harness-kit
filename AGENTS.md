# AGENTS.md - skill-create-harness Project Map

This repository builds the `agent-harness-kit` reusable skill and keeps the
installable package under `skills/agent-harness-kit/`.

## Before Starting

1. Read `progress/current.md`.
2. Read `feature_list.json`.
3. Select only the lowest-id `pending` feature unless the user names a
   different existing feature.
4. Read `SPEC.md`, the selected feature, and any linked spec.
5. Read `docs/architecture.md`, `docs/conventions.md`, and
   `docs/verification.md` before editing.

## Repository Map

| Path | Purpose |
| --- | --- |
| `SPEC.md` | Product contract and scope |
| `IMPLEMENTATION_README.md` | Initial incremental roadmap |
| `feature_list.json` | Executable feature backlog |
| `docs/specs/` | Optional long-form feature specs |
| `docs/architecture.md` | Durable architecture boundaries |
| `docs/conventions.md` | Coding and template conventions |
| `docs/verification.md` | Required verification by artifact type |
| `CHECKPOINTS.md` | Objective review checklist |
| `progress/current.md` | Active session state |
| `progress/history.md` | Closed session summaries |
| `.agents/` | Harness-local scripts and locally generated registry artifacts |
| `.opencode/agents/` | OpenCode agent definitions |
| `skills/agent-harness-kit/` | Installable skill package root |
| `skills/agent-harness-kit/scripts/` | Installer and validation CLIs created by the product |
| `skills/agent-harness-kit/templates/` | Harness output templates created by the product |
| `skills/agent-harness-kit/schemas/` | JSON schemas created by the product |
| `skills/agent-harness-kit/references/` | Skill references created by the product |
| `skills/agent-harness-kit/fixtures/` | Disposable test repositories |

## Hard Rules

- Work on one feature at a time.
- Treat `SPEC.md` as the product contract. Do not silently weaken it.
- Do not overwrite unmanaged fixture or target-repository files in tests.
- Every script that writes files must support a non-destructive dry-run
  or planning phase before apply.
- Never claim an update is safe without checking manifest ownership and
  the current file checksum.
- Do not invent repository architecture when generating docs. Preserve
  uncertainty or ask for a decision.
- Update `progress/current.md` while working.
- Do not mark a feature `done`; only the leader closes after reviewer
  approval and explicit user approval.

## OpenCode LSP Evidence Rule

OpenCode LSP is enabled for this repository through `opencode.json`.
For TypeScript, OpenCode's built-in LSP support requires the repository's
local `typescript` dependency.

Use OpenCode's native LSP diagnostics and semantic context as auxiliary
evidence when available. LSP output is not a scope decision, a contract,
or proof of complete functional impact. Verify relevant findings with
direct file reads, available text/path search, contracts, specs, and
executable checks before deciding, changing artifacts, constraining a
spec, or issuing a review finding.

## Creating A New Feature

Only `spec-builder` creates new feature entries.

1. Present numbered assumptions covering observable behavior, scope,
   failure behavior, safety, compatibility, and verification.
2. Resolve rejected assumptions one at a time.
3. Define every materially observable decision. Leave only
   outcome-equivalent internal mechanics to the implementer, with a
   reason.
4. Automatically choose:
   - `compact` for a small, obvious, localized change.
   - `long-form` when behavior, CLI contracts, file ownership, update
     safety, provider differences, cross-module impact, or ambiguity
     must be preserved.
5. Show a preview and request explicit approval before writing.
6. Validate required skills with:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs --require <names...>
   ```

7. Append the feature to `feature_list.json` with `status: "pending"`.
   Create `docs/specs/<id>_<name>.md` only for `long-form`.

Long-form specs must include:

- intent and user outcome
- scope and out of scope
- CLI/file/manifest contracts
- failure and non-destructive behavior
- implementation constraints and required skills
- outcome-equivalent internal decisions delegated to implementer
- repository knowledge impact
- acceptance criteria and verification

## Repository Stewardship

After implementation and before review, the leader applies the steward
gate. Invoke `repository-steward` when an approved feature changes
durable architecture, conventions, verification policy, or checkpoints.

The steward may edit only:

- `docs/architecture.md`
- `docs/conventions.md`
- `docs/verification.md`
- `CHECKPOINTS.md`
- its own `progress/steward_<feature_id>_<slug>.md` report

It must not edit `SPEC.md`, `IMPLEMENTATION_README.md`, product files,
feature specs, agent definitions, or operational state.

## Session Closeout

The leader closes only after:

1. `progress/review_<feature_id>_<slug>.md` says `APPROVED`.
2. The user explicitly approves closing.

Then the leader:

1. Sets the feature to `done`.
2. Appends the current summary to `progress/history.md`.
3. Resets `progress/current.md`.
4. Moves related `impl_*`, `review_*`, `steward_*`, `explore_*`, and
   `research_*` reports to `progress/archive/`.

## If Blocked

- Re-read `SPEC.md` and the relevant durable docs.
- Report the exact missing decision, failing command, or conflict.
- Do not invent a workaround that weakens non-destructive behavior.
