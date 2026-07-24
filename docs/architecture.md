# Architecture

## Product Boundary

This repository builds the `agent-harness-kit` reusable skill and
deterministic CLI toolkit for installing, validating, and safely
updating agent harnesses in target repositories.

It manages harness infrastructure. It does not implement product
features in target repositories.

## Repository Layout

```text
repo-root/
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── SECURITY.md
├── .github/workflows/validate.yml
├── AGENTS.md
├── CHECKPOINTS.md
├── feature_list.json
├── docs/
├── progress/
│   ├── current.md
│   ├── history.md
│   └── archive/.gitkeep
├── .opencode/
├── opencode.json
└── skills/
    └── agent-harness-kit/
        ├── SKILL.md
        ├── README.md
        ├── scripts/
        │   └── lib/
        ├── templates/
        ├── schemas/
        ├── references/
        └── fixtures/
```

The repository root is the public GitHub/development container. The
installable skill package root is `skills/agent-harness-kit/`. Package
behavior must not depend on incidental repository-root copies of package
resources.

## Distribution Boundary

- The distributable package/skill metadata uses the approved name
  `agent-harness-kit`.
- Preferred shared-repository installation guidance is the `skills.sh` /
  `skills` CLI flow
  `npx skills add https://github.com/<owner>/<repo> --skill agent-harness-kit`.
- A direct skill-path install may also be documented only while current
  official sources still verify
  `npx skills add https://github.com/<owner>/<repo>/tree/main/skills/agent-harness-kit`.
- The product does not implement or promise a remote publish, upload, or
  listing command; publication remains manual Git hosting plus sharing the
  final repository coordinate.
- Local execution and validation remain supported from a cloned
  repository without depending on `skills.sh`.

## Public Harness Boundary

- Root `.opencode/` and `opencode.json` are development-container
  artifacts, not installable package contents.
- The public-ready root stays minimal and sanitized rather than carrying
  full internal report history.
- Generated local artifacts such as progress reports and refreshed local
  skill-registry output stay outside publication intent.

## Core Pipeline

```text
inspect target repository
-> resolve explicit approved configuration, architecture context, and model policy
-> plan deterministic actions
-> render candidate files
-> dry-run the standard flow first
-> apply only authorized safe actions
-> write manifest and report
-> validate installed harness
```

Planning and applying are separate operations. Inspection and planning
must not mutate the target repository except for an explicitly requested
plan output.

The standard installation entry point is the orchestrated dry-run/apply
flow. It uses an owned system-temporary workspace for transient plans,
renders, and intermediate validation inputs; the workspace stays outside
the target repository and must be cleaned on complete, partial, failed,
and thrown-error paths. Explicit standalone plan/render outputs remain
user-owned instead of becoming required installed artifacts.

## Architecture Context Boundary

- New installation and replacement configuration keep
  `schema_version: 1` and require one approved `architecture_context`
  before planning can become ready.
- The approved context contains a summary plus ordered
  `observed_structure`, `approved_decisions`, `constraints`, and
  `unknowns` lists. Explicit unknowns are valid; scripts must not invent
  missing architecture answers.
- Scripts do not infer architecture approval from repository type,
  directory names, existing docs, or model policy, and do not introduce
  architecture evidence collection, architecture modes, or recommendation
  behavior.
- The approved context seeds `docs/architecture.md`, persists only as
  bounded approved configuration data, and may be summarized in the
  install report. It does not authorize target application-code
  creation, movement, deletion, or refactor.
- Seeded architecture output must keep observed facts distinct from
  approved intended decisions, keep empty sections neutral, and avoid
  claiming that intended structure is already implemented.
- Legacy installed version-1 configuration without
  `architecture_context` remains readable for update without replacement.
  Normal update still preserves existing unmanaged or seeded-mutable
  `docs/architecture.md` bytes under the current ownership rules.

## Maintenance And Lifecycle Boundary

- The external maintenance actor owns only inspection, approved
  configuration collection, OpenCode model discovery, planning,
  rendering, dry-run/apply/update/repair, validation, and maintenance
  reporting.
- After install or update, project feature work transfers to the named
  harness agents rather than continuing in the external maintenance
  session.
- Generated instructions must require named-agent handoff and must not
  allow a generic assistant to substitute for a missing named agent.
- When OpenCode agent or config-time files change, the result must mark
  `reload_required: true` and tell the user to quit and restart OpenCode
  or begin a fresh session before project lifecycle work continues.

## Ownership And Update Safety

`.agent-harness/manifest.json` records files managed by the installer,
their source templates, installed checksums, harness version, provider,
variant, installed skills, approved configuration, and per-file
ownership.

Manifest version 2 is the active ownership contract:

- `managed_static` files are installer-owned exact-byte outputs. Their
  current checksum must match the recorded checksum before overwrite and
  during validation.
