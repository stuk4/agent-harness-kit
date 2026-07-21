# Feature 6: Implement Conservative Harness Apply

## Intent And User Outcome

Implement a conservative apply CLI that takes an approved installation plan and
previously rendered candidate files, then either reports what would happen or
writes only explicitly safe target files into the selected repository.

The user outcome is an apply step that preserves unmanaged files and
user-modified managed files, supports a non-mutating dry-run mode, and never
turns an unsafe or stale plan action into an overwrite.

## Approved Assumptions

1. This spec applies to the existing pending feature
   `6 / implement_conservative_apply`; no new feature id or duplicate feature
   name is created.
2. The feature needs a long-form spec because it defines target-repository
   mutation, CLI behavior, dry-run behavior, path safety, non-destructive apply,
   and integration boundaries with planning, rendering, manifest, and checksum
   features.
3. `apply-harness.mjs` accepts `--repo <path>`, `--plan <path>`,
   `--rendered <path>`, `--mode dry-run|apply`, and `--json`. `--mode` is
   required to avoid accidental writes.
4. Apply consumes the plan JSON from `plan-install.mjs` and files already
   rendered by `render-templates.mjs`. It does not re-render templates or
   recalculate planning decisions.
5. In `dry-run`, the command does not modify the target repository and reports
   exactly which actions would be written, skipped, or blocked.
6. In `apply`, only `create` or `update` actions with a corresponding rendered
   file at `<rendered>/<action.path>` may write. `conflict`, `skip`, and
   `generator` actions never write.
7. For `create`, the target path must still not exist at apply time. If it
   exists, the action is blocked as a runtime conflict and nothing is
   overwritten.
8. For `update`, the target must still be safe at apply time: it must exist as a
   regular file and, when the plan includes `manifest_checksum` or
   `current_checksum`, the current target checksum must still match the safe
   checksum recorded by the plan. If it changed, the action is blocked and the
   existing file is preserved.
9. Feature 6 does not write or update `.agent-harness/manifest.json`; that is
   reserved for feature 7. If the plan contains the manifest as a `generator`
   action, apply reports it as not applied.
10. Feature 6 does not generate `.agent-harness/install-report.md`; if it appears
    as a `generator` action, it is reported as not applied for a future feature.
11. Apply creates parent directories only for authorized `create`/`update`
    writes, uses atomic writes when practical, and rejects absolute paths,
    `..` escapes, dangerous symlinks, and any write outside `--repo`.
12. This feature has no `--force`, manual overwrite, merge, or adoption of
    unmanaged existing files. Unsafe cases are blocked and reported.
13. The JSON report is deterministic and includes at least `mode`, `plan_mode`,
    `provider`, `repo`, `rendered`, `applied`, `blocked`, `skipped`, `summary`,
    and `warnings`. Without `--json`, a human summary may be printed with
    equivalent observable information.
14. Verification covers dry-run without mutation, apply of `create`, apply of a
    safe `update`, preservation of `conflict`/`skip`, blocking when the target
    changed between plan and apply, unsafe path rejection, and exact byte parity
    between rendered input and written target file.
15. Rendering templates, creating provider templates, writing the final manifest,
    calculating the final manifest of applied files, validating the installed
    harness, advanced conservative update behavior, and merges of user-modified
    files are out of scope.

## Scope

This feature covers:

- Creating `scripts/apply-harness.mjs`.
- Optionally creating helper modules under `scripts/lib/` for path safety,
  file-state checks, checksum calculation, or atomic writes.
- Reading and validating a plan JSON file from `--plan`.
- Reading rendered candidate files from `--rendered`.
- Supporting explicit modes:
  - `--mode dry-run`
  - `--mode apply`
- Applying only safe `create` and `update` actions.
- Reporting `conflict`, `skip`, `generator`, missing rendered files, runtime
  drift, unsafe paths, and other blocked cases without writing those targets.
- Producing deterministic JSON output with `--json`.
- Focused tests using disposable repositories or temporary directories.

## Out Of Scope

This feature does not:

- Render templates or invoke `render-templates.mjs` internally.
- Create provider templates or provider adapters.
- Write or update `.agent-harness/manifest.json` as a durable manifest result.
- Generate `.agent-harness/install-report.md`.
- Calculate or persist the final manifest file list and checksums.
- Validate a completed harness installation.
- Implement `update-harness.mjs` or advanced update/merge behavior.
- Adopt unmanaged existing files.
- Add `--force`, overwrite, cleanup, or merge flags.

## CLI Contract

### Command

