# Feature 4: Implement Deterministic Installation Planning

## Intent And User Outcome

Implement a deterministic, read-only installation planner that turns target
repository evidence and selected configuration into an explicit list of safe
installation actions before any harness files are rendered or applied.

The user outcome is a machine-readable plan that answers what the installer
would create, update, skip, or block as a conflict. Users and later CLI stages
can review the plan before any target-repository mutation occurs.

## Approved Assumptions

1. This spec applies to the existing pending feature `4 / implement_install_plan`;
   no new feature id or duplicate feature name is created.
2. The feature needs a long-form spec because it defines CLI behavior, JSON file
   contracts, non-destructive safety, manifest ownership checks, and integration
   points for future render/apply/manifest features.
3. `plan-install.mjs` is read-only by default. It does not modify the target
   repository unless the user explicitly passes `--out <path>` to write the plan
   document.
4. The CLI accepts `--repo <path>`, `--provider <provider>`, `--variant <variant>`,
   `--json`, and optional `--out <path>`. For the MVP, the only supported
   provider is `opencode`.
5. The planner may reuse the existing inspection logic or recompute equivalent
   facts internally, provided the observable plan is deterministic and
   conservative.
6. The plan JSON is the primary contract and includes at least `mode`,
   `provider`, `variant`, `repo_type`, `use_feature_list`, `actions`, `summary`,
   `unknowns`, and `warnings`.
7. Each action has a `type` of `create`, `update`, `skip`, or `conflict`, a
   repository-relative `path`, and, when applicable, `template`, `reason`, and
   enough metadata for a future apply feature to act without recalculating the
   planning decision.
8. For initial installation, a required target path that does not exist is
   classified as `create`. A required target path that already exists and is not
   managed by the harness manifest is classified as `conflict`, not `update`.
9. If `.agent-harness/manifest.json` exists, the planner may classify manifested
   files as `update` only when ownership is verifiable and the current file
   checksum matches the manifest checksum. Otherwise the action is `conflict`.
10. `feature_list.json` and `CHECKPOINTS.md` are required base harness files and
    use the same ownership/checksum safety rules as all other managed files.
11. Planning coverage must include backend, frontend, and generic repository
    shapes. Tests may use fixtures or minimal temporary repositories if durable
    fixture repositories do not exist yet.
12. Invalid CLI usage, unsupported providers, unsafe output paths, malformed
    manifests, and paths outside the selected repository fail clearly with a
    non-zero exit and without modifying harness target files.
13. Rendering templates, applying changes, writing the final manifest, validating
    an installed harness, and supporting providers other than OpenCode are out of
    scope.
14. The implementer may decide only outcome-equivalent internals such as helper
    names, module decomposition, whether to share logic with inspection, and test
    organization.

## Scope

This feature covers:

- Creating `scripts/plan-install.mjs`.
- Optionally creating helper modules under `scripts/lib/` when useful for
  deterministic planning, file-state checks, manifest reads, path safety, or
  checksum calculation.
- Supporting the CLI forms:

  ```bash
  node scripts/plan-install.mjs --repo <path> --provider opencode --variant auto
  node scripts/plan-install.mjs --repo <path> --provider opencode --variant auto --json
  node scripts/plan-install.mjs --repo <path> --provider opencode --variant auto --out <path>
  ```

- Producing deterministic installation-plan JSON.
- Classifying every planned harness output path as `create`, `update`, `skip`, or
  `conflict`.
- Treating existing unmanaged files as conflicts rather than adopting or
  overwriting them.
- Reading `.agent-harness/manifest.json` when present to determine whether a
  file is managed and whether its current checksum still matches the recorded
  checksum.
- Planning the provider-independent base harness files that every generated
  harness requires:

  ```text
  AGENTS.md
  feature_list.json
  CHECKPOINTS.md
  docs/architecture.md
  docs/conventions.md
  docs/verification.md
  progress/current.md
  progress/history.md
  progress/archive/.gitkeep
  .agent-harness/manifest.json
  .agent-harness/install-report.md
  ```

- Including OpenCode provider-specific planned paths only when corresponding
  provider templates exist in the repository at implementation time. Missing
  provider templates must not be invented as target paths.

## Out Of Scope

This feature does not:

- Render template content.
- Apply planned actions to final target paths.
- Create or update the final `.agent-harness/manifest.json` as an installation
  result.
- Validate a completed harness installation.
- Implement `apply-harness.mjs`, `render-templates.mjs`, `update-harness.mjs`, or
  `validate-harness.mjs`.
- Support provider adapters beyond OpenCode.
- Generate provider templates that do not already exist.
- Ask interactive questions or resolve unknown user decisions.
- Adopt existing unmanaged files into manifest ownership.

## CLI Contract

### Command

```bash
node scripts/plan-install.mjs --repo <path> --provider opencode --variant auto [--json] [--out <path>]
```

`--repo <path>` is required and identifies the target repository.

`--provider <provider>` is required. For this feature, `opencode` is the only
supported provider value. Unsupported providers must fail with a clear error and
non-zero exit.

