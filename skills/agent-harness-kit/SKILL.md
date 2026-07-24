---
name: agent-harness-kit
description: Install, inspect, validate, and safely update OpenCode repository agent harnesses with explicit decisions, handoff, manifest, and checksum safety.
---

# agent-harness-kit

Use this skill when a repository needs the reusable agent harness installed,
planned, validated, or safely updated.

Currently supports OpenCode. The architecture preserves a boundary for future
provider adapters, but other providers are not implemented.

## What it does

- Inspects the target repository before any write plan is made.
- Plans provider-scoped harness installs and updates deterministically.
- Renders managed files from templates.
- Applies only approved create/update actions with manifest and checksum
  protections.
- Validates both installed harnesses and this distributable skill package.
- Ships its own scripts, templates, schemas, references, and fixtures under
  this skill directory.

## Safety rules

- Inspect and plan before writing to a target repository.
- Run `install-harness` in `--mode dry-run` and show its result before a
  separate `--mode apply` invocation.
- Never overwrite unmanaged target files.
- Never overwrite user-modified managed files when current bytes no longer
  match the manifest checksum.
- Keep provider-native artifacts opt-in and provider-scoped.
- Treat detected values as proposals until the user explicitly approves the
  complete installation configuration and model policy.

## Basic architecture questionnaire

Before creating a configuration for a new installation or supplying a
replacement configuration, ask about: observed repository structure; desired
architecture decisions; important components, boundaries, integrations, or
principal flows; material constraints; and unresolved questions. Accept an
explicit `unknown` instead of inventing an answer, and keep observed facts
separate from desired decisions.

Normalize the answers into the schema-version-1 `architecture_context`, show
the complete normalized summary once, and obtain explicit approval before
planning. Persist only that approved bounded context: never raw conversation,
rejected drafts, research, credentials, or internal reasoning. Architecture
context authorizes `docs/architecture.md` seeding only; it never authorizes
creating, moving, deleting, or refactoring target application code.

## Optional assisted architecture guidance

Use this conversational path only when the user asks for architecture help or
cannot directly provide the basic architecture context above. Otherwise, use
the basic questionnaire without introducing alternatives or a recommendation.

Before proposing alternatives, ask about product intent, expected scale, team
ownership, deployment, integrations, and material constraints. Accept an
explicit `unknown` for any answer. If information remains insufficient, keep it
as an unresolved assumption and ultimately in `unknowns`; never turn missing
information into a repository claim.

Present exactly two or three named alternatives. For each alternative, show
its structure, advantages, disadvantages, risks, and unresolved assumptions.
Identify one alternative as the advisory recommendation, while stating that a
recommendation is neither a user selection nor approval.

Let the user select the recommendation, select another alternative, request a
revision, provide a custom outcome, or deliberately defer unresolved details.
After any selection, revision, custom outcome, or deferral, normalize the final
outcome into only Feature 24's existing `architecture_context`: literal
`approved: true`, a non-empty `summary`, and the `observed_structure`,
`approved_decisions`, `constraints`, and `unknowns` lists. Display that complete
normalized summary and ask for explicit user approval. Do not set approval on
the user's behalf, and do not plan until that final summary is explicitly
approved.

The alternatives, recommendation, rejected choices, raw conversation, research
material, credentials, and internal reasoning are transient. Do not place them
in configuration, plans, rendered files, manifests, or reports. Add no assisted
mode, assistance attestation, schema or configuration-version change, or other
persistent field. Deterministic scripts only validate and consume the approved
Feature 24 context; they do not design or recommend architecture. This guidance
does not authorize any additional target mutation.

## OpenCode model policy approval

Before asking the user to approve an installation configuration, present these
two existing schema-version-1 choices clearly. Neither choice is implicit:

1. **`provider_default`** — OpenCode chooses the model. Every currently
   generated OpenCode agent omits the `model:` frontmatter line entirely. Do
   not render a blank, `null`, commented, or placeholder model field.
2. **`per_agent`** — the user approves one exact model ID for every currently
   generated OpenCode agent. It has literal `approved: true`, `provider:
   opencode`, one existing profile (`economy`, `balanced`, `smart`, or
   `max_performance`), one existing source (`opencode_models` or `manual_user`),
   and the complete `agents` map.

