# Feature 22: Harden Harness Installation, Ownership, Handoff, And Validation

## Intent And User Outcome

The `agent-harness-kit` package must install an operationally complete harness,
not merely a collection of files that happen to render. Before target-repository
mutation, the installing assistant must obtain explicit decisions for every
configuration value that can materially alter the generated harness. After a
successful installation or maintenance operation, the external assistant must
stop and transfer project work to the named agents installed by the harness.

The intended user outcomes are:

1. The user knows which models every generated OpenCode agent will use, or has
   consciously approved using the provider default for all generated agents.
2. Detected repository values are treated as proposals until the user confirms
   them; unresolved decisions cannot leak into generated files.
3. A generic repository receives neutral operational guidance rather than a
   backend architecture copied into an unrelated project.
4. Installation intermediates do not become unexplained stale files in the
   target repository.
5. Files intended for normal feature-lifecycle mutation remain valid after
   authorized agents modify them.
6. A durable report explains exactly what the installer decided, wrote,
   skipped, blocked, validated, and handed off.
7. A successful result means that every mandatory action completed and the
   resulting harness passed validation.
8. The validator checks the complete harness contract and its cross-file state,
   not only checksums for whichever files happen to appear in the manifest.

This feature supersedes only the permissive no-assignment behavior from Feature
19. It preserves Feature 19's read-only OpenCode model discovery, explicit
per-agent assignment, provider scoping, temperature preservation, manifest
retention, and non-destructive update guarantees. A missing assignment is no
longer interpreted as silent consent to provider defaults: provider-default use
must itself be explicitly approved.

## Normative Language

`MUST`, `MUST NOT`, `SHOULD`, and `MAY` describe required, forbidden,
recommended, and optional behavior respectively. Where this spec fixes a field
name, CLI flag, path, status, or exit code, the implementer must not substitute
an observably different contract.

## Actors And Ownership Terms

### External maintenance actor

The external maintenance actor is the assistant or process invoking the
installed `agent-harness-kit` skill. It owns only:

- target-repository inspection;
- configuration-question collection;
- OpenCode model discovery;
- install and update planning;
- template rendering;
- dry-run review;
- conservative apply;
- explicitly approved repair of missing seeded files;
- harness and package validation;
- reporting maintenance results and handing off control.

Possessing filesystem tools or reading the generated `AGENTS.md` does not make
this actor a project-lifecycle agent.

### Authorized named harness agents

After handoff, project feature work belongs only to these generated roles:

| Role | Exclusive project-lifecycle responsibility |
| --- | --- |
| `spec-builder` | Resolve assumptions, define one feature, append it to `feature_list.json`, and create its optional long-form spec. |
| `leader` | Select and orchestrate a feature, dispatch named agents, apply the stewardship gate, request close approval, and close the lifecycle. |
| `implementer` | Implement exactly one authorized feature and produce its implementation evidence. |
| `repository-steward` | Update only its approved durable-documentation allowlist after implementation when the gate requires it. |
| `reviewer` | Review without editing product files and emit the lifecycle verdict. |
| `explorer` | Collect bounded read-only evidence and optionally persist only an expressly requested evidence report. |

The installer MUST NOT impersonate one of these roles, invoke their workflow on
its own behalf, select or start a feature, edit feature status, create
implementation/review reports, or close a feature.

### Infrastructure files and lifecycle files

Infrastructure files define how the harness operates. Lifecycle files contain
the evolving work state of the target project. The manifest ownership classes
defined below determine update and validation behavior; they do not grant an
external actor permission to perform project work.

## Scope

This feature includes:

- a normalized, explicitly approved installation-configuration contract;
- an orchestrated install entry point with separate dry-run and apply modes;
- blocking rules for unresolved decisions;
- an explicit `per_agent` or `provider_default` OpenCode model policy;
- model-policy coverage for every generated agent, including future
  specialized agents selected by the ready plan;
- named-agent lifecycle ownership and external-installer handoff instructions;
- OpenCode reload/session-restart guidance after config-time files change;
- backend, frontend, fullstack, and generic stack-aware template outcomes;
- neutral generic architecture and convention content;
- explicit configured/not-configured command rendering;
- system-temporary standard plan/render workspaces and cleanup;
- manifest ownership classes `managed_static` and `seeded_mutable`;
- conservative legacy-manifest migration;
- generation and validation of `.agent-harness/install-report.md`;
- conditional handling of target `SPEC.md`;
- generation of `.agents/scripts/refresh-skill-registry.mjs` and its registry;
- complete, partial, and failed operation outcomes with stable exit codes;
- complete structural, provider, ownership, model, report, and lifecycle-state
  validation;
- representative install coverage for all four repository variants;
- a deterministic simulated feature lifecycle from specification through
  approved closeout.

## Out Of Scope

This feature does not:

- implement a second AI provider;
- claim runtime multi-provider support;
- create a provider plugin registry or public provider-adapter API;
- add `harness-maintainer` or another self-maintenance agent;
- allow installed harness agents to modify their own infrastructure;
- authenticate the real identity of an AI actor or add operating-system ACLs;
- implement product features in a target repository;
- infer or invent target application architecture without evidence or approval;
- make live model invocations part of package tests;
- benchmark models, discover prices, validate credentials, or prove remote
  model availability;
- make OpenCode model-discovery failure itself a blocking error when the user
  can provide model IDs manually or explicitly choose provider defaults;
- retain standard plan/render intermediates as permanent evidence;
- overwrite, adopt, merge, or reset existing unmanaged or authorized mutable
  target files;
- retroactively require archived historical lifecycle reports that a legacy
  harness never created.

## External Maintenance And Named-Agent Handoff Contract

### Generated instruction requirements

The generated base `AGENTS.md`, provider agent definitions, and package-facing
skill instructions MUST state all of the following without contradictory
fallback language:

1. An external actor may inspect, plan, render, dry-run, apply, update, repair,
   and validate harness infrastructure.
2. During initial installation, it may seed the lifecycle files included in the
   approved plan.
3. After installation, it must stop before changing `feature_list.json`,
   `docs/specs/*`, `progress/*`, feature status, implementation reports,
   stewardship reports, review reports, or lifecycle closeout state.
4. It must direct the user to the corresponding named agent when project work
   is requested outside that agent.
5. Reading project instructions does not transfer ownership of the project
   lifecycle.
6. The installed agents must not update the harness infrastructure themselves.
7. No generic assistant fallback may execute the named-agent workflow when the
   named agents are unavailable in the current OpenCode session.

