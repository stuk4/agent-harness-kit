# Verification

Verification is feature-specific. Do not require commands that the
repository does not support yet.

## Always

```bash
node .agents/scripts/refresh-skill-registry.mjs
```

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
- When manifest schema or manifest-writing behavior changes for
  provider-scoped agent model assignment, confirm the stored assignment
  keeps only selected approved values needed for later rendering and
  excludes raw discovery output and unapproved proposals.
- Validate representative valid and invalid examples when a schema
  changes.
- Confirm deterministic ordering where the contract requires it.

## Templates

- Render representative backend, frontend, and generic configurations
  when those variants exist.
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
