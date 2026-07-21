# Conventions

## Language And Runtime

- Use ESM JavaScript (`.mjs`) for installer scripts.
- Prefer Node built-ins and avoid dependencies unless they remove
  meaningful complexity.
- Keep package scripts executable through `node scripts/<name>.mjs` from
  `skills/agent-harness-kit/`; when documenting repository-root
  equivalents, use `node skills/agent-harness-kit/scripts/<name>.mjs`.
- Use ASCII in generated files unless the target template requires
  otherwise.

## CLI Contracts

- Accept `--repo <path>` for target repositories.
- Support `--json` for deterministic machine-readable output where
  applicable.
- Separate read-only planning from mutation.
- Keep provider discovery commands read-only and provider-scoped; when
  native discovery is unavailable or cannot be parsed safely, return a
  deterministic unavailable result with warnings instead of mutating the
  repo or blocking installation.
- Print exact conflict paths and reasons.
- Use stable exit codes documented in `docs/verification.md`.
- Never silently fall back from an unsafe action to an overwrite.
- Use explicit provider-scoped opt-in flags for optional provider-native
  config generation; do not enable provider config by default.
- Require explicit approved provider-scoped model-assignment input
  before rendering provider agent `model:` frontmatter; validate
  provider match, supported profile/source values, and supported agent
  keys before any target-repository mutation.

## File Operations

- Resolve and validate paths before writing.
- Reject writes outside the selected target repository.
- Create parent directories only for authorized actions.
- Use atomic writes where practical.
- Keep installable package resources self-contained under
  `skills/agent-harness-kit/` and resolve bundled templates, schemas,
  references, and fixtures from the package root rather than from
  incidental repository-root copies.
- Preserve unmanaged and user-modified files.
- Treat unmanaged alternate provider config filenames as preserved
  conflicts when generating a new provider-native config file beside
  them could change provider behavior or precedence.
- Calculate checksums from exact written bytes.

## Templates

- Use one documented placeholder syntax consistently.
- Fail when a required placeholder remains unresolved.
- Keep base templates independent of providers and project stacks.
- When genericizing base harness templates, preserve the canonical
  structural flow from `datoschile-api`; remove or parameterize
  project-specific content instead of redesigning the layout.
- Treat `feature_list.json` and `CHECKPOINTS.md` as required base-flow
  files for newly generated harnesses.
- Keep provider-specific content under provider template directories.
- Put generated provider general-role templates under
  `templates/providers/<provider>/agents/`.
- Keep provider-agent optional model placeholders provider-scoped and
  resolve each one to either a complete `model: <provider/model-id>`
  line or an empty string before output is written.
- When generating provider-native config outside `agents/`, keep the
  source template under `templates/providers/<provider>/` and keep the
  emitted config limited to the approved provider-documented fields.
- When a provider cannot install `repository-steward` as a separate
  generated agent, keep the steward gate explicit in an outcome-equivalent
  instruction owned by the generated harness.
- Do not hard-code concrete local model IDs into portable templates.
- Preserve existing approved agent `temperature` values when adding
  optional provider model lines unless a separate approved feature
  changes temperature behavior.
- Do not embed absolute local paths, DatosChile-specific names, secrets,
  or fixture-only assumptions.

## Reports And Schemas

- JSON output must be deterministic and formatted consistently.
- Schemas define durable external file contracts.
- Human reports summarize actions, skips, conflicts, and next steps.
- Manifest updates include only successfully applied files.
- Provider-scoped manifest assignment fields persist only selected
  approved agent-model assignments needed for future re-renders; exclude
  raw discovery output and unapproved proposals.

## Tests

- Test read-only commands against fixtures.
- Test writing commands against disposable copies or temporary dirs.
- Include conflict cases for unmanaged and user-modified files.
- Verify a second identical run is idempotent.
- Tests must not mutate the source fixture permanently.

## Documentation

- `SPEC.md` defines product scope.
- Durable implementation rules belong in `docs/`.
- Feature-specific decisions belong in `docs/specs/`.
- Root `README.md` documents the GitHub/development container and manual
  publication boundary; `skills/agent-harness-kit/README.md` and
  `skills/agent-harness-kit/SKILL.md` document installable skill usage.
- Keep verified install guidance aligned with the current approved forms:
  prefer
  `npx skills add https://github.com/<owner>/<repo> --skill agent-harness-kit`;
  mention the direct skill-path form only while it remains verified.
- Keep `<owner>/<repo>` placeholders unresolved until a real public
  GitHub coordinate exists.
- Keep local/generated report history and regenerated local registry
  artifacts out of publication intent through focused ignore rules or
  placeholder-only directories.
- Do not convert an accidental implementation detail into a convention.
