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
- Treat inspection output as advisory until the user approves the
  normalized configuration used by planning.
- Separate read-only planning from mutation.
- Initial install must not render or apply until the approved
  configuration resolves project name, repo type, `opencode`, package
  manager, all five command states, an approved bounded
  `architecture_context`, and an explicit `provider_default` or
  exact-inventory `per_agent` model policy.
- For new installs and replacement configurations,
  `architecture_context` stays in schema version 1 and requires literal
  approval, a non-empty summary, ordered `observed_structure`,
  `approved_decisions`, `constraints`, and `unknowns` string lists, and
  at least one recorded item across those lists.
- Explicit unknown-only architecture context is valid. Legacy installed
  version-1 configuration may omit `architecture_context` only for
  update without replacement.
- Blocked plans do not authorize render, dry-run, or apply actions.
- Ready-plan actions must carry explicit `required: true|false`
  classification.
- Keep provider discovery commands read-only and provider-scoped; when
  native discovery is unavailable or cannot be parsed safely, return a
  deterministic unavailable result with warnings instead of mutating the
  repo or blocking installation.
- Print exact conflict paths and reasons.
- Use stable exit codes documented in `docs/verification.md`.
- Never silently fall back from an unsafe action to an overwrite.
- Keep standard install/update orchestration on the documented dry-run
  then apply flow.
- Use explicit provider-scoped opt-in flags for optional provider-native
  config generation; do not enable provider config by default.
- Require explicit approved provider-scoped model-assignment input
  before rendering provider agent `model:` frontmatter; validate
  provider match, supported profile/source values, and supported agent
  keys before any target-repository mutation.
- When OpenCode agent or config-time files change, include restart/fresh-
  session guidance and do not continue into project lifecycle work from
  the same external maintenance session.

## File Operations

- Resolve and validate paths before writing.
- Reject writes outside the selected target repository.
- Create parent directories only for authorized actions.
- Use atomic writes where practical.
- Use an owned system-temporary workspace for the standard orchestrated
  plan/render flow; keep it outside the target repository and clean it on
  complete, partial, failed, and thrown-error paths.
- Never delete a user-provided configuration file or an explicit
  standalone output path.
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
- Render only the approved repository variants `backend`, `frontend`,
  `fullstack`, and `generic`.
- When genericizing base harness templates, preserve the canonical
  structural flow from `datoschile-api`; remove or parameterize
  project-specific content instead of redesigning the layout.
- Keep the generic variant neutral: do not assert backend, frontend,
  persistence, scheduling, ingestion, framework, or layout decisions
  without evidence.
- Treat `feature_list.json` and `CHECKPOINTS.md` as required base-flow
  files for newly generated harnesses.
- Keep provider-specific content under provider template directories.
- Put generated provider general-role templates under
  `templates/providers/<provider>/agents/`.
- Render `docs/architecture.md` only from the approved normalized
  `architecture_context`; keep the summary, observed structure, approved
  decisions, constraints, and unknowns/follow-up questions in distinct
  sections.
- Keep empty architecture sections neutral and preserve explicit
  unknowns as pending information. Do not infer stack, framework,
  persistence, deployment, scheduling, integration, or directory layout
  from repo type or missing answers.
- Architecture context authorizes harness-document seeding only; it does
  not authorize target application-file creation, movement, deletion, or
  refactor.
- Render configured commands exactly and render not-configured commands
  only as non-executable prose.
- Never render executable `null`, `undefined`, empty command strings, or
  unresolved command placeholders.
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
- Installation configuration remains schema version 1 when persisting the
  approved bounded `architecture_context`.
- Human reports summarize approved decisions, actions, skips,
  conflicts, validation, handoff, reload guidance, and next steps.
- Manifest version 2 records approved configuration and exact per-file
  ownership.
- Manifest updates include only successfully applied or repaired files
  and preserve prior untouched valid entries.
- Use `managed_static` for exact-byte installer-owned infrastructure and
  `seeded_mutable` for installer-seeded lifecycle files that may drift
  through normal named-agent use.
- Mutable checksum drift may be reported informationally but is not
  itself an overwrite authorization or validation failure.
- Persist only the approved bounded `architecture_context`; exclude raw
  questionnaire dialogue, rejected drafts, research material, secrets,
  and internal reasoning.
- Provider-scoped manifest assignment fields persist only selected
  approved agent-model assignments needed for future re-renders; exclude
  raw discovery output and unapproved proposals.
- `.agent-harness/install-report.md` is installer-owned managed-static
  output and must remain coherent with the manifest and machine result.
- The install report must summarize architecture-context presence,
  truthful `docs/architecture.md` action, and the boundary that
  architecture context did not authorize application-code changes.
- `.agents/scripts/refresh-skill-registry.mjs` is managed static;
  `.agents/skill-registry.md` is seeded mutable.
- Complete, partial, and failed result states keep their documented
  meanings; `--allow-partial` never downgrades unresolved required work,
  conflicts, or invalid post-validation into success.

## Tests

- Test read-only commands against fixtures.
- Test writing commands against disposable copies or temporary dirs.
- Include conflict cases for unmanaged and user-modified files.
- Verify a second identical run is idempotent.
- Cover backend, frontend, fullstack, and generic representative flows
  when stack-dependent rendering or installation behavior changes.
- Use deterministic lifecycle simulation rather than live model calls for
  harness lifecycle verification.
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