The path list in item 3 is a minimum explicit list. Equivalent future
lifecycle reports or state files are covered even when not named individually.

### Handoff result

Every completed or authorized-partial install/update result MUST include:

```json
{
  "handoff": {
    "required": true,
    "target": "named_harness_agents",
    "next_agent": "leader | spec-builder | none",
    "reason": "string"
  },
  "reload_required": true
}
```

`next_agent` is `spec-builder` when the user's next stated objective is to
define a new feature, `leader` when an existing pending feature is to be
orchestrated, and `none` when no project task has been requested. The installer
reports the target but does not invoke or impersonate it.

Because OpenCode loads project agents and configuration at session startup,
creating or changing `.opencode/agents/*.md`, `.opencode/agent/*.md`, or
provider config-time files MUST set `reload_required: true`. The human report
MUST tell the user to quit and restart OpenCode or begin a fresh session. The
current external session MUST NOT continue into project lifecycle work.

### Enforcement boundary

Generated prompts, OpenCode permission frontmatter where supported, validator
checks, and installer behavior must reinforce this ownership boundary. They
must not claim that prompts can authenticate an actor or provide a security
sandbox. Runtime identity enforcement remains out of scope.

## Approved Installation Configuration Contract

### Durable normalized shape

The installing assistant MUST collect the user's answers and provide a
normalized JSON document to planning. The document has this contract:

```json
{
  "schema_version": 1,
  "approved": true,
  "project_name": "non-empty string",
  "repo_type": "backend | frontend | fullstack | generic",
  "ai_provider": "opencode",
  "package_manager": "pnpm | npm | yarn | bun | none",
  "commands": {
    "lint": {
      "state": "configured",
      "command": "pnpm lint"
    },
    "build": {
      "state": "not_configured"
    },
    "test": {
      "state": "configured",
      "command": "pnpm test"
    },
    "type_check": {
      "state": "not_configured"
    },
    "start": {
      "state": "configured",
      "command": "pnpm start"
    }
  },
  "model_policy": {
    "mode": "provider_default",
    "approved": true,
    "provider": "opencode"
  }
}
```

The equivalent `per_agent` model policy is:

```json
{
  "mode": "per_agent",
  "approved": true,
  "provider": "opencode",
  "profile": "economy | balanced | smart | max_performance",
  "source": "opencode_models | manual_user",
  "agents": {
    "leader": "provider/model-id",
    "spec-builder": "provider/model-id",
    "implementer": "provider/model-id",
    "reviewer": "provider/model-id",
    "explorer": "provider/model-id",
    "repository-steward": "provider/model-id"
  }
}
```

The `agents` object shown above is illustrative of the current base set. For a
ready plan, its keys MUST exactly equal the names of all generated OpenCode
agents selected by that plan. If a future stack selection adds specialized
agents, they cannot be silently omitted, inherit an arbitrary model, or receive
a hard-coded template model. The user must either assign each one or approve
`provider_default` for the entire generated set.

### Decision rules

- `approved` MUST be literal `true`; absence or `false` is unresolved.
- `project_name` MUST be non-empty after trimming and must be rendered as user
  data, not interpreted as a path or template syntax.
- `repo_type` MUST be one of the four declared values.
- `ai_provider` MUST equal `opencode` for this feature.
- `package_manager` MUST be one of the six declared values.
- Every one of `lint`, `build`, `test`, `type_check`, and `start` MUST exist.
- A command with `state: configured` MUST contain a non-empty `command` string.
- A command with `state: not_configured` MUST NOT contain an executable command
  value.
- Unknown command states and extra command keys MUST fail configuration
  validation.
- A detected value is advisory until copied into an approved configuration by
  the installing assistant after user confirmation.
- A model-discovery failure remains non-blocking only because the user can
  provide an exact list manually or explicitly approve `provider_default`.
- `provider_default` means every generated OpenCode agent omits `model:` and
  consciously relies on OpenCode provider behavior. It is not represented by a
  missing object.
- `per_agent` retains Feature 19's provider/profile/source/model-ID validation,
  available-list checks, override confirmation, and unchanged-temperature
  guarantees.

### Two-stage agent resolution

Agent inventory can depend on the confirmed stack, while per-agent policy needs
the final inventory. Planning therefore supports two deterministic states:

1. A `blocked` draft may identify the proposed generated-agent inventory and
   list unresolved decisions. It has no authorization to render or apply.
2. A `ready` plan contains the complete approved configuration and a model
   policy covering its exact generated-agent inventory.

The installer may show a draft to collect model decisions, but only a `ready`
plan can proceed to render, dry-run, or apply.

### Persistence and updates

The normalized configuration MUST be stored in the manifest under
`configuration`. The install report MUST render a human-readable summary.
Sensitive provider discovery output and unapproved proposals MUST NOT be
persisted.

Update behavior is:

- reuse the manifest configuration when no replacement is supplied;
- require an explicitly approved replacement to change a decision;
- require a new model-policy approval if the generated-agent set changes;
- never silently convert a legacy missing assignment into provider-default
  approval;
- block a legacy update until the user selects `per_agent` or
  `provider_default` when no approved policy can be migrated;
- preserve previous Feature 19 per-agent assignments when they cover the exact
  current agent inventory, after the user confirms their migration into the new
  approved policy.

## CLI Contracts

### Orchestrated install

The package MUST add:

```bash
node scripts/install-harness.mjs \
  --repo <path> \
  --config <approved-config.json> \
  --mode dry-run|apply \
  [--allow-partial] \
  [--json]
```

Repository-root documentation may show the package-root equivalent under
`skills/agent-harness-kit/scripts/`.

Rules:

- `--repo`, `--config`, and `--mode` are required.
- `--mode dry-run` MUST be non-mutating and is the required first standard
  invocation.
- `--mode apply` MUST independently rerun preflight checks rather than trusting
  stale dry-run output.
- The documented standard workflow MUST show the dry-run result to the user
  before a separate apply invocation.
- Both modes orchestrate inspect, planning, rendering, action classification,
  and candidate validation as far as mutation rules permit.
- Apply additionally writes authorized target files, manifest, report, and
  performs installed-harness validation.
- The command MUST use a unique system-temporary workspace, not a default path
  inside the target repository.
- The command MUST clean its owned workspace on complete, partial, failed, and
  thrown-error paths.
- It MUST NOT delete a user-provided config file or an explicit standalone
  output path.
- `--json` output follows the common result contract below.

This orchestrator does not replace the low-level commands. It establishes the
safe standard flow and centralizes final status, cleanup, reporting, and
handoff.

### Inspection and discovery