```bash
node scripts/apply-harness.mjs --repo <path> --plan <path> --rendered <path> --mode dry-run [--json]
node scripts/apply-harness.mjs --repo <path> --plan <path> --rendered <path> --mode apply [--json]
```

`--repo <path>` is required and identifies the target repository to inspect or
mutate.

`--plan <path>` is required and must point to a readable JSON plan that follows
the `plan-install.mjs` contract.

`--rendered <path>` is required and must point to the directory containing
rendered files laid out by repository-relative action paths.

`--mode <dry-run|apply>` is required. Any other value fails with non-zero exit.

`--json` requests one deterministic machine-readable report on stdout. Without
`--json`, the CLI may print a concise human-readable summary, but it must expose
applied, blocked, and skipped paths with reasons.

### Exit Behavior

- Exit `0` when the command completes and produces an apply report, even if some
  actions are blocked or skipped. A conservative report with blocked actions is a
  successful apply run when no invalid CLI or operational failure occurred.
- Exit non-zero for invalid CLI usage, missing required arguments, unreadable or
  malformed plan JSON, nonexistent or non-directory `--repo`, nonexistent or
  non-directory `--rendered`, unsafe action paths, unsafe rendered paths,
  unsupported action shapes, or write failures for actions that were authorized
  and attempted.
- `dry-run` must exit without modifying the target repository.
- On `apply` failure, already completed authorized writes may remain, but no
  unauthorized target may be written. The report or error must identify the
  failing path.

## Plan And Rendered Input Contracts

Apply consumes plan actions as decisions already made by planning. It must not
turn a `conflict` or `skip` into a write and must not reclassify unmanaged files
as safe.

Write-eligible actions:

- `type: "create"` with rendered file `<rendered>/<path>`.
- `type: "update"` with rendered file `<rendered>/<path>` and runtime safety
  still satisfied.

Never-write actions:

- `type: "conflict"`.
- `type: "skip"`.
- Actions with `generator`, including manifest and install-report actions.
- Actions without a corresponding rendered file.

Rendered file bytes are authoritative for writes. The target file bytes after a
successful write must exactly match the rendered input bytes.

## File, Path, And Runtime Safety Contracts

### Target Paths

Every action `path` must be a normalized repository-relative path. Apply rejects:

- absolute paths;
- empty paths;
- `..` escapes;
- paths that resolve outside `--repo`;
- target path collisions caused by normalization;
- symlink or non-regular-file target states where writing would be unsafe.

### Rendered Paths

For a write-eligible action, the rendered source is:

```text
<rendered>/<action.path>
```

The rendered source must resolve inside `--rendered` and must be a regular file.
Missing rendered files block the action; unsafe rendered paths fail the command.

### Create Actions

For `create`, the target path must not exist at runtime. If it exists as any
filesystem entry, the action is blocked with a runtime conflict reason and no
write occurs.

### Update Actions

For `update`, the target path must exist as a regular file. The apply step must
check the current target state immediately before writing.

If the plan contains `current_checksum`, `manifest_checksum`, or both, the
current target checksum must match the safe checksum from the plan. When both are
present, both must match if they differ; when they are equal, matching that value
is sufficient. If the current checksum does not match, the action is blocked and
the target is preserved.

This feature uses checksum evidence only to preserve the planning safety
decision at runtime. It does not write the final manifest.

### Directories And Atomic Writes

Parent directories may be created only for actions that are authorized to write
in `apply` mode. They must not be created for `dry-run`, `conflict`, `skip`,
`generator`, blocked, or invalid actions.

Writes should be atomic when practical: write to a temporary file in the target
directory and then rename into place. Temporary files must not escape the target
directory and should be cleaned up on failure when practical.

## Apply Report Contract

With `--json`, stdout must contain one deterministic JSON document with at
least:

```json
{
  "mode": "dry-run | apply",
  "plan_mode": "install",
  "provider": "opencode",
  "repo": "string",
  "rendered": "string",
  "applied": [],
  "blocked": [],
  "skipped": [],
  "summary": {
    "applied": 0,
    "blocked": 0,
    "skipped": 0,
    "would_apply": 0
  },
  "warnings": []
}
```

`applied` entries include paths actually written in `apply` mode. In `dry-run`,
write-eligible actions should be represented as `would_apply` entries or as
entries in a deterministic equivalent field, and the summary must make clear that
no files were written.

`blocked` entries include unsafe or unavailable write attempts, such as runtime
existing target for `create`, checksum drift for `update`, missing rendered file,
or unsafe path.

`skipped` entries include plan actions that are intentionally never written by
this feature, such as `conflict`, `skip`, and `generator` actions.

