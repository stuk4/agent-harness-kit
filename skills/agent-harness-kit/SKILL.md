---
name: agent-harness-kit
description: Install, inspect, validate, and safely update repository agent harnesses. Use when the user asks to set up or maintain a multi-provider harness with manifest and checksum safety.
---

# agent-harness-kit

Use this skill when a repository needs the reusable agent harness installed,
planned, validated, or safely updated.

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
- Run `apply-harness` in `--mode dry-run` before `--mode apply`.
- Never overwrite unmanaged target files.
- Never overwrite user-modified managed files when current bytes no longer
  match the manifest checksum.
- Keep provider-native artifacts opt-in and provider-scoped.

## Local workflow

1. Inspect the target repo:

   ```bash
   node scripts/inspect-repo.mjs --repo .
   ```

2. Plan an install:

   ```bash
   node scripts/plan-install.mjs --repo . --provider opencode --variant auto --out .agent-harness/plan.json
   ```

   Optional OpenCode model discovery before planning:

   ```bash
   node scripts/discover-models.mjs --repo . --provider opencode --json
   ```

3. Render planned files:

   ```bash
   node scripts/render-templates.mjs --repo . --plan .agent-harness/plan.json --out .agent-harness/rendered
   ```

4. Dry-run then apply only after review:

   ```bash
   node scripts/apply-harness.mjs --repo . --plan .agent-harness/plan.json --rendered .agent-harness/rendered --mode dry-run
   node scripts/apply-harness.mjs --repo . --plan .agent-harness/plan.json --rendered .agent-harness/rendered --mode apply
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

## Install this skill

- Preferred shared-repo install path: `npx skills add https://github.com/stuk4/agent-harness-kit --skill agent-harness-kit`
- Verified direct-skill path: `npx skills add https://github.com/stuk4/agent-harness-kit/tree/main/skills/agent-harness-kit`
- Local fallback: clone the repository and run the bundled Node scripts
  directly, or install from a local clone path with the `skills` CLI.