`inspect-repo.mjs` and `discover-models.mjs` remain read-only. They may report
detected candidates and unresolved values. They MUST distinguish `detected`
from `approved` and MUST NOT emit an approved configuration on the user's
behalf.

OpenCode discovery remains provider-scoped, executes without shell
interpolation, and returns deterministic unavailable warnings when the provider
command is missing, fails, times out, or cannot be parsed safely.

### Planning

`plan-install.mjs` MUST accept `--config <path>`. It may emit:

```json
{
  "plan_status": "blocked",
  "pending_decisions": ["commands.type_check", "model_policy"],
  "actions": []
}
```

or:

```json
{
  "plan_status": "ready",
  "pending_decisions": [],
  "actions": []
}
```

A blocked plan MUST NOT contain actions that render/apply is allowed to
execute. Every ready-plan action MUST carry `required: true|false` and enough
source, ownership, and expected-state data for deterministic preflight.

Required actions include:

- every required base harness file;
- every generated named agent in the approved inventory;
- required registry infrastructure;
- manifest and install report generation;
- every provider-native action explicitly selected in approved configuration;
- all writes needed for the selected repository variant.

An action may be optional only when the product contract already treats the
artifact as optional and the approved plan labels it as such. An implementer
must not downgrade a required action to make a result complete or partial.

Legacy individual plan flags may remain for compatibility, but they are only
inputs to draft resolution. They MUST NOT bypass the complete approved config
or model-policy requirement for a ready initial-install plan.

### Rendering

`render-templates.mjs` MUST reject blocked plans. It MUST fail before writing
when required context is unresolved. It MUST never stringify JavaScript
`null`, JSON `null`, `undefined`, an empty string, or an unresolved placeholder
as an executable command.

Standalone `--out <path>` remains supported. Because that path is explicitly
selected, its output is user-owned and is not automatically deleted. Package
documentation MUST distinguish this advanced standalone behavior from the
system-temporary standard flow.

### Apply

`apply-harness.mjs` MUST reject blocked or stale plans, enforce manifest and
checksum preflight, and preserve its explicit dry-run/apply modes. It MUST not
report success merely because some actions were written.

Mandatory conflicts known at preflight MUST abort before any target mutation.
Apply MUST update the manifest only for successfully installed
`managed_static` files and successfully seeded `seeded_mutable` files. It MUST
not rewrite a mutable file just to refresh a baseline checksum.

### Update and repair

`update-harness.mjs` MUST support the new configuration, ownership, outcome,
report, and validation contracts. Its normal mode updates only
`managed_static` files whose current bytes match their recorded checksum.

Repair of a missing mutable seed is part of update rather than a new lifecycle
agent. The public contract is:

```bash
node scripts/update-harness.mjs \
  --repo <path> \
  --mode dry-run|apply \
  --repair-missing-seeded <repo-relative-path> \
  [--repair-missing-seeded <repo-relative-path> ...] \
  [--allow-partial] \
  [--json]
```

Each repair path MUST:

- resolve inside the selected target repository;
- be a known seeded-mutable path for the installed harness version;
- be absent at preflight and immediately before write;
- be explicitly listed by the user/maintenance actor;
- be recreated from the approved seed without adopting other files;
- be reported as a repair;
- never overwrite, truncate, merge, or reset an existing path.

If any condition fails, the repair action is blocked. Repair does not authorize
the external actor to edit lifecycle content semantically.

### Validation CLI

`validate-harness.mjs --repo <path> [--json]` remains read-only and adopts the
complete contract in this spec. Validation failures caused by an invalid
installed harness use exit code `2`.

### Common machine-readable result

Install, apply, and update JSON results MUST expose at least:

```json
{
  "mode": "install | apply | update",
  "status": "complete | partial | failed",
  "authorized_partial": false,
  "mutated": false,
  "summary": {
    "applied": 0,
    "repaired": 0,
    "skipped": 0,
    "blocked": 0,
    "failed": 0
  },
  "pending_decisions": [],
  "conflicts": [],
  "validation": {
    "valid": false,
    "errors": [],
    "warnings": []
  },
  "reload_required": false,
  "handoff": {
    "required": false,
    "target": "named_harness_agents",
    "next_agent": "none",
    "reason": ""
  },
  "report_path": ".agent-harness/install-report.md"
}
```

Exact additional diagnostic fields may be added, but the named fields and
their meanings are stable.

## Stack-Specific Template Contract

### Supported repository variants

The ready plan selects exactly one of:

- `backend`;
- `frontend`;
- `fullstack`;
- `generic`.

Auto-detection may propose a value but cannot approve it. The approved
`repo_type` controls the observable output.

### Shared and variant content

Provider-independent lifecycle structure may remain shared. Any affirmative
architecture, source-layout, domain, persistence, transport, scheduling,
ingestion, UI, or verification assumption MUST be variant-specific and based
on confirmed repository evidence.

The implementation may use separate template files, partials, conditional
sections, or deterministic context blocks. This physical choice is delegated
only because all approaches must produce the same variant outcomes.

### Generic neutrality

The generic variant MUST NOT state that the repository uses or should use:

- handlers or controllers;
- guards;
- DTOs or mappers;
- repositories or database entities;
- HTTP clients;
- databases;
- schedulers or cron workers;
- ingestion pipelines or checkpoints;
- backend domain/module layouts;
- frontend component/page layouts;
- any framework-specific directory pattern.

These concepts may appear only when quoting confirmed repository evidence or
when explicitly stating that no such architecture is assumed. Generic docs
must prefer evidence placeholders, questions, and neutral descriptions of the
existing repository.

### Other variants

- Backend output may describe backend patterns only when supported by evidence
  or an approved decision.
- Frontend output may describe frontend patterns only when supported by
  evidence or an approved decision.
- Fullstack output must keep backend and frontend observations distinct and
  must not invent either side when absent.
- No variant may treat the DatosChile implementation details as target facts.
  The canonical flow may inform structure, but project-specific architecture,
  names, commands, and paths must be removed or parameterized.

## Command Rendering Contract

For each of `lint`, `build`, `test`, `type_check`, and `start`:

- `configured` renders the exact approved command in relevant executable code
  blocks and lifecycle instructions;
- `not_configured` renders non-executable prose equivalent to
  `No configurado — confirmado por el usuario.`;
- not-configured commands must not appear inside shell code fences;
- generated agents and checkpoints must require only configured commands;
- no generated instruction may tell an agent to run `null`, `undefined`, an
  empty command, or a placeholder;
- template rendering must fail if the command object does not satisfy its
  selected state.

