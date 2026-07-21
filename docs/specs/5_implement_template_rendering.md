# Feature 5: Implement Deterministic Template Rendering

## Intent And User Outcome

Implement a deterministic template renderer that consumes an installation plan and
materializes the selected template-backed harness files into an explicit output
directory. Users and later apply steps should receive rendered candidate files
without mutating the final target paths in the repository being installed.

The renderer is the bridge between safe planning and conservative apply: it
turns `create`/`update` actions with templates into bytes that can be inspected,
tested, checksummed, and later applied by a separate feature.

## Approved Assumptions

1. This spec applies to the existing pending feature
   `5 / implement_template_rendering`; no new feature id or duplicate feature
   name is created.
2. The feature needs a long-form spec because it defines CLI behavior, rendered
   file contracts, placeholder handling, path safety, non-destructive behavior,
   and integration with planning, apply, and manifest features.
3. `render-templates.mjs` accepts `--repo <path>`, `--plan <path>`,
   `--out <path>`, and `--json`. `--out` is required so rendering never
   accidentally writes to final target paths.
4. The renderer consumes JSON produced by `plan-install.mjs`; it renders only
   `create` or `update` actions that have a `template` field, and it does not
   recalculate safety decisions such as `conflict`, `skip`, ownership, or
   checksums.
5. `conflict` and `skip` actions never produce rendered files. They are reported
   as not rendered with their existing reason.
6. Actions with `generator`, such as `.agent-harness/manifest.json` or
   `.agent-harness/install-report.md`, are outside rendering for now. The
   renderer reports them as not rendered with an explicit reason for future
   features to handle.
7. Template paths are resolved relative to this package, for example
   `templates/base/AGENTS.md.tmpl`. Absolute template paths, paths that escape
   the package, and paths outside approved template directories are rejected.
8. Rendered files are written under `--out` while preserving the action's final
   relative path. For example, `--out /tmp/rendered` and `AGENTS.md` writes
   `/tmp/rendered/AGENTS.md`. The renderer never writes to final target paths in
   the target repository.
9. Placeholder values come primarily from the plan, including `project_name`,
   `repo_type`, `provider`, `package_manager`, and compatible known fields. The
   renderer does not invent missing architecture, commands, or provider files.
10. Required placeholders from `templates/PLACEHOLDER_CONTRACT.md` must resolve.
    If a required placeholder is missing, or if any `{{variable_name}}` remains
    unresolved in rendered output, the command fails clearly with non-zero exit.
11. Unknown values may be represented with explicit deterministic placeholders
    such as `Unknown` or `null` only when that satisfies the required template
    variable without inventing facts.
12. Output is deterministic: the same plan, templates, and clean output directory
    produce the same bytes and same report JSON.
13. If `--out` already contains a file for a render target, the renderer must not
    overwrite it silently. It fails or blocks that render path unless a future
    approved feature adds an explicit cleanup/overwrite mode; this feature does
    not add that option.
14. Verification covers representative backend, frontend, and generic renders
    using plans and temporary repositories; confirms rendered `feature_list.json`
    parses as JSON; and confirms no unresolved placeholders remain.
15. Applying files to the target repository, writing the final manifest,
    calculating installed checksums, validating an installed harness, creating
    OpenCode provider templates, and merge/update behavior are out of scope.

## Scope

This feature covers:

- Creating `scripts/render-templates.mjs`.
- Optionally creating `scripts/lib/template-engine.mjs` or equivalent helper
  modules for placeholder parsing, value resolution, and deterministic writes.
- Reading a plan JSON file from `--plan`.
- Validating the plan enough to render safely.
- Rendering only actions with:
  - `type: "create"` or `type: "update"`; and
  - a package-relative `template` path.
- Writing rendered files under the explicit `--out` directory using each
  rendered action's repository-relative `path`.
- Producing deterministic machine-readable output with `--json`.
- Reporting skipped, conflicted, generator-backed, and otherwise non-rendered
  actions without writing files for them.
- Validating required placeholders and rejecting unresolved placeholders.
- Testing backend, frontend, and generic render scenarios with disposable
  repositories or temporary plans.

## Out Of Scope

This feature does not:

- Apply rendered files to the target repository.
- Write final target paths such as `AGENTS.md`, `feature_list.json`, or
  `docs/architecture.md` inside the target repository.
- Create, update, or checksum the final `.agent-harness/manifest.json`.
- Render generator-backed artifacts such as the manifest or install report.
- Implement `apply-harness.mjs`, `update-harness.mjs`, or
  `validate-harness.mjs`.