- `seeded_mutable` files are installer-seeded lifecycle files whose
  recorded checksum remains provenance for the seed rather than an exact
  future-byte requirement.
- Normal update never overwrites an existing seeded-mutable file, even
  when its current bytes still match the original seed.
- Explicit repair may recreate only an absent recognized seeded-mutable
  path.

When a provider feature introduces approved per-agent render selections,
the manifest may additionally preserve only the selected provider-scoped
assignment data needed to reproduce later renders. It must not preserve
unapproved proposals or raw provider discovery output.

An update may overwrite a managed file only when its current checksum
matches the checksum recorded at the previous successful install/update.
If it differs, the file is user-modified and the update must report a
conflict without overwriting it.

Seeded-mutable lifecycle files include `feature_list.json`,
`CHECKPOINTS.md`, the durable docs under `docs/`, `progress/current.md`,
`progress/history.md`, and `.agents/skill-registry.md` when installed by
the harness. Managed-static infrastructure includes generated OpenCode
agent files, `.agents/scripts/refresh-skill-registry.mjs`,
`.agent-harness/install-report.md`, and other installer-owned static
outputs.

Legacy manifest version 1 installs migrate conservatively: known mutable
paths become `seeded_mutable`, other recorded paths remain conservative
static entries, recorded checksums are preserved as-is, and migration
must not overwrite current target bytes merely to update metadata.

Unmanaged existing files are never adopted or overwritten implicitly.
This includes unmanaged provider-native config files and alternate
supported config filenames whose coexistence could change provider
behavior or precedence.

## Template Boundaries

- Base templates are provider-independent.
- Every generated harness follows the canonical DatosChile-style flow,
  including required `feature_list.json`, `CHECKPOINTS.md`, durable docs,
  and `progress/` tracking.
- Base harness templates are faithful abstractions of the proven
  `datoschile-api` harness structure; genericization removes or
  parameterizes project-specific content without inventing a parallel
  layout.
- Provider templates contain only provider-specific artifacts and paths.
- Generated provider general-role templates live under
  `templates/providers/<provider>/agents/`.
- Provider-native config templates that render outside `agents/` stay
  under `templates/providers/<provider>/`, remain provider-scoped and
  opt-in, and do not move provider paths into base templates.
- Repository variants may add specialized agents or rules but must
  preserve the generic harness contracts.
- Target-repository evidence populates templates; missing evidence stays
  explicit instead of being invented.
- `repository-steward` is a recommended generated general role when the
  provider or target supports it. Otherwise the generated harness must
  preserve an outcome-equivalent steward gate in leader or harness
  instructions.

## Provider Boundary

Currently supports OpenCode only. The architecture preserves a boundary
for future providers without embedding OpenCode paths into base templates
or presenting unsupported providers as operational.

Provider-native discovery remains provider-scoped, read-only inspection.
For OpenCode, model discovery may inspect `opencode models` during setup,
but discovery output is advisory evidence only and never authorizes
target-repository mutation. Discovery failure becomes an unavailable
result with fallback to manual user input or provider defaults rather
than blocking harness installation.

OpenCode initial install and update require an explicit approved model
policy. The policy is either:

- `provider_default`, which intentionally omits `model:` from every
  generated OpenCode agent and relies on provider behavior for the exact
  generated inventory; or
- `per_agent`, which records an approved provider-scoped model for every
  generated OpenCode agent in that plan.

Missing model assignment is not silent approval. This feature does not
change the separately approved agent `temperature` values.

The OpenCode adapter may additionally manage root `opencode.json` as a
provider-native config artifact only through explicit LSP opt-in during
install planning. Once applied, later updates may keep managing that
file through manifest ownership and checksum evidence without turning
LSP into a base-harness requirement.

## Semantic Navigation Boundary

The harness does not ship or promise a repository-local semantic-
navigation helper or custom LSP client. Semantic navigation, when
available, is a provider-native capability rather than a base-harness
requirement.

OpenCode guidance may start with `https://opencode.ai/docs/lsp`, but it
must require verification of current official documentation before
configuring, activating, or relying on LSP. If current official docs
cannot be verified, agents continue with direct reads, text/path search,
tests, docs, and other available evidence instead of inventing
configuration or blocking work.

Future providers may add equivalent provider-native guidance without
turning semantic navigation into a required base-harness capability.

## Skills Boundary

Installed skills are indexed through the generated
`.agents/scripts/refresh-skill-registry.mjs` script and
`.agents/skill-registry.md` output. The script is installer-owned static
infrastructure; the registry is seeded mutable so deterministic refreshes
and later skill discovery do not invalidate the harness.

Skill reports and registry output are evidence for proposing harness
updates, not authorization to overwrite prompts. Changes to
user-modified agent files remain conflicts requiring review.

## Testing Boundary

Fixtures are disposable target repositories. Tests may modify fixtures
or temporary copies, never the live repository used as an example unless
the user explicitly authorizes it.