`--variant <variant>` is required. The accepted MVP value is `auto`. The planner
may preserve `auto` in the plan while deriving `repo_type` from inspection
signals. If additional variants already exist by implementation time, they must
not change the required `auto` behavior.

`--json` requests deterministic machine-readable output on stdout. Without
`--json`, the CLI may print a concise human-readable summary, but it must expose
conflict paths and reasons. The plan file written by `--out` is always JSON.

`--out <path>` explicitly authorizes writing the plan JSON. Without `--out`, the
planner must not write files or directories in the target repository.

### Output Path Safety

When `--out` is provided:

- The path may be inside the target repository or outside it.
- Parent directories may be created only for the explicit `--out` plan path.
- The output path must resolve to the requested file location after normal path
  resolution and must not be a directory.
- If `--out` is inside the target repository, the only allowed mutation is that
  plan file and any parent directories needed solely for that path.
- The planner must not create, render, or modify any planned harness target file
  while writing the plan.

### Exit Behavior

- Exit `0` when planning completes, even if the plan contains `conflict`,
  `skip`, `unknowns`, or `warnings` entries. A completed plan with conflicts is
  still a successful planning result.
- Exit non-zero for invalid CLI usage, missing required arguments, nonexistent
  or non-directory `--repo`, unsupported provider, unsupported variant, unsafe
  paths, unreadable required local template inventory, malformed manifest JSON,
  invalid manifest checksum entries needed for ownership decisions, or inability
  to write the explicitly requested `--out` file.
- A non-zero exit must not modify target harness files.

## Plan JSON Contract

When `--json` is provided or `--out` is used, the plan JSON must be valid,
stable, and deterministic. Object fields should use stable ordering, and arrays
that list paths, warnings, unknowns, or actions must be ordered deterministically.

The plan includes at least these top-level fields:

```json
{
  "mode": "install",
  "provider": "opencode",
  "variant": "auto",
  "repo_type": "backend | frontend | fullstack | generic",
  "project_name": "string",
  "package_manager": "pnpm | npm | yarn | bun | none",
  "use_feature_list": true,
  "actions": [],
  "summary": {
    "create": 0,
    "update": 0,
    "skip": 0,
    "conflict": 0
  },
  "unknowns": [],
  "warnings": []
}
```

Implementers may add extra fields when useful, but future render/apply features
must be able to rely on the fields above.

### Action Contract

Each entry in `actions` must include:

```json
{
  "type": "create | update | skip | conflict",
  "path": "repo-relative/path"
}
```

When applicable, actions should also include:

```json
{
  "template": "templates/base/AGENTS.md.tmpl",
  "reason": "missing_target | exists_unmanaged | managed_checksum_match | managed_checksum_mismatch | already_current | template_unavailable",
  "managed": true,
  "current_checksum": "sha256:...",
  "manifest_checksum": "sha256:..."
}
```

The exact optional metadata names may be extended, but the required fields,
action types, target paths, and non-destructive meanings must remain stable.

### Action Types

`create` means the target path does not exist and the installer could create it
from the referenced template or generated artifact in a later apply step.

`update` means the target path exists, is recorded as managed in the manifest,
and the current file checksum matches the manifest checksum. Future apply logic
may replace it only after rendering and apply authorization.

`skip` means no write is needed or possible for a safe, non-conflicting reason.
Examples include a planned provider template that is not available yet, or an
already-current managed artifact when enough rendered/checksum evidence exists to
prove it. This feature must not use `skip` to hide unmanaged existing files that
would otherwise be overwritten.

`conflict` means a later apply step must not write that target path without a
separate user decision. Existing unmanaged files and managed files with checksum
mismatches are conflicts.

## Planning Decisions

### Required Base Files

The planner must include the required base harness paths listed in Scope. These
paths come from the current product contract and the provider-independent
template set. `feature_list.json` and `CHECKPOINTS.md` are required and must not
be treated as optional feature-tracking files.

If a required base output has a template available under `templates/base/`, the
action should reference that template. For required generated artifacts whose
template is not yet present, the action may still classify the target path but
must include a warning or `skip`/`conflict` reason that makes the missing source
explicit rather than inventing content.

### Provider Files

OpenCode provider output paths are planned only from provider templates that
exist by implementation time, expected under:

```text
templates/providers/opencode/agents/
```

If no provider templates exist yet, planning still succeeds for base files and
includes a warning or explicit skipped provider section. The planner must not
invent `.opencode/agents/*.md` target paths without matching templates or a
durable contract already present in the repository.

### Repository Type And Variant

For `--variant auto`, the planner derives `repo_type` from existing inspection
signals. It may call or share logic with `scripts/inspect-repo.mjs`, or it may
use equivalent helper modules. Conservative detection is required:

- Sparse or ambiguous evidence remains `generic`.
- Missing commands remain `null` or equivalent unknown fields.
- Architecture, package commands, provider files, and project conventions are
  not invented.

### Manifest Ownership And Checksums

If `.agent-harness/manifest.json` does not exist, existing target files are
unmanaged. Required paths that already exist are `conflict`.

If `.agent-harness/manifest.json` exists, the planner must parse it before using
it for ownership decisions. A malformed manifest is a planning error because
safe update decisions cannot be made reliably.