- Create OpenCode provider templates or provider adapters.
- Merge user modifications.
- Reclassify plan actions, claim ownership, or make overwrite-safety decisions.
- Add an overwrite or clean option for existing files in `--out`.

## CLI Contract

### Command

```bash
node scripts/render-templates.mjs --repo <path> --plan <path> --out <path> [--json]
```

`--repo <path>` is required. It identifies the target repository context and is
used to validate that final target paths are not mutated. The renderer may read
repository evidence if needed for compatible placeholder defaults, but the plan
remains the primary input.

`--plan <path>` is required and must point to a readable plan JSON file produced
by the planning stage or an equivalent test fixture that satisfies the same
contract.

`--out <path>` is required. It is the only location where rendered files may be
written. The renderer may create `--out` and parent directories needed for
rendered output. It must not write to final target paths in `--repo`.

`--json` requests deterministic machine-readable output on stdout. Without
`--json`, the CLI may print a concise human-readable summary, but it must expose
rendered paths, non-rendered paths, and clear error messages.

### Exit Behavior

- Exit `0` when rendering completes successfully, even if some actions were not
  renderable because they were `conflict`, `skip`, or `generator` actions.
- Exit non-zero for invalid CLI usage, missing required arguments, unreadable or
  invalid plan JSON, unsafe paths, unreadable templates, missing required
  placeholders, unresolved placeholders, or attempted overwrite of an existing
  output file.
- On non-zero exit, the renderer must not modify final target paths. Partial
  files under `--out` should be avoided where practical; if any were written
  before failure, they are confined to `--out` and the error must be clear.

## File And Path Contracts

### Rendered Output Layout

For each renderable action:

```json
{
  "type": "create",
  "path": "docs/architecture.md",
  "template": "templates/base/docs/architecture.md.tmpl"
}
```

the renderer writes:

```text
<out>/docs/architecture.md
```

The action `path` must be repository-relative. Absolute paths, parent-directory
escapes, empty paths, and paths that resolve outside `--out` are rejected.

### Template Source Safety

Template paths must be package-relative and resolve inside approved template
roots, currently:

```text
templates/base/
templates/providers/
```

The renderer must reject absolute template paths, `..` escapes, paths outside
the package, and paths outside approved template roots.

### Existing Output Files

If a rendered output path already exists as a file, directory, symlink, or other
filesystem entry, the renderer must not overwrite it silently. This feature
requires failure or explicit blocked reporting for that path. No `--force`,
`--clean`, or overwrite option is added.

## Placeholder Contract

The placeholder syntax is the existing template contract:

```text
{{variable_name}}
```

The required placeholders from `templates/PLACEHOLDER_CONTRACT.md` are:

```text
project_name
repo_type
ai_provider
package_manager
lint_command
build_command
test_command
code_nav_supported_languages
```

The renderer must provide deterministic values for all required placeholders.
Primary values come from the plan:

- `project_name` from `plan.project_name`.
- `repo_type` from `plan.repo_type`.
- `ai_provider` from `plan.provider`.
- `package_manager` from `plan.package_manager`.

For command placeholders and code-navigation support, the renderer may use plan
fields when present. If they are absent, it must use explicit non-invented
fallbacks such as `null`, `Unknown`, or a documented conservative value. These
fallbacks must be deterministic and must not imply that missing commands or
architecture were detected.

If a template references an undocumented placeholder, the render fails unless the
renderer has a deterministic value for that placeholder from the plan or an
approved compatibility mapping. After substitution, no `{{...}}` placeholders may
remain in any rendered file.

## Plan Integration Contract

The renderer consumes the plan as an input contract. It does not rerun planning
or alter action safety decisions.

Renderable actions:

- `type: "create"` with `template`.
- `type: "update"` with `template`.

Non-rendered actions:

- `type: "conflict"` — report as not rendered with the plan reason.
- `type: "skip"` — report as not rendered with the plan reason.
- actions with `generator` — report as not rendered with reason such as
  `generator_not_rendered`.
- actions without `template` — report as not rendered unless they are invalid in
  a way that must fail the whole command.

The renderer may validate that `plan.mode`, `plan.provider`, `plan.variant`, and
`plan.actions` exist with expected types, but it must not require unrelated
future fields that are not needed for rendering.

## Render Report Contract

When `--json` is used, stdout must contain one deterministic JSON document with
at least:

```json
{
  "mode": "render",
  "plan_mode": "install",
  "provider": "opencode",
  "variant": "auto",
  "repo_type": "backend",
  "out": "string",
  "rendered": [],
  "not_rendered": [],
  "summary": {
    "rendered": 0,
    "not_rendered": 0
  },
  "warnings": []
}
```

Each `rendered` entry should include at least:

