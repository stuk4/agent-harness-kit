# Feature 3: Implement Repository Inspection

## Intent And User Outcome

Implement a read-only repository inspection CLI that collects evidence from a
target repository before any harness planning, rendering, application, manifest
write, or update flow runs.

The user outcome is a deterministic inspection report that tells later steps
what is known, what is unknown, and whether harness creation is blocked because
no compatible AI/code provider has been detected or selected. Inspection must
never mutate the target repository.

## Scope

This feature covers:

- Creating `scripts/inspect-repo.mjs`.
- Optionally creating internal helper modules such as
  `scripts/lib/stack-detection.mjs` when useful.
- Supporting:
  - `node scripts/inspect-repo.mjs --repo <path>`
  - `node scripts/inspect-repo.mjs --repo <path> --json`
- Detecting and reporting:
  - `project_name`
  - `repo_type`
  - `package_manager`
  - `lint_command`
  - `build_command`
  - `test_command`
  - `ai_provider`
  - `use_feature_list`
  - `harness_presence`
  - `detected_files`
  - `unknowns`
  - `warnings`
- Reporting whether provider selection is blocking harness creation.
- Preserving provider-neutral behavior. The spec must not require a specific
  AI/code provider name.

## Out Of Scope

This feature does not:

- Plan installation actions.
- Render templates.
- Apply harness files.
- Create or update `.agent-harness/manifest.json`.
- Claim ownership of existing files.
- Calculate managed-file update safety.
- Validate an installed harness.
- Support harness updates.
- Ask interactive questions.
- Resolve unknowns manually.
- Implement provider adapters.

## CLI Contract

### Commands

```bash
node scripts/inspect-repo.mjs --repo <path>
node scripts/inspect-repo.mjs --repo <path> --json
```

`--repo <path>` is required. The path is the target repository to inspect.

`--json` requests deterministic machine-readable output. Without `--json`, the
CLI may print a human-readable summary, but it must report the same observable
inspection facts and must not hide blocking provider-selection state.

### Exit Behavior

- Exit `0` when inspection completes, even if the report contains unknowns,
  warnings, or a blocking provider-selection state.
- Exit non-zero for invalid CLI usage, missing `--repo`, a nonexistent repo
  path, or a path that cannot be inspected as a directory.
- Invalid optional evidence files, such as malformed `package.json`, should be
  reported as warnings when the repository itself remains inspectable.

## JSON Output Contract

When `--json` is provided, the CLI must print one valid JSON document with
stable field names and deterministic ordering. Arrays that list paths or signal
names must be sorted deterministically.

The report must include at least these top-level fields:

```json
{
  "project_name": "string",
  "repo_type": "backend | frontend | fullstack | generic",
  "package_manager": "pnpm | npm | yarn | bun | none",
  "lint_command": "string | null",
  "build_command": "string | null",
  "test_command": "string | null",
  "ai_provider": "string | null",
  "use_feature_list": true,
  "provider_selection_required": true,
  "harness_creation_blocked": true,
  "harness_presence": {},
  "detected_files": [],
  "unknowns": [],
  "warnings": []
}
```

Implementers may add extra fields when useful, but later features must be able
to rely on the fields above.

## Detection Decisions

### Project Name

`project_name` is detected from `package.json.name` when a readable, valid
`package.json` exists and contains a non-empty name. Otherwise, it falls back to
the target repository directory name.

### Package Manager

`package_manager` is detected by lockfile evidence with this priority:

1. `pnpm-lock.yaml` -> `pnpm`
2. `package-lock.json` -> `npm`
3. `yarn.lock` -> `yarn`
4. `bun.lockb` or `bun.lock` -> `bun`

If no supported package-manager signal exists, report `none`. If multiple
signals exist, select the highest-priority value and include a warning listing
the additional signals.

### Commands

`lint_command`, `build_command`, and `test_command` are detected from matching
scripts in `package.json` when available:

- `lint` -> `lint_command`
- `build` -> `build_command`
- `test` -> `test_command`

The reported command should be directly runnable from the target repo using the
detected package manager when one exists. Missing commands are reported as
`null`; they must not be invented.

### Repo Type

`repo_type` must be one of:

- `backend`
- `frontend`
- `fullstack`
- `generic`

Detection must be conservative:

- Report `backend` when server/API/backend evidence exists and frontend/UI
  evidence does not dominate.
- Report `frontend` when browser/UI/frontend evidence exists and backend/API
  evidence does not dominate.
- Report `fullstack` when both backend and frontend evidence are present.
- Report `generic` when evidence is missing, ambiguous, or insufficient.

The implementer may choose equivalent internal signal scoring, file checks, or
dependency checks, provided the observable output stays conservative and does
not invent architecture.