The implementer may choose reusable template helpers for command sections, but
may not choose a different user-visible meaning for `not_configured`.

## Temporary Artifact Lifecycle

### Standard orchestrated flow

The orchestrator MUST create a unique workspace using the operating system's
temporary-directory facilities. The workspace may contain:

- normalized transient configuration copies that contain no secrets beyond
  user-supplied command strings already approved for generated docs;
- inspection results;
- draft and ready plans;
- rendered candidates;
- staged validation inputs;
- non-durable intermediate reports.

The workspace MUST be outside the target repository. Cleanup MUST run in a
`finally`-equivalent path after complete, partial, failed, validation-error,
signal/error handling where practical, and thrown exceptions. A cleanup failure
must be reported as an operational warning or failure with the exact path; it
must not be hidden.

The installer MUST NOT delete arbitrary user paths. Only a workspace it created
and positively identifies as owned by the current run may be removed.

### Durable evidence

The standard flow does not retain `plan.json` or `rendered/`. The durable
evidence is:

- `.agent-harness/manifest.json`;
- `.agent-harness/install-report.md`;
- deterministic machine-readable CLI output captured by the caller if desired.

No retained plan/render evidence directory is introduced by this feature. A
future feature would need to define immutability, retention, checksums, privacy,
and report linkage before adding one.

### Explicit standalone outputs

When the user directly invokes `plan-install --out` or
`render-templates --out`, the output is deliberately user-owned. The command
must not promise automatic cleanup. Documentation must warn that these outputs
are not required installed-harness files and should be removed by the user when
no longer needed.

## Provider Support Contract

The active product wording MUST be factually precise:

> Currently supports OpenCode. The architecture preserves a boundary for
> future provider adapters, but other providers are not implemented.

This statement, or an equivalent unambiguous statement, must appear in
package-facing usage documentation and relevant provider selection guidance.
The package MUST NOT present itself as operationally multi-provider while only
OpenCode can plan, render, discover models, and validate provider artifacts.

For this feature:

- `opencode` is the only accepted `ai_provider`;
- unsupported provider values are deterministic configuration errors;
- no unsupported provider may silently use OpenCode templates or defaults;
- base templates remain provider-independent;
- OpenCode paths, frontmatter, model discovery, and reload behavior remain
  provider-scoped;
- current official OpenCode schema/documentation must be consulted before
  changing config or frontmatter contracts;
- generated agent/config changes must tell the user to restart OpenCode.

## Manifest Ownership And Checksum Contract

### Manifest version

This feature introduces manifest version `2`. A version-2 manifest MUST retain
existing required top-level data and add the normalized `configuration` plus
per-file ownership.

A representative shape is:

```json
{
  "manifest_version": 2,
  "harness_version": "string",
  "provider": "opencode",
  "repo_type": "generic",
  "variant": "generic",
  "use_feature_list": true,
  "generated_by": "agent-harness-kit",
  "configuration": {},
  "files": {
    "AGENTS.md": {
      "ownership": "managed_static",
      "template": "templates/base/AGENTS.md.tmpl",
      "checksum": "sha256:..."
    },
    "feature_list.json": {
      "ownership": "seeded_mutable",
      "template": "templates/base/feature_list.json.tmpl",
      "checksum": "sha256:..."
    }
  },
  "installed_skills": []
}
```

For `managed_static`, `checksum` is the checksum of the exact currently
installer-owned bytes and MUST match during validation and before overwrite.
For `seeded_mutable`, `checksum` is the checksum of the exact initial seed (or
explicit repair seed) and is retained as provenance. Current-byte mismatch is
expected after legitimate lifecycle use and MUST NOT invalidate the harness.

### Exact ownership classes

The following are `managed_static` when created or explicitly managed by the
installer:

- `AGENTS.md`;
- generated OpenCode agent definitions;
- optional provider-native configuration explicitly opted into installer
  ownership;
- `.agents/scripts/refresh-skill-registry.mjs`;
- `progress/archive/.gitkeep` when used only as a static directory placeholder;
- `.agent-harness/install-report.md`;
- other template/static infrastructure files added by an approved future
  version and explicitly classified in its contract.

The following are `seeded_mutable` when created by the installer:

- `feature_list.json`;
- `CHECKPOINTS.md`;
- `docs/architecture.md`;
- `docs/conventions.md`;
- `docs/verification.md`;
- `progress/current.md`;
- `progress/history.md`;
- `.agents/skill-registry.md`.

Files later created by authorized named agents, including `docs/specs/*.md`,
`progress/impl_*.md`, `progress/steward_*.md`, `progress/review_*.md`,
`progress/explore_*.md`, and their archived forms, are lifecycle outputs. They
MUST NOT be automatically adopted into manifest checksum ownership.

`.agent-harness/manifest.json` is installer-owned metadata but remains excluded
from its own `files` map to avoid self-checksum recursion.

### Update behavior

- A managed static file may update only when its current checksum matches the
  version-1 or version-2 recorded checksum.
- A managed static mismatch is a conflict and must be preserved.
- A seeded mutable existing file is never overwritten by normal update,
  regardless of whether its current bytes still match the seed checksum.
- Mutable checksum drift may be reported informationally as
  `modified_since_seed`; it is not a validation error.
- Structural/schema errors in mutable files remain validation errors even
  though checksum drift is allowed.
- An unmanaged existing file remains unmanaged and cannot be adopted
  implicitly merely because its path is normally generated.
- Manifest updates include only successfully applied/repaired entries and must
  preserve valid prior entries for untouched files.

### Legacy migration

Version-1 manifests are accepted as migration input. The deterministic mapping
is:

1. Paths in the exact seeded-mutable list above become `seeded_mutable`.
2. Other existing version-1 file entries become `managed_static`.
3. Existing recorded checksums are preserved; migration does not recompute a
   checksum from user-modified bytes and claim those bytes were installed.
4. Current target bytes are never overwritten merely to migrate metadata.
5. A legacy static checksum mismatch remains a conflict.
6. A known mutable path remains preserved even when current bytes differ from
   its old recorded checksum.
7. Missing model-policy approval blocks the ready update until resolved as
   defined above.
8. The migration appears in dry-run and install-report output.
9. Manifest version 2 is persisted only as part of an otherwise valid complete
   or explicitly authorized partial maintenance result.

Unknown legacy paths retain the prior conservative static behavior rather than
being guessed mutable. A future feature may add new explicit mutable paths.

## Install Report Contract

### Required path and ownership

