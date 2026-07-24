# Verification

Verification is feature-specific. Do not require commands that the
repository does not support yet.

## Always

```bash
node .agents/scripts/refresh-skill-registry.mjs
```

- Confirm `git diff --check` passes.
- Confirm changed JSON parses.
- Confirm changed Markdown has no broken local paths introduced by the
  feature.
- Confirm no absolute developer-machine paths or obvious secrets were
  added to public-root or distributable package artifacts.
- Confirm the feature acceptance criteria.

## Public Repository Boundary

- Confirm active root docs still distinguish the repository root from the
  installable package root `skills/agent-harness-kit/`.
- Confirm `.gitignore` excludes local/generated/private artifacts while
  preserving intended public source artifacts such as `skills/`,
  `.github/`, `docs/`, and package resources under
  `skills/agent-harness-kit/`.
- Confirm `progress/archive/` is placeholder-only and local progress
  reports or regenerated local registry artifacts are ignored or
  otherwise kept out of publication intent.
- Confirm public-ready root artifacts (`README.md`, community files,
  workflow files, `.opencode/`, `opencode.json`) contain no obvious
  secrets or developer-machine paths.
- Confirm GitHub Actions validation workflows run safe local checks only,
  do not publish/deploy/release or require secrets, and validate
  `skills/agent-harness-kit/` rather than an obsolete repository-root
  package path.

## JavaScript Scripts

For every changed `.mjs` file:

```bash
node --check <file>
```

Run the script against a fixture or temporary repository using its
read-only/dry-run mode first. For writing behavior, verify outputs in a
disposable copy.

For install/update lifecycle changes:

- Run the standard orchestrated flow in dry-run before apply.
- Verify required preflight conflicts abort before mutation.
- Verify status and exit behavior stays exact:
  - `0`: complete, or partial only when already authorized.
  - `1`: usage or operational failure.
  - `2`: invalid installed harness / invalid post-validation.
  - `3`: unauthorized partial result.
- Verify cleanup removes only the owned system-temporary workspace and
  reports the exact path when cleanup fails.

For provider model-discovery or assignment changes:

- Confirm provider discovery success returns deterministic available
  models without mutating the target repository.
- Confirm unavailable or unparseable provider discovery returns a
  deterministic unavailable result with warnings and still allows the
  install flow to continue through manual assignment or provider
  defaults.
- Confirm invalid approved-assignment inputs fail before any
  target-repository mutation.

For semantic-navigation guidance changes:

- Search for retired helper names such as `code-nav` and confirm any
  remaining mentions are historical, archived, or feature-spec
  discussion rather than active required guidance.
- Confirm removed helper paths no longer exist.
- When OpenCode LSP guidance changes, confirm it still treats LSP as
  optional, starts with `https://opencode.ai/docs/lsp` as an initial
  official reference, requires verification of current official docs
  before configuring or activating LSP, falls back to searching for
  current official docs when the known link is stale or unavailable, and
  continues without blocking when docs cannot be verified.

## JSON And Schemas

- Parse JSON files with Node.
- When `feature_list.json` is part of the changed contract, confirm it is
  required, valid JSON, and allows at most one `in_progress` feature.
- When installation configuration changes, validate representative valid
  and invalid approved-configuration examples, including all five command
  states, explicit `provider_default` or `per_agent` model-policy
  shapes, and any required approved `architecture_context` shape.
- For architecture-context changes, validate a representative approved
  context with populated lists and one with explicit unknowns only.
- Reject missing or false architecture approval, empty summary, missing
  required lists, invalid list members, all-empty lists, unknown keys,
  and unsupported architecture-mode fields before target mutation.
- Verify new-install and replacement planning block with no executable
  actions when required architecture context is missing or malformed, and
  verify legacy installed version-1 configuration can still update
  without replacement when `architecture_context` is absent.
- When manifest schema or manifest-writing behavior changes for
  provider-scoped agent model assignment, confirm the stored assignment
  keeps only selected approved values needed for later rendering and
  excludes raw discovery output and unapproved proposals.
- When manifest ownership changes, confirm version 2 records approved
  configuration, `managed_static`/`seeded_mutable` ownership, and the
  expected required artifact set.
- For legacy-manifest migration changes, verify known mutable paths
  migrate without overwriting current target bytes and that missing model
  approval blocks completion.
- Validate representative valid and invalid examples when a schema
  changes.
- Confirm deterministic ordering where the contract requires it.

## Templates

- Render representative backend, frontend, fullstack, and generic
  configurations when those variants exist.
- When OpenCode provider-agent templates change, render representative
  agents and verify their file-agent frontmatter against current
  official OpenCode documentation/schema or an equivalent local
  validator before relying on provider-defined fields.
- For OpenCode agent model-assignment changes, render representative
  output with and without approved assignments; confirm assigned agents
  include the expected `model:` line, unassigned agents omit `model:`
  entirely, optional model placeholders resolve fully before write, and
  existing approved `temperature` values remain unchanged.
- When provider-native config templates change, render representative
  opted-in output and confirm only the approved provider config paths
  are emitted.
- Validate generated provider-owned config against current official
  provider documentation/schema or an equivalent local validator limited
  to the emitted fields before relying on it.
- For OpenCode LSP config generation, confirm rendered `opencode.json`
  parses as JSON, contains only `$schema` and `lsp: true`, and does not
  generate `opencode.jsonc` or `.opencode/opencode.json`.