```json
{
  "path": "AGENTS.md",
  "template": "templates/base/AGENTS.md.tmpl",
  "output": "<out>/AGENTS.md"
}
```

Each `not_rendered` entry should include at least:

```json
{
  "path": ".agent-harness/manifest.json",
  "reason": "generator_not_rendered"
}
```

Additional fields are allowed when useful, but the required structure and
deterministic ordering must remain stable.

## Non-Destructive And Failure Behavior

- Rendering must not write to final target paths in `--repo`.
- Rendering must not apply files, update manifests, calculate installed
  checksums, or mark files as managed.
- Rendering must not overwrite existing files in `--out` silently.
- Rendering must reject unsafe output paths and unsafe template paths.
- Missing or unresolved placeholders fail clearly with path and placeholder
  details.
- Missing repository evidence must become explicit fallback text or failure, not
  invented architecture, commands, provider files, or project decisions.
- Provider-specific files render only when the plan references existing provider
  templates; this feature does not create provider template content.

## Implementation Constraints And Required Skills

- Use ESM JavaScript (`.mjs`).
- Prefer Node built-ins and avoid dependencies unless separately approved.
- Keep the CLI executable through `node scripts/render-templates.mjs`.
- Keep output deterministic.
- Use the documented `{{variable_name}}` placeholder syntax.
- Preserve base/provider template boundaries.
- Preserve the required DatosChile-style generated harness flow without adding
  DatosChile-specific target content.
- Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Helper module names and decomposition.
- Whether placeholder logic lives in `scripts/render-templates.mjs` or a helper
  such as `scripts/lib/template-engine.mjs`.
- The exact implementation of deterministic replacement and unresolved
  placeholder detection.
- The exact human-readable summary when `--json` is omitted.
- The exact test organization and whether tests create plans directly or invoke
  `plan-install.mjs` first.

These decisions are delegated because alternatives cannot change the specified
observable outcome when CLI behavior, rendered bytes, path safety, placeholder
failure behavior, and report contracts are preserved.

## Repository Knowledge Impact

This feature records a feature-specific long-form rendering contract and links
the existing pending backlog entry to it. It should not require durable changes
to architecture, conventions, verification policy, or checkpoints during spec
creation.

Implementation may reveal that durable docs need additional rendering-specific
guidance. If so, the leader should route that through the repository-steward gate
after implementation rather than expanding this feature silently.

## Acceptance Criteria

1. `scripts/render-templates.mjs` exists and accepts `--repo`, `--plan`,
   `--out`, and `--json`.
2. `--out` is required, and rendered files are written only under that explicit
   output directory.
3. The renderer consumes the plan JSON and renders only `create`/`update` actions
   with safe package-relative `template` paths.
4. `conflict`, `skip`, generator-backed, and non-template actions do not write
   rendered files and are reported as not rendered.
5. Required unresolved placeholders fail clearly with non-zero exit.
6. Rendered output contains no unresolved `{{...}}` placeholders.
7. Rendered output is deterministic for the same plan and templates.
8. Rendering does not modify final target paths in the target repository.
9. Existing files under `--out` are not overwritten silently.
10. Unsafe template paths and unsafe output paths are rejected.
11. Backend, frontend, and generic representative renders are covered by tests or
    verification.
12. Rendered `feature_list.json` parses as valid JSON.
13. The existing feature 5 entry in `feature_list.json` links to this spec.

## Verification

Minimum implementation verification:

```bash
node --check scripts/render-templates.mjs
```

Run `node --check` for any new or changed `.mjs` helper files.

Rendering verification must cover:

- A backend-shaped plan render.
- A frontend-shaped plan render.
- A generic or sparse plan render.
- A render where `feature_list.json` is produced and parses as JSON.
- A render where no output file contains unresolved `{{...}}` placeholders.
- A missing required placeholder failure with a clear non-zero result.
- A run proving final target paths under `--repo` are unchanged.
- A run proving existing files under `--out` are not silently overwritten.
- Deterministic bytes and deterministic JSON report for repeated equivalent
  renders into clean output directories.

When durable fixtures do not yet exist, tests may create minimal temporary
repositories and plans, provided source fixtures and the live repository are not
mutated.

## Risks And Unknowns

- Some plan actions are generator-backed and cannot be rendered by templates yet;
  they must remain explicitly not rendered until apply/manifest features handle
  them.
- OpenCode provider templates may not exist yet, so provider rendering may be
  absent in this feature.
- `progress/archive/.gitkeep` may be planned as `skip/template_unavailable` until
  a template or generator source exists.
- Future apply and manifest features may add report fields, but they must not
  require this renderer to mutate final target paths or make safety decisions.