Apply and update MUST generate `.agent-harness/install-report.md`. It is
installer-owned `managed_static` output. The installer may replace it on a
later successful maintenance operation only through its own generation path;
user-modified report bytes are a conflict unless an explicit report-regeneration
repair contract is added later.

### Required content

The Markdown report MUST contain identifiable sections for:

1. tool and harness versions;
2. operation type and mode;
3. final `complete`, `partial`, or `failed` status;
4. whether partial status was explicitly authorized;
5. normalized approved project/provider/package-manager decisions;
6. all five command states and configured command strings;
7. approved model-policy mode and per-agent assignments when applicable;
8. values proposed by detection but replaced by user decisions;
9. unresolved decisions, which must be empty for complete status;
10. action table with path, action, required/optional classification,
    ownership, and outcome;
11. conflicts and exact reasons;
12. repairs and exact paths;
13. manifest migration actions;
14. temporary-workspace cleanup result without persisting the temporary
    content;
15. validation checks and results;
16. files known to have been applied before any later failure;
17. `reload_required` and OpenCode restart instructions;
18. named-agent handoff target and the prohibition on external lifecycle work;
19. next safe step.

Raw provider discovery output, credentials, secrets, and unapproved model
proposals MUST NOT be included.

### Write and coherence rules

The manifest/report write ordering or staging algorithm is delegated, but the
observable result is not:

- a complete or authorized-partial installed result must leave report and
  manifest mutually coherent;
- the manifest checksum for the report must match its final bytes;
- the report must describe the same provider, repo type, configuration,
  ownership, applied file set, and status as machine output;
- validation must detect missing, stale, user-modified, or incoherent reports;
- if target mutations occur before a later operational or validation failure,
  the installer must make a best-effort atomic report that identifies those
  mutations without claiming completion;
- a preflight failure before any target mutation may report only through CLI
  output and must not create a report in an otherwise untouched repository;
- report-generation failure after other writes makes the operation failed, not
  complete.

## Required Reference Resolution

### `SPEC.md`

`SPEC.md` is not added as an unconditional generated file. Generated
instructions MUST say:

- read `SPEC.md` when it exists;
- otherwise use `feature_list.json` as executable truth and read the selected
  feature's linked long-form spec when present;
- do not fail or invent a product contract solely because `SPEC.md` is absent.

If a target already has `SPEC.md`, the installer preserves it as an unmanaged
project file unless a future feature defines explicit adoption. This feature
does not generate, overwrite, or checksum-own it.

### Skill registry refresh script

New harness installs MUST include:

```text
.agents/scripts/refresh-skill-registry.mjs
.agents/skill-registry.md
```

The public CLI is:

```bash
node .agents/scripts/refresh-skill-registry.mjs [--require <name> ...]
```

Requirements:

- resolve only supported local skill locations documented by the harness;
- use deterministic ordering and output for unchanged inputs;
- modify only `.agents/skill-registry.md`;
- create parent directories only inside the target repository;
- reject invalid skill names and unsafe paths;
- treat each `--require` name as mandatory;
- fail nonzero when a required skill cannot be found or read;
- on required-skill failure, leave the previous registry bytes unchanged;
- never install a skill, invoke remote publication, or modify agent prompts;
- record name, resolved local path, and enough verified metadata for generated
  agents to load only matching skills;
- keep the script `managed_static` and registry output `seeded_mutable`;
- allow legitimate registry regeneration without manifest checksum drift
  invalidating the harness.

Generated workflows MUST NOT require any other absent local script or file.
Validation must search required generated references and report any unresolved
mandatory local path.

## Completion, Partial, Failure, And Exit-Code Contract

### Complete

`status: complete` requires all of the following:

- no pending decisions;
- every required action applied or already present in an accepted valid state;
- no unresolved required conflicts;
- manifest and report written coherently;
- temporary cleanup attempted and no unreported owned workspace remains;
- installed-harness validation is valid;
- reload/handoff fields are accurate.

Complete exits `0`.

### Partial

`status: partial` means at least one required valid result was applied or
preserved, but one or more plan actions explicitly classified as optional were
not completed. It MUST enumerate those actions.

Without prior `--allow-partial`, partial exits `3`. With prior
`--allow-partial`, it remains `status: partial`, sets
`authorized_partial: true`, and may exit `0`.

`--allow-partial` MUST NOT authorize:

- unresolved approved-configuration fields;
- a missing model-policy decision;
- any missing or failed required action;
- an unsafe overwrite;
- a managed-static checksum conflict on a required action;
- a provider mismatch;
- invalid schema or frontmatter;
- invalid installed-harness post-validation;
- report/manifest incoherence;
- path traversal or writes outside the target;
- silent loss of a prior manifest entry or model assignment.

An action cannot become optional solely because `--allow-partial` was passed.

### Failed

`status: failed` covers:

- invalid CLI/configuration input;
- required preflight conflicts;
- required action failure;
- target I/O failure;
- report or manifest generation failure;
- invalid post-apply harness;
- unsafe path or ownership state;
- any exception that prevents complete/authorized-partial guarantees.

Usage and operational failures exit `1`. An installed harness found invalid by
validation exits `2`. If an apply/update operation reaches invalid
post-validation, it reports `failed` and exits `2`, even when some writes had
already occurred.

Mandatory conflicts detectable during preflight MUST abort before mutation.
No command may convert failed into complete merely because an earlier subset
of writes succeeded.

## Non-Destructive And Operational Behavior

All existing stronger safety rules remain in force:

- inspection, discovery, planning, and dry-run are read-only except an
  explicitly requested standalone output path;
- paths are normalized and checked to remain inside the selected target before
  writes or repairs;
- unmanaged existing files are preserved;
- managed static files with checksum drift are preserved as conflicts;
- seeded mutable existing files are preserved by update and repair;
- repair creates only absent allowlisted seeded paths;
- provider-native config remains explicit opt-in;
- alternate unmanaged provider config paths that could change precedence
  remain preserved conflicts;
- checksums are calculated from exact final bytes;
- manifest entries describe only successful applied/seeded/repaired files;
- writes should be atomic where practical;
- unsafe behavior never falls back to overwrite;
- a second identical complete operation is idempotent;
- no standard temporary workspace is created in the target repository;
- discovery and tests never mutate source fixtures permanently.

If all-or-nothing staging is practical, it may be used. This spec does not
require global filesystem rollback because rollback itself can be destructive
or unreliable. Instead, preflight must catch known blockers before mutation,
and any later failure must accurately report bytes already changed.

## Complete Harness Validation Contract

Validation is independent of manifest enumeration. A manifest containing only
a convenient subset cannot make an incomplete harness valid.

