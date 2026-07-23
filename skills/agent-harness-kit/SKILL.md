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