The current generated-agent inventory is exactly `leader`, `spec-builder`,
`implementer`, `reviewer`, `explorer`, and `repository-steward`.

For `per_agent`, display that complete inventory and the exact proposed map,
with no missing or extra keys, before requesting approval. Show the existing
shape using the user's actual IDs instead of these placeholders:

```json
{"mode":"per_agent","approved":true,"provider":"opencode","profile":"balanced","source":"manual_user","agents":{"leader":"provider/model-id","spec-builder":"provider/model-id","implementer":"provider/model-id","reviewer":"provider/model-id","explorer":"provider/model-id","repository-steward":"provider/model-id"}}
```

OpenCode model discovery is optional, provider-scoped, and read-only. Its
output supplies current identifiers only. If unavailable or unparseable, offer
manual IDs with source `manual_user` or explicit `provider_default`; do not
mutate the target, block installation, or silently approve either choice.

This baseline presentation is not a model recommendation or new selection system
and does not itself activate the optional flow below. Do not rank models, infer relative capability
from discovery, anticipate specialized agents the package cannot generate, or
add configuration fields.
Preserve existing schema, assignments, generated output, persistence, update,
validation, temperature, ownership, checksum, reload, and handoff semantics.

## Optional guided OpenCode model recommendation

Activate this conversational flow only when the user explicitly asks for help
choosing OpenCode models. Do not start it merely because model discovery ran or
because a model policy is still unresolved. Before proposing assignments, ask
the user's priority for each of **quality**, **latency**, and **cost**. Accept
`unknown` or `no preference` for any or all priorities without inventing one.

Use only the existing `economy`, `balanced`, `smart`, and `max_performance`
profile labels. They are selectable existing profile values, not permanent
model rankings or capability levels. Add no selection strategy, low/medium/high
level, role class, or other classification.

Treat read-only `opencode models` discovery only as evidence that identifiers
are currently available. Its output is not evidence that one model is better,
faster, cheaper, or more suitable for a role. If current public documentation
is consulted, keep that research in the conversation and separate the proposal
into: **verified facts** supported by the current documentation; **limitations**
and unknowns in that evidence; and **advisory judgement** connecting the stated
priorities to the proposal. Do not present advisory judgement as a verified
provider fact.

Before approval, show a complete proposal table with one row for each current
generated agent: `leader`, `spec-builder`, `implementer`, `reviewer`,
`explorer`, and `repository-steward`. Every row must show the exact suggested
`provider/model-id` and a concise visible fit explanation. Then show the one
existing profile, source (`opencode_models` or `manual_user`), and exact
`per_agent` map that would be approved. Ask for explicit approval of that
existing schema-version-1 policy; never infer approval from agreement with the
priorities or proposal. Permit the user to revise priorities, profile, source,
or any suggested assignment and show the complete revised proposal and map
again before requesting approval.

If the available identifiers plus any verified current documentation are
insufficient for a reliable proposal, say that a reliable recommendation is
unavailable. Offer either manual assignment with source `manual_user` or
explicit `provider_default`. Neither fallback is implicit, and neither may
mutate the target before normal configuration and dry-run approval.

All priorities, documentation URLs and dates, comparisons, fit explanations,
rejected or revised proposals, research material, and internal reasoning are
transient. Persist only the existing approved schema-version-1 `profile`,
`source`, and complete `agents` map through the existing `per_agent` policy.
Do not add recommendation, rationale, evidence, ranking, URL, date, comparison,
or rejected-proposal fields to configuration, plans, manifests, reports, or
generated agents. Deterministic scripts perform no research, network lookup,
model classification, recommendation, execution, or benchmarking; they only
retain their existing discovery, validation, planning, rendering, and safety
behavior.

## Local workflow

1. Inspect the target repo and optionally discover OpenCode models:

   ```bash
   node scripts/inspect-repo.mjs --repo .
   ```

2. Create an approved configuration following
   `schemas/installation-configuration.schema.json`, then run the standard
   orchestrated dry-run and separate apply:

   ```bash
   node scripts/install-harness.mjs --repo . --config /temporary/user-owned/approved-config.json --mode dry-run --json
   node scripts/install-harness.mjs --repo . --config /temporary/user-owned/approved-config.json --mode apply --json
   ```

   Optional OpenCode model discovery before installation:

   ```bash
   node scripts/discover-models.mjs --repo . --provider opencode --json
   ```