The implementer may add fields, but the report must stay deterministic and must
not hide blocked paths or reasons.

## Non-Destructive And Failure Behavior

- `dry-run` performs no target-repository mutation.
- `apply` writes only authorized `create`/`update` actions that pass runtime
  safety checks.
- Existing unmanaged files are never overwritten.
- User-modified managed files are preserved when checksum drift is detected.
- `conflict`, `skip`, and `generator` actions never write.
- Missing rendered files do not cause fallback rendering or writes from
  templates.
- No `--force` or implicit overwrite path exists.
- Unsafe paths and symlink hazards are rejected or blocked before writing.
- Target bytes after a successful write exactly equal rendered bytes.

## Implementation Constraints And Required Skills

- Use ESM JavaScript (`.mjs`).
- Prefer Node built-ins and avoid dependencies unless separately approved.
- Keep the CLI executable through `node scripts/apply-harness.mjs`.
- Keep JSON output deterministic.
- Use exact file bytes for checksum checks and byte-for-byte writes.
- Preserve plan/render/apply separation.
- Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Helper module names and decomposition.
- Whether file-state, checksum, and path-safety helpers are shared or local.
- The exact temporary filename strategy for atomic writes.
- The exact human-readable summary when `--json` is omitted.
- The exact test organization and whether tests invoke `plan-install.mjs` and
  `render-templates.mjs` or construct equivalent plan/rendered fixtures.

These decisions are delegated because alternatives cannot change the specified
observable outcome when CLI behavior, safe write eligibility, dry-run behavior,
path safety, report contents, and non-destructive guarantees are preserved.

## Repository Knowledge Impact

This feature records a feature-specific apply contract and links the existing
pending backlog entry to it. It should not require durable changes to
architecture, conventions, verification policy, or checkpoints during spec
creation.

Implementation may reveal that durable docs need additional apply-specific
guidance. If so, the leader should route that through the repository-steward gate
after implementation rather than expanding this feature silently.

## Acceptance Criteria

1. `scripts/apply-harness.mjs` exists and accepts `--repo`, `--plan`,
   `--rendered`, `--mode`, and `--json`.
2. `--mode dry-run` performs no target-repository mutation and reports actions
   that would be written, skipped, or blocked.
3. `--mode apply` writes rendered bytes for safe `create` actions only when the
   target path still does not exist.
4. `--mode apply` writes rendered bytes for safe `update` actions only when the
   target path is still a regular file and current checksum evidence still
   matches the safe plan checksum.
5. Written target bytes exactly match the corresponding rendered file bytes.
6. `conflict`, `skip`, and `generator` actions never write target files.
7. Runtime drift between plan/render and apply blocks the affected action and
   preserves the target file.
8. Unsafe target paths, unsafe rendered paths, and symlink or non-regular target
   hazards are rejected or blocked before writing.
9. Parent directories are created only for authorized `apply` writes.
10. No `--force`, merge, unmanaged adoption, manifest writing, or install-report
    generation is added.
11. JSON report output is deterministic and includes applied, blocked, skipped,
    summary, and warnings information.
12. Feature 6's existing entry in `feature_list.json` links to this spec.

## Verification

Minimum implementation verification:

```bash
node --check scripts/apply-harness.mjs
```

Run `node --check` for any new or changed `.mjs` helper files.

Apply verification must cover:

- `dry-run` against a disposable repository with no tree mutation.
- `apply` of at least one `create` action whose target does not exist.
- `apply` of at least one safe `update` action whose current checksum matches
  plan safety evidence.
- Exact byte equality between rendered files and written target files.
- `conflict` and `skip` actions preserving existing target files.
- `generator` actions preserving/not creating manifest and install-report files.
- Runtime drift: target appears before a `create`, or target checksum changes
  before an `update`, causing a blocked action with preserved file.
- Rejection or blocking of unsafe paths and symlink/non-regular-file hazards.
- Deterministic JSON report ordering for repeated equivalent runs.

Tests must use disposable repositories or temporary directories and must not
mutate source fixtures or this live repository as a target.

## Risks And Unknowns

- Feature 7 will define final manifest/checksum persistence, so this feature must
  avoid writing a partial manifest contract.
- Generator-backed manifest and install-report actions remain unapplied until a
  future feature handles them.
- Some planned actions may remain `skip/template_unavailable`, especially
  `progress/archive/.gitkeep` until a template or generator source exists.
- Future apply/report fields may be added, but they must not weaken dry-run,
  runtime safety checks, or non-destructive behavior.