### Required base artifacts

The validator MUST require:

- `AGENTS.md`;
- `feature_list.json`;
- `CHECKPOINTS.md`;
- `docs/architecture.md`;
- `docs/conventions.md`;
- `docs/verification.md`;
- `progress/current.md`;
- `progress/history.md`;
- `progress/archive/`;
- `.agent-harness/manifest.json`;
- `.agent-harness/install-report.md`;
- `.agents/scripts/refresh-skill-registry.mjs`;
- `.agents/skill-registry.md`;
- all required provider-agent artifacts for the manifest's approved agent
  inventory.

`SPEC.md` is validated only when present and is never required solely by this
feature.

### Schema and manifest validation

Validation MUST check:

- valid JSON and applicable schemas;
- manifest version and required top-level fields;
- complete approved configuration;
- exact supported provider value;
- repo type/variant consistency;
- per-file ownership enum;
- required checksum shape;
- template/generator provenance;
- no unsafe or escaping manifest paths;
- static current-byte checksum equality;
- mutable existence and structural validity without enforcing seed checksum
  equality;
- required files missing from the manifest when installer ownership is
  required;
- no manifest self-entry;
- installed-skill and registry consistency;
- migration completion for version-2 output.

### OpenCode validation

Validation MUST check:

- the generated agent inventory matches the approved configuration/model
  policy and required base roles;
- each generated agent has valid YAML frontmatter and an allowed OpenCode
  mode;
- file-agent paths are supported OpenCode paths;
- `model:` is absent for every agent under approved `provider_default`;
- `model:` is present and matches the exact assignment for every agent under
  approved `per_agent`;
- no hard-coded or unapproved model IDs appear;
- existing approved temperature values remain unchanged unless a separate
  feature changes them;
- role permissions and instructions do not contradict role ownership;
- leader does not implement product code;
- reviewer does not edit product files;
- explorer remains read-only except its explicitly allowed bounded report;
- steward edits only its documented allowlist;
- spec-builder alone creates feature entries/specs;
- only leader performs closeout after reviewer and user approval;
- external maintenance instructions require handoff and restart when needed;
- provider-native config, when generated, matches currently verified official
  OpenCode schema/documentation for the emitted fields.

Prompt validation can verify required structural clauses and contradictions; it
must not claim to prove runtime identity or perfect semantic compliance.

### Command and template validation

Validation MUST reject:

- executable `null`, `undefined`, or empty command blocks;
- unresolved placeholders;
- missing command-state documentation;
- required execution of a command approved as not configured;
- affirmative generic-stack architecture assumptions without evidence;
- provider-specific paths leaking into base provider-independent templates;
- DatosChile-specific target names, paths, commands, or application decisions.

### Install-report validation

Validation MUST check report existence, managed-static checksum, required
sections, final status, approved configuration summary, action/ownership
coherence, validation summary, provider/repo-type consistency, reload guidance,
and named-agent handoff.

It MUST report an error when the report claims complete while the harness is
invalid, required actions are missing, unresolved decisions remain, or report
and manifest disagree.

### Feature and progress relationship validation

Validation MUST enforce:

- `feature_list.json` is valid and has at most one `in_progress` feature;
- every feature status belongs to its declared schema/legend;
- when one feature is `in_progress`, `progress/current.md` identifies that same
  feature ID/name and is not idle;
- when no feature is `in_progress`, `progress/current.md` is idle/none rather
  than naming an active feature;
- current implementation/steward/review reports at the active progress root
  reference an existing feature;
- an `APPROVED` review cannot refer to a different active feature;
- current report names and phase relationships do not claim impossible order,
  such as review before implementation or closeout while review is rejected;
- closeout guidance requires both reviewer approval and explicit user approval;
- closed feature reports are no longer required at the active progress root and
  may reside in `progress/archive/`;
- historical legacy data is not rejected merely because old archived reports
  predate this feature, provided current executable state is coherent.

The validator cannot observe a past conversation directly. It validates the
file-state evidence and generated closeout contract; deterministic lifecycle
tests provide explicit fixture approval evidence for the simulated close.

## End-To-End Lifecycle Verification Contract

### Install matrix

Disposable copies of representative fixtures MUST cover:

- backend;
- frontend;
- fullstack;
- generic.

Each fixture must exercise inspect, blocked draft where applicable, approved
ready plan, render, dry-run, apply, report/manifest generation, validation, and
temporary cleanup. Generic output receives explicit assertions against backend
architecture imposition.

### Deterministic feature lifecycle

At least one installed OpenCode fixture MUST execute a deterministic simulated
project lifecycle without network or live model calls:

1. Initial validated harness is idle.
2. A simulated `spec-builder` action adds one pending feature and linked spec
   using the generated contract.
3. A simulated `leader` action selects it, sets it `in_progress`, and updates
   `progress/current.md`.
4. A simulated `implementer` action changes a fixture product artifact and
   writes an implementation report with verification evidence.
5. A simulated `repository-steward` action either writes an allowlisted durable
   documentation change/report or records a valid no-change gate result.
6. A simulated `reviewer` action writes an `APPROVED` report without editing
   product files.
7. Explicit fixture user-approval evidence is supplied to the simulated
   closeout step.
8. A simulated `leader` action marks the feature done, appends history, resets
   current state, and archives lifecycle reports.
9. Validation passes after every meaningful transition and after closeout.
10. Manifest validation remains valid despite legitimate changes to seeded
    mutable files.

Simulation actors are test helpers, not new production agents or a generic
lifecycle CLI. Tests must assert that only the role corresponding to each phase
has generated instructions permitting that phase.

### Negative lifecycle cases

Tests MUST include:

- external installer attempts to continue lifecycle work are contradicted by
  generated handoff instructions;
- no named agents available until restart, causing stop/reload guidance rather
  than fallback execution;
- spec-builder attempting implementation;
- implementer attempting closeout;
- reviewer attempting product edits;
- steward attempting a path outside its allowlist;
- leader attempting closeout without approved review;
- leader attempting closeout without explicit user approval evidence;
- `progress/current.md` naming a feature different from the sole
  `in_progress` entry;
- mutable lifecycle edits not causing checksum-invalid errors;
- structurally invalid mutable files still failing validation.

## Implementation Constraints And Required Skills

Required implementation skills: none.

The built-in `customize-opencode` skill was used as research evidence while
defining this feature, but it is not an implementation requirement. The
implementation remains obligated to verify emitted OpenCode fields and paths
against current official OpenCode schema/documentation rather than relying on
stale remembered behavior.