For a target path listed in the manifest:

1. Calculate the current checksum from exact current file bytes.
2. Compare it to the checksum recorded in the manifest for that path.
3. If the checksum matches, classify the path as `update` or `skip` depending on
   whether the planner has enough information to determine a change is needed.
4. If the checksum differs, classify the path as `conflict` with a checksum
   mismatch reason.

This feature does not write the final manifest. It only reads manifest ownership
information to make safe planning decisions.

## Non-Destructive And Failure Behavior

- Planning must not overwrite files.
- Planning must not adopt unmanaged files.
- Planning must not normalize, format, or rewrite existing target files.
- Planning must not create target harness directories such as `docs/`,
  `progress/`, `.opencode/`, or `.agent-harness/` unless they are parents of the
  explicitly requested `--out` path.
- All target paths in the plan must be repository-relative, normalized, and must
  not escape the target repository.
- Conflicts must include exact paths and reasons.
- Unknowns and warnings must be explicit rather than silently defaulted when they
  could affect user expectations.
- Failure before or during planning must leave the target repository unchanged
  except for an explicitly requested `--out` write that completed successfully.

## Implementation Constraints And Required Skills

- Use ESM JavaScript (`.mjs`).
- Prefer Node built-ins and avoid dependencies unless separately approved.
- Keep the CLI executable through `node scripts/plan-install.mjs`.
- Keep JSON output deterministic and parseable.
- Use exact file bytes for checksum calculations.
- Preserve provider boundaries: base files are provider-independent; OpenCode
  paths are provider-specific.
- Preserve the required DatosChile-style generated harness flow while avoiding
  DatosChile-specific target content.
- Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Helper module names and file decomposition.
- Whether planning imports shared inspection helpers or recomputes equivalent
  conservative facts.
- The exact internal checksum helper implementation, as long as it uses exact
  current bytes and stable `sha256:` formatting where checksums are reported.
- The exact internal representation of template inventory before it becomes plan
  JSON.
- The exact organization of tests, fixtures, and temporary repositories.
- Human-readable formatting when `--json` is omitted.

These decisions are delegated because alternatives cannot change the specified
observable outcome when the CLI contract, JSON fields, path classifications,
manifest/checksum safety, and non-destructive behavior are preserved.

## Repository Knowledge Impact

This feature creates a feature-specific long-form contract for installation
planning and links the existing pending backlog entry to it. It does not require
changes to durable architecture, conventions, verification policy, checkpoints,
or the product contract during spec creation.

Implementation may reveal that durable docs need additional planning-specific
guidance. If so, that decision should be handled by the leader and
repository-steward gate after implementation, not by silently expanding this
feature beyond its planning scope.

## Acceptance Criteria

1. `scripts/plan-install.mjs` exists and accepts `--repo`, `--provider`,
   `--variant`, `--json`, and optional `--out`.
2. `plan-install.mjs` produces valid deterministic JSON actions with the required
   top-level plan fields.
3. Planning classifies target paths only as `create`, `update`, `skip`, or
   `conflict`.
4. Existing unmanaged files are reported as `conflict`, not adopted or updated.
5. Managed files are eligible for `update` only when manifest ownership is
   present and the current checksum matches the manifest checksum.
6. Managed files with checksum mismatches are reported as `conflict` and
   preserved.
7. `feature_list.json` and `CHECKPOINTS.md` are planned as required base harness
   files with the same ownership/checksum rules as other managed files.
8. Planning mutates nothing unless `--out` is explicitly provided.
9. With `--out`, the only allowed mutation is the requested plan file and parent
   directories needed solely for that file.
10. Unsupported providers fail clearly with non-zero exit and no target harness
    mutation.
11. Backend, frontend, and generic planning behavior is covered using fixtures or
    minimal temporary repositories.
12. The existing feature 4 entry in `feature_list.json` links to this spec.

## Verification

Minimum implementation verification:

```bash
node --check scripts/plan-install.mjs
```

Run `node --check` for any new or changed `.mjs` helper files.

Planning verification must cover:

- A backend-shaped repository.
- A frontend-shaped repository.
- A generic or sparse repository.
- A repository with missing required harness files producing `create` actions.
- A repository with an existing unmanaged required file producing `conflict`.
- A repository with a manifest-managed file whose current checksum matches.
- A repository with a manifest-managed file whose current checksum differs.
- A run without `--out` that leaves the target tree unchanged.
- A run with `--out` that writes only the requested plan file.
- Valid parseable JSON and deterministic action ordering.

When durable fixtures do not yet exist, tests may create minimal temporary
repositories as long as source fixtures and the live repository are not mutated.

## Risks And Unknowns

- Provider templates may not exist yet when this feature is implemented. The
  planner must handle that explicitly instead of inventing provider target files.
- Manifest schema may not exist yet. The planner still needs enough conservative
  manifest parsing to avoid unsafe ownership claims.
- Later rendering and apply features may add plan fields, but they must preserve
  the stable fields and non-destructive meanings defined here.
- The exact distinction between `update` and `skip` for already-current files may
  become richer after rendering exists; until then, safety is more important than
  minimizing planned actions.