3. For advanced standalone inspection only, plan and render to explicitly
   user-owned paths:

   ```bash
   node scripts/render-templates.mjs --repo . --plan /temporary/user-owned/plan.json --out /temporary/user-owned/rendered
   ```

4. Low-level apply remains available for advanced callers that own those
   standalone intermediates:

   ```bash
   node scripts/apply-harness.mjs --repo . --plan /temporary/user-owned/plan.json --rendered /temporary/user-owned/rendered --mode dry-run
   node scripts/apply-harness.mjs --repo . --plan /temporary/user-owned/plan.json --rendered /temporary/user-owned/rendered --mode apply
   ```

5. Update an installed harness conservatively:

   ```bash
   node scripts/update-harness.mjs --repo . --mode dry-run --add-skill resilient-processing
   ```

6. Validate results:

   ```bash
   node scripts/validate-harness.mjs --repo .
   node scripts/validate-skill-package.mjs
   ```

Direct `plan-install --out` and `render-templates --out` paths are advanced,
user-owned standalone outputs. They are not installed-harness files and are
not automatically cleaned; keep them outside the target and remove them when
finished. The standard lifecycle contract uses an owned system-temporary
workspace through `install-harness.mjs`; low-level standalone commands do not provide the cleanup themselves.

## External maintenance boundary

This skill's caller owns harness inspection, approved configuration collection,
OpenCode model discovery, planning, rendering, dry-run, conservative apply,
update, explicit missing-seed repair, validation, reporting, and handoff only.
Initial install may seed lifecycle files listed in the approved plan.

After maintenance, stop before editing `feature_list.json`, `docs/specs/*`,
`progress/*`, feature status, implementation/stewardship/review reports, or
closeout state. Reading generated `AGENTS.md` does not make the caller a
project-lifecycle agent. Direct new feature work to `spec-builder` and existing
pending work to `leader`; do not invoke or impersonate either during
maintenance. Installed named agents must not maintain their own harness.

If OpenCode agent or config-time files changed, tell the user to quit and
restart OpenCode or begin a fresh session. The external session must not
continue into feature work, and a generic assistant must not substitute for
named agents that are unavailable before restart.

## Mandatory post-install response

Evaluate the final result of the initial `install-harness --mode apply`
invocation. Reproduce the literal quick guide below when `status` is `complete`,
or when `status` is `partial` and `authorized_partial` is `true`. For an
authorized partial, first state that optional work remains incomplete.

Do not show the guide as success guidance after `--mode dry-run`, blocked
planning or apply, `status: failed`, an unauthorized partial, update, repair,
or validation-only operations. Show diagnostics and safe next steps instead,
without implying that the harness is ready for project work.

When `reload_required` is `true`, first tell the user to quit and restart
OpenCode or begin a fresh session. After that instruction, reproduce this block
exactly:

### Guía rápida

```text
┌──────────────────────────────────────────────┐
│ QUIERO DEFINIR UNA FEATURE NUEVA             │
│ → Usa spec-builder                           │
├──────────────────────────────────────────────┤
│ QUIERO TRABAJAR EN UNA FEATURE EXISTENTE     │
│ → Usa leader                                 │
├──────────────────────────────────────────────┤
│ QUIERO INSTALAR, REPARAR O ACTUALIZAR        │
│ EL HARNESS                                   │
│ → Usa un agente externo + agent-harness-kit  │
├──────────────────────────────────────────────┤
│ NO USES UN AGENTE GENÉRICO PARA MODIFICAR    │
│ feature_list.json, progress/* O LOS REPORTES │
└──────────────────────────────────────────────┘
```

Then explicitly hand off and stop. Do not invoke, impersonate, or substitute
for `spec-builder`, `leader`, or any other installed named agent in the
external maintenance session. A concise installation-result sentence may
precede the reload instruction and guide, but the guide itself must not be
altered, paraphrased, localized, reordered, or shortened.

## Install this skill

- Preferred shared-repo install path: `npx skills add https://github.com/stuk4/agent-harness-kit --skill agent-harness-kit`
- Verified direct-skill path: `npx skills add https://github.com/stuk4/agent-harness-kit/tree/main/skills/agent-harness-kit`
- Local fallback: clone the repository and run the bundled Node scripts
  directly, or install from a local clone path with the `skills` CLI.