Implementation constraints:

1. Keep installable resources self-contained under
   `skills/agent-harness-kit/`.
2. Use ESM `.mjs` and existing Node-first conventions.
3. Preserve inspect/plan/render/apply separation even when orchestrated.
4. Preserve dry-run before apply and independently revalidate apply preflight.
5. Do not use shell interpolation for provider-native discovery.
6. Keep base templates provider-independent.
7. Keep OpenCode agents/config/model behavior provider-scoped.
8. Preserve exact current approved agent temperatures.
9. Validate paths before write/delete and restrict operations to owned target or
   temporary paths.
10. Preserve unmanaged and user-modified static files.
11. Never use mutable checksum drift as overwrite authorization.
12. Keep output deterministic where timestamps or run IDs are not contractually
    necessary; human report timestamps may exist but must not affect logical
    coherence.
13. Avoid introducing runtime dependencies unless they remove meaningful
    complexity and remain package-portable.
14. Tests that write must use disposable copies or temporary directories.
15. Do not mutate source fixtures permanently.
16. Do not add remote publish, deploy, upload, marketplace, or visibility
    operations.
17. Do not weaken any existing stronger checksum, conflict, provider-config,
    or model-assignment safety behavior.
18. Keep compatibility flags only when they cannot bypass new approvals.
19. Make user-facing errors identify the exact unresolved field, conflict path,
    failed action, or incoherent relationship.
20. Ensure package-facing docs and generated docs distinguish the external
    maintenance flow from project lifecycle work.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide only the following internal mechanics:

- helper function and module names;
- internal decomposition among configuration parsing, action classification,
  manifest migration, report generation, and validation modules;
- separate variant templates versus deterministic partials/conditionals;
- the Node built-in APIs and internal identifiers used for temporary workspace
  creation and cleanup;
- internal staging/write ordering for report and manifest, provided final
  coherence and failure reporting satisfy this spec;
- exact Markdown table formatting and prose layout inside the required install
  report sections;
- test helper names, fixture-copy helpers, and simulated actor implementation;
- additional non-contractual JSON diagnostic fields;
- internal algorithms for deterministic ordering, checksum calculation, and
  cross-file relationship traversal when equivalent outputs result.

These decisions are delegated because alternatives cannot change approved
configuration requirements, public commands, file paths, ownership semantics,
checksums, mutation safety, provider behavior, final statuses, exit codes,
handoff, validation outcomes, or user/developer outcomes.

The implementer may not decide:

- to retain silent provider-default model behavior;
- to omit specialized agents from an approved model policy;
- to let detection count as confirmation;
- to make any required configuration field optional;
- to render `null` or executable placeholders;
- to treat mutable drift as invalid or as overwrite authorization;
- to classify a required action as optional;
- to let `--allow-partial` bypass safety or validity;
- to omit install-report generation/validation;
- to keep an unconditional missing `SPEC.md` dependency;
- to omit the registry refresh script;
- to leave standard temporary plan/render files in the target;
- to advertise unsupported providers as working;
- to let the installer run the project feature lifecycle;
- to skip OpenCode reload guidance;
- to narrow complete validation to manifest-listed files;
- to replace the deterministic lifecycle fixture with unverified prompt text or
  live-model calls.

## Repository Knowledge Impact

This feature authorizes durable repository-knowledge changes after
implementation. The leader must apply the repository-steward gate before
review.

Expected durable updates:

- `docs/architecture.md` should record:
  - external maintenance versus named-agent project ownership;
  - explicit handoff/reload boundary;
  - OpenCode-only current provider support;
  - approved-configuration pipeline;
  - system-temporary orchestrated workspace;
  - managed-static versus seeded-mutable ownership;
  - manifest-v2 migration and report boundaries.
- `docs/conventions.md` should record:
  - approved configuration and command-state conventions;
  - no executable null rendering;
  - action required/optional classification;
  - status and exit-code conventions;
  - report and registry generation conventions;
  - OpenCode restart guidance after config-time changes.
- `docs/verification.md` should record:
  - all four variant checks;
  - ownership-specific checksum behavior;
  - report/manifest coherence;
  - provider/model/agent validation;
  - legacy migration;
  - temporary cleanup;
  - complete lifecycle fixture requirements.
- `CHECKPOINTS.md` should add objective gates for:
  - resolved decisions;
  - explicit model policy;
  - successful required actions;
  - install report;
  - named-agent handoff;
  - valid final status and lifecycle coherence.

The steward may document only decisions already present in this feature. It
must not add provider support, ownership classes, lifecycle roles, or exceptions
not authorized here.

## Acceptance Criteria

1. A normalized approved configuration covers project name, repository type,
   OpenCode provider, package manager, all five command states, and an explicit
   model policy.
2. Detection remains advisory, and blocked plans cannot render, dry-run, or
   apply.
3. Initial install requires either exact per-agent assignments for every
   generated agent or explicit provider-default approval for the complete
   generated inventory.
4. Feature 19 discovery, assignment validation, model-frontmatter behavior,
   temperature preservation, and update conflict safety remain intact.
5. The orchestrated install CLI provides separate dry-run/apply modes, uses a
   system-temporary workspace, and cleans owned intermediates on every result
   path.
6. Explicit standalone plan/render outputs remain supported, user-owned, and
   clearly documented as non-required artifacts.
7. Generated instructions separate external maintenance from named-agent
   project work and require handoff rather than generic-agent fallback.
8. OpenCode agent/config changes report restart/new-session requirements before
   project work continues.
9. Backend, frontend, fullstack, and generic renders are stack-appropriate, and
   generic output makes no affirmative backend or frontend architecture claims
   without evidence.
10. Configured commands render exactly; not-configured commands render as
    non-executable prose; no executable null/undefined/empty placeholders
    remain.
11. Manifest version 2 records the approved configuration and exactly one
    ownership class for every managed entry.
12. Managed-static checksums govern updates and validation; seeded-mutable
    checksum drift is accepted while schema/state errors still fail.
13. Legacy manifests migrate deterministically and conservatively without
    overwriting current target bytes or silently approving model defaults.
14. Normal update never overwrites seeded mutable files; explicit repair only
    recreates absent recognized mutable seeds.
15. `.agent-harness/install-report.md` is generated with every required section
    and is coherent with manifest, machine result, applied actions, validation,
    reload, and handoff.
16. Generated workflows treat `SPEC.md` as conditional and install a functional
    deterministic skill-registry refresh script plus mutable registry output.
17. Active product wording states that OpenCode is currently the only supported
    provider and unsupported providers fail explicitly.