### AI/Code Provider

`ai_provider` is provider-neutral. Inspection may report a provider only when it
detects a clear signal for a provider that this package already supports at that
time.

If no compatible provider is detected, the report must include:

- `ai_provider: null`
- `provider_selection_required: true`
- `harness_creation_blocked: true`
- an `unknowns` entry explaining that a compatible provider must be selected or
  enabled before harness creation can proceed

The CLI must not silently default to any provider and must not make this spec or
its output depend on a provider-specific path or provider-specific name.

### Feature List Mode

`use_feature_list` is `true` when `feature_list.json` exists in the target repo
root and `false` when it does not. Inspection must not create the file, prompt
for this choice, or infer user intent beyond the observed file.

### Harness Presence

`harness_presence` reports whether the target repository already contains
generic signs of an existing or partial harness, such as:

- `AGENTS.md`
- `feature_list.json`
- `progress/`
- `.agent-harness/manifest.json`
- operational docs such as `docs/architecture.md`, `docs/conventions.md`, and
  `docs/verification.md`

This detection is informational only. It does not claim ownership, does not
calculate update safety, does not select a provider, and does not modify files.

### Detected Files, Unknowns, And Warnings

`detected_files` lists relevant evidence files found during inspection.

`unknowns` lists values or decisions that remain unresolved and may require a
later user decision.

`warnings` lists non-fatal inconsistencies or degraded evidence, such as
multiple package-manager signals or invalid optional configuration files.

## Non-Destructive And Failure Behavior

- Inspection must be fully read-only.
- It must not create files, directories, plans, reports, caches, manifests, or
  temporary artifacts inside the target repository.
- It must not overwrite, adopt, or normalize existing files.
- It must not claim that updates are safe; manifest ownership and checksum
  validation belong to later features.
- Missing evidence must become explicit `null`, `generic`, `none`, `unknowns`,
  or `warnings` entries rather than invented facts.

## Implementation Constraints And Required Skills

- Use ESM JavaScript (`.mjs`).
- Prefer Node built-ins and avoid dependencies unless later approved by feature
  scope.
- Keep the CLI executable through `node scripts/inspect-repo.mjs`.
- Keep output deterministic.
- Keep detection provider-neutral.
- Preserve the same general operational harness flow proven in the
  `datoschile-api` harness: instructions, roles, tracking, progress,
  specification, implementation, review, and closeout. Genericize or remove all
  project-specific content so the resulting harness flow remains reusable for
  any repository.
- Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Helper module names and decomposition.
- Whether detection logic lives in one file or reusable helpers.
- Exact internal signal scoring for `repo_type`, as long as output remains
  conservative and uses only the allowed values.
- Exact shape of additional optional JSON fields, as long as required fields
  remain stable.
- Human-readable formatting when `--json` is omitted.

These choices are delegated because alternatives do not change the specified
observable outcome when the CLI contract, JSON fields, read-only behavior, and
conservative detection rules are preserved.

## Repository Knowledge Impact

This feature records feature-specific behavior in this long-form spec. It does
not require changes to durable architecture, convention, verification, or
checkpoint documents.

If implementation discovers that durable docs lack necessary provider-neutral
inspection conventions, the leader should route that through the repository
steward gate after implementation rather than changing durable docs as part of
this spec.

## Acceptance Criteria

- `scripts/inspect-repo.mjs` accepts `--repo` and `--json`.
- Inspection does not mutate the target repository.
- JSON output is valid, deterministic, and includes the required top-level
  fields.
- Output detects project name, repo type, package manager, commands, feature
  list mode, provider-selection state, and harness presence.
- Missing compatible provider detection blocks harness creation in the report
  without failing the inspection command.
- Missing evidence is represented explicitly and not invented.
- Fixture or representative workspace verification passes without mutating the
  inspected repository.

## Verification

Minimum verification for implementation:

```bash
node --check scripts/inspect-repo.mjs
```

If helper `.mjs` files are added, run `node --check` for each changed helper.

Run inspection in read-only mode against the current workspace or available
minimal fixtures, for example:

```bash
node scripts/inspect-repo.mjs --repo . --json
```

Verification must confirm:

- The command exits successfully for an inspectable repository.
- JSON parses successfully.
- Required fields are present.
- No target-repository files are created or modified.
- Provider-selection blocking is explicit when no compatible provider is
  detected.

## Risks And Unknowns

- Conservative repo-type heuristics may classify sparse or unusual repositories
  as `generic` until more evidence is available.
- Provider compatibility depends on providers enabled by the package at the time
  this feature is implemented.
- The repository currently has limited fixture infrastructure; implementation
  may need minimal inspect-only fixtures or representative workspace checks
  without broad end-to-end fixture coverage.