- When the base harness flow changes, confirm representative renders still
  include `feature_list.json` and `CHECKPOINTS.md` for newly generated
  harnesses.
- When base harness templates change, compare them against the canonical
  `datoschile-api` harness shape and confirm the result is a faithful
  abstraction rather than a newly invented layout.
- For `docs/architecture.md` rendering changes, render representative
  output and confirm approved summary, observed structure, approved
  decisions, constraints, and unknowns remain distinct.
- Confirm generic output does not make affirmative backend/frontend/
  framework/persistence/scheduling/ingestion/layout claims without
  evidence.
- Confirm explicit unknown or empty architecture sections stay neutral and
  do not invent stack, layout, or application-path claims.
- Confirm configured commands render exactly, not-configured commands
  render only as non-executable prose, and no rendered file contains
  executable `null`, `undefined`, empty command blocks, or unresolved
  command placeholders.
- Confirm no unresolved placeholders remain.
- Confirm base templates contain no provider-specific paths or
  DatosChile-specific target names, paths, architecture, commands, or
  project decisions.
- Confirm provider general-role templates live under
  `templates/providers/<provider>/agents/` and that `repository-steward`
  is either generated when supported or replaced with an
  outcome-equivalent steward gate.
- Confirm generated files preserve configured commands and project
  names without inventing missing architecture.

## Non-Destructive Update Checks

Every update-related feature must verify:

1. Managed unchanged file updates successfully.
2. Managed user-modified file is reported as conflict and preserved.
3. Existing unmanaged file is preserved.
4. Manifest contains only applied files and current checksums.
5. Repeating the same operation is idempotent.
6. Optional provider-native config remains opt-in, preserves unmanaged
   conflicting config signals such as OpenCode `opencode.json` and
   `opencode.jsonc`, and updates only when manifest checksum evidence
   matches.
7. Provider-scoped agent model assignments, when supported, persist only
   selected approved assignments, default from the manifest on later
   updates when no replacement is supplied, and preserve conflicting
   user-modified managed agent files instead of silently removing or
   replacing their `model:` lines.
8. Seeded-mutable files are never overwritten by normal update, even when
   their current bytes still match the original seed checksum.
9. Explicit repair recreates only absent recognized seeded-mutable paths
   and rejects existing, unknown, unmanaged, or escaping paths.
10. Architecture-context features seed a missing `docs/architecture.md`
    only when creation is safe, preserve unmanaged or seeded-mutable
    existing docs under current rules, and remain idempotent on repeat.

## Harness Lifecycle Hardening

- Verify the install plan remains blocked until every required approved
  decision resolves; detection alone never counts as approval.
- Verify new installation and replacement configuration remain blocked
  until approved `architecture_context` resolves, while explicit
  unknown-only context may satisfy the gate without inventing
  architecture.
- Verify explicit `provider_default` approval omits `model:` for the
  entire generated OpenCode inventory, while `per_agent` approval covers
  the exact generated inventory.
- Verify `.agent-harness/install-report.md` exists after successful
  apply/update, includes the required sections, and stays coherent with
  the manifest and machine-readable result.
- Verify generated instructions preserve the external-maintenance versus
  named-agent boundary, require named-agent handoff, and require an
  OpenCode restart/fresh session after agent or config-time changes.
- Verify manifest configuration and install-report output keep only the
  approved bounded architecture context, summarize the truthful
  `docs/architecture.md` action, and state that architecture context did
  not authorize application-code changes.
- Verify the generated registry refresh script is deterministic,
  `--require` failures leave previous registry bytes unchanged, and the
  script modifies only `.agents/skill-registry.md`.
- Verify public `validate-harness.mjs` checks the fixed required artifact
  set independently of manifest enumeration and covers provider/model/
  frontmatter/ownership/report/lifecycle relationships.
- Verify current lifecycle-state checks cover `feature_list.json`,
  `progress/current.md`, active reports, approved review relationships,
  and closeout prerequisites.
- Verify deterministic lifecycle coverage exercises specification,
  leader activation, implementation, steward gate, approved review,
  explicit user-approved closeout, history append, current reset, and
  report archival without live model calls.
- Verify relevant negative lifecycle cases for actor misuse, missing
  approval evidence, malformed mutable state, and managed-static drift.

## Package Validation

- When `SKILL.md` changes, parse its frontmatter and confirm the active
  package name is `agent-harness-kit`, the description is non-empty, and
  the name still satisfies Agent Skills lowercase/hyphen rules.
- When active package-facing docs change, confirm current shared install
  guidance uses
  `npx skills add https://github.com/<owner>/<repo> --skill agent-harness-kit`,
  keeps local fallback usage possible without `skills.sh`, and does not
  present `skill install`, `skill update`, or `skill publish` as active
  contracts.
- When `validate-skill-package.mjs` changes, run focused package
  validation tests in addition to the package validator itself.

When the package root, package-facing docs, or package-validation entry
points change, run both:

```bash
node skills/agent-harness-kit/scripts/validate-skill-package.mjs --root skills/agent-harness-kit
node scripts/validate-skill-package.mjs
```

The second command runs with workdir `skills/agent-harness-kit`.

Once the skill package exists, run:

```bash
node skills/agent-harness-kit/scripts/validate-skill-package.mjs --root skills/agent-harness-kit
```

If package scripts define lint, build, or test commands later, run those
commands in addition to the checks above.

## Review Evidence

Implementation reports must list exact commands and results. The
reviewer reruns the checks relevant to the changed artifacts and records
any verification that cannot yet run.