18. Complete, partial, and failed results satisfy the exact semantics and exit
    codes in this spec.
19. Mandatory conflicts and unresolved decisions abort before mutation, and
    invalid post-validation can never report complete or authorized partial.
20. Validation checks the fixed required artifact set independently of manifest
    enumeration.
21. Validation checks OpenCode agents/frontmatter, exact model policy,
    permissions/role constraints, provider correspondence, references,
    ownership, report coherence, and current lifecycle relationships.
22. Install tests cover all four repository variants and preserve source
    fixtures.
23. A deterministic fixture completes specification, leadership start,
    implementation, stewardship, approved review, explicit user-approved
    leader closeout, and final validation without live model calls.
24. Legitimate feature/progress/report mutations do not invalidate the harness,
    while malformed mutable state does.
25. Existing unmanaged and user-modified static files remain preserved, and a
    repeated identical complete operation is idempotent.

## Verification

Implementation verification must include all checks relevant to changed
artifacts from `docs/verification.md`, plus the following focused coverage.

### Static checks

- Parse every changed JSON and representative generated JSON.
- Run `node --check` for every changed `.mjs` file.
- Validate representative manifest-v2 valid and invalid examples against the
  updated schema.
- Confirm no absolute developer paths, secrets, unresolved placeholders, or
  obsolete package-root references are introduced.
- Confirm package resources remain self-contained.

### Configuration tests

- Missing each required top-level decision individually.
- Missing each command entry individually.
- Configured command without command text.
- Not-configured command carrying executable text.
- Unsupported states, repo types, package managers, and providers.
- Detection candidate not treated as approval.
- `approved: false` and missing approval.
- Draft blocked plan with exact pending paths and no executable actions.
- Ready plan only after all decisions resolve.

### Model-policy tests

- Explicit provider-default policy renders no `model:` lines.
- Missing policy blocks.
- Per-agent policy covers exact base inventory.
- Specialized-agent inventory mismatch blocks.
- Unknown, missing, and extra agent assignments block.
- Feature 19 invalid provider/profile/source/model cases remain blocked before
  mutation.
- Discovery unavailable still allows manual assignment or explicit default.
- Existing temperature values are byte-equivalent with both policies.
- Update preserves approved policy until an approved replacement is supplied.

### Variant and command rendering tests

- Backend, frontend, fullstack, and generic representative renders.
- Generic output has no affirmative backend/frontend architecture assumption.
- Evidence-supported variant content appears only in matching variants.
- Every configured command renders exactly.
- Every not-configured command appears only as non-executable prose.
- No rendered file contains executable `null`, `undefined`, empty command
  fences, or unresolved command placeholders.

### Temporary workspace tests

- Dry-run creates and cleans only its owned system-temporary workspace.
- Apply complete cleanup.
- Authorized and unauthorized partial cleanup.
- Preflight failure cleanup.
- Render failure cleanup.
- Apply I/O failure cleanup.
- Validation failure cleanup.
- Cleanup failure reports exact owned path.
- User config and explicit standalone output paths are preserved.
- No standard `.agent-harness/plan.json` or `rendered/` remains in target.

### Ownership and migration tests

- Every generated file has the expected ownership.
- Managed unchanged static update succeeds.
- Managed modified static remains a conflict and is preserved.
- Seeded mutable unchanged file remains untouched.
- Seeded mutable legitimately modified file validates and remains untouched.
- Structurally invalid mutable file fails validation.
- Missing mutable file fails until explicit repair.
- Repair creates only an absent recognized path.
- Repair rejects existing, unknown, escaping, and unmanaged paths.
- Legacy known mutable paths migrate without current-byte overwrite.
- Legacy unknown/static paths preserve checksum conflict behavior.
- Legacy missing model approval blocks migration completion.
- Repeated version-2 update is idempotent.

### Report and outcome tests

- Complete report contains every required section and matches manifest/output.
- Authorized partial remains labeled partial with exit `0`.
- Unauthorized partial exits `3`.
- Operational failure exits `1`.
- Invalid harness exits `2`.
- Mandatory preflight conflict causes no target mutation.
- Required action failure cannot be downgraded by `--allow-partial`.
- Post-validation failure reports failed even after writes.
- Report-generation failure prevents complete status.
- User-modified managed report is preserved as conflict.
- Raw model discovery output and unapproved proposals are absent.

### Reference and provider tests

- Generated flow passes with no target `SPEC.md`.
- Existing unmanaged `SPEC.md` remains untouched and is read conditionally.
- Registry refresh is deterministic.
- `--require` success and failure.
- Required-skill failure preserves previous registry bytes.
- Refresh touches no file except its registry output.
- No generated mandatory local reference is absent.
- Unsupported provider is rejected before mutation.
- OpenCode artifacts and current official frontmatter/config shape validate.
- Install/update results require restart/handoff when OpenCode config-time files
  change.

### Complete harness and lifecycle tests

- Missing each required base/provider artifact fails even when absent from the
  manifest.
- Agent inventory/model-policy mismatch fails.
- Role permission/instruction contradiction fails.
- Feature/progress active-state mismatch fails.
- Review/active-feature mismatch fails.
- Full deterministic named-agent lifecycle passes every transition.
- External/generic actor is not granted lifecycle ownership by generated
  instructions.
- Leader closeout is blocked in fixture logic without reviewer approval.
- Leader closeout is blocked in fixture logic without explicit user approval.
- Final closed state has done feature, appended history, idle current state,
  archived reports, and valid mutable ownership.

## Risks And Known Limitations

- Prompt and permission validation can make ownership explicit but cannot prove
  the real identity of a model or process.
- Legacy manifests may contain custom mutable files unknown to this feature;
  classifying unknown paths as static is intentionally conservative and may
  require a future explicit migration feature.
- Report/manifest finalization requires careful staging to avoid stale report
  checksums or falsely complete status.
- Filesystem operations cannot guarantee global transactional rollback on every
  platform; strong preflight and exact post-failure reporting are therefore
  mandatory.
- OpenCode schema and loader behavior can change. Implementation and review
  must verify current official sources for emitted fields and paths.
- The feature is intentionally cross-cutting. The leader may split
  implementation into coordinated work units, but must preserve one feature,
  one approved contract, and integrated final validation rather than silently
  narrowing scope.
- Fullstack repositories vary substantially. Generated content must preserve
  uncertainty instead of filling absent backend or frontend halves.
- Command strings are user-approved data and may be platform-specific. The
  installer records and renders them but must not execute configured project
  commands merely to infer whether the user intended them.
