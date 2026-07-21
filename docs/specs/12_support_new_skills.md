# Feature 12: Support Incorporating Newly Installed Skills

## Intent And User Outcome

Allow a user to tell an existing installed harness that a new skill is now
available, using the existing conservative update command. The harness records
the skill in its manifest and updates managed harness prompts or documentation
so agents can see the installed-skill list, while preserving user-modified files
and reporting conflicts clearly.

The user outcome is a safe, repeatable command such as:

```bash
node scripts/update-harness.mjs --repo . --add-skill resilient-processing --mode apply
```

After a successful apply, the target repository's
`.agent-harness/manifest.json` includes the skill name in
`installed_skills`, and managed generated harness files can expose the updated
skill list without destructive overwrites.

## Scope

1. Extend `scripts/update-harness.mjs` to accept one or more
   `--add-skill <name>` arguments.
2. Keep `dry-run` as the default mode; require `--mode apply` for target
   repository mutation.
3. Normalize skill names as non-empty strings, deduplicate repeated names, and
   record the final `installed_skills` array in deterministic sorted order.
4. Preserve existing `installed_skills` entries already present in the manifest.
5. Make repeated application idempotent: adding an already-recorded skill must
   not duplicate it or rewrite files unnecessarily.
6. Update managed harness prompts and/or durable generated docs through the
   normal plan/render/apply path so they can expose the installed-skill list.
7. Preserve all non-destructive update behavior from feature 11 for generated
   files, including manifest checksum checks and conflict reporting.
8. Include focused tests for dry-run, apply, idempotence, manifest updates,
   user-modified prompt conflicts, unmanaged-file preservation, and validation.

## Out Of Scope

1. Installing skills from disk, `skill.sh`, package managers, or remote URLs.
2. Downloading or reading remote skill content.
3. Inferring detailed skill-specific behavior from skill reports or skill
   documentation.
4. Creating specialized agents automatically.
5. Implementing semantic mapping from skill names to exact agent-specific
   responsibilities.
6. Generating `.new` proposal files.
7. Overwriting, adopting, or silently merging user-modified prompts, docs, or
   unmanaged files.
8. Changing provider support beyond the existing provider-template boundaries.

## CLI Contract

`scripts/update-harness.mjs` must support:

```bash
node scripts/update-harness.mjs --repo <target-repo> --add-skill <name> [--add-skill <name> ...] [--mode dry-run|apply] [--json]
```

Rules:

- `--repo <path>` remains required.
- `--mode dry-run` remains the default and must not mutate the target
  repository.
- `--mode apply` is the only mode that may write target files or manifest
  updates.
- `--add-skill` requires a following non-empty name.
- `--add-skill` may be repeated.
- Invalid usage exits with a deterministic usage/operational failure and no
  target mutation.
- `--json` output must be deterministic and include enough information to see
  added skills, already-present skills, warnings, planned/applied actions, and
  conflicts.

## File Contracts

The feature may update only files that are part of the managed harness plan and
pass existing manifest checksum protections. Expected managed file categories
include:

- `.agent-harness/manifest.json`
- base harness prompts/docs rendered from `templates/base/`
- provider-specific agent prompts rendered from
  `templates/providers/<provider>/agents/`

Base templates must remain provider-independent. Provider-specific skill-list
presentation, if needed, belongs under the provider template directory.

Generated prompts/docs should expose skills generically as an installed-skill
list or equivalent deterministic section. They must not invent detailed usage
instructions for the skill beyond its name and verified local registry evidence
when available.

## Manifest Contract

`.agent-harness/manifest.json` remains the durable source of truth for
installed harness skills.

`installed_skills` must:

- include all previously recorded valid skill names;
- include newly requested valid skill names after successful apply;
- contain strings only;
- contain no empty entries;
- contain no duplicates;
- be sorted deterministically;
- be written only during apply mode;
- be updated only through the existing conservative manifest-write path.

If rendered managed files have conflicts, the manifest may still record a
newly accepted skill only when the apply operation is otherwise safe and uses
the same manifest semantics as feature 11: manifest file entries are refreshed
only for applied file writes, while non-applied conflicted file entries retain
their previous checksums.

## Skill Existence And Registry Behavior

This feature treats `--add-skill <name>` as a user declaration that the skill is
available to the harness environment. It does not install or fetch the skill.

When a target repository exposes a local skill registry or equivalent harness
index, the command may use it as evidence and include verified metadata in the
report. When no registry exists or it cannot verify the skill, the command must
not invent skill details. It may still record the requested skill name, but the
report must include an explicit warning such as `skill_not_verified`.

The absence of registry metadata is not authorization to perform destructive
updates or to synthesize skill-specific prompt instructions.

## Failure And Non-Destructive Behavior

The command must fail or warn deterministically without destructive writes for:

- missing target repository path;
- missing or invalid `.agent-harness/manifest.json`;
- invalid `--add-skill` usage;
- empty skill names;
- unreadable registry evidence;
- unsupported provider/template state;
- checksum mismatch on a managed file;
- existing unmanaged target files.

User-modified managed prompts/docs must remain unchanged and be reported as
conflicts. Unmanaged files must remain unchanged and must not be implicitly
adopted. A skill report, registry entry, or skill name alone never authorizes
overwriting user changes.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

1. Reuse the existing update, plan, render, apply, manifest, checksum, and
   validation primitives where practical.
2. Do not weaken feature 11 conservative-update behavior.
3. Keep base-template changes provider-independent.
4. Keep OpenCode-specific generated-agent changes under
   `templates/providers/opencode/agents/`.
5. Do not add dependencies unless the implementer can justify that built-in
   Node APIs would add meaningful complexity.
6. Keep JSON output deterministic.
7. Do not convert unverified skill names into detailed behavior claims.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- internal helper names and file-local decomposition;
- exact in-memory representation for parsed `--add-skill` values before
  manifest normalization;
- exact warning object shape, as long as JSON output is deterministic and the
  observable warning reason is clear;
- whether existing template rendering receives installed skills through the
  plan object, configuration object, or another equivalent internal path;
- exact wording of generated generic installed-skill sections, provided they do
  not invent skill-specific details and preserve provider/base boundaries;
- test helper structure and temporary-repository setup.

These alternatives are outcome-equivalent because they do not change the CLI,
manifest, file safety, provider-boundary, or acceptance outcomes specified
above.

## Repository Knowledge Impact

This spec records feature-specific decisions for the existing feature 12:

- `--add-skill` is repeatable;
- the command records user-declared skills without installing or fetching them;
- missing registry evidence produces explicit uncertainty instead of invented
  details;
- no `.new` files are required for this feature;
- no semantic skill-to-agent specialization is required for this feature.

Durable docs may remain unchanged if the implementation only realizes existing
architecture: manifest skill indexing, conservative update safety, and provider
template boundaries are already documented. If implementation changes durable
architecture, conventions, verification policy, or checkpoints, the leader must
run the repository-steward gate after implementation.

## Acceptance Criteria

Feature acceptance from `feature_list.json`:

1. `update-harness.mjs` accepts `--add-skill`.
2. Installed skill is recorded in the manifest.
3. User-modified prompts are preserved as conflicts.
4. No skill report alone authorizes destructive prompt changes.

Expanded observable acceptance:

1. `--add-skill <name>` works in dry-run and apply modes.
2. Repeated `--add-skill` arguments are deduplicated.
3. Existing manifest skills are preserved.
4. Manifest `installed_skills` is sorted deterministically after apply.
5. Adding an already-recorded skill is idempotent.
6. Managed unchanged prompts/docs may update to expose the installed-skill
   list.
7. Managed user-modified prompts/docs remain unchanged and are reported as
   conflicts.
8. Existing unmanaged files remain unchanged.
9. The command reports unverified skills without inventing details.
10. Validation is run or made available consistently with the existing
    update-harness flow.

## Verification

Required verification for implementation:

1. Refresh skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Syntax-check every changed `.mjs` file:

   ```bash
   node --check <file>
   ```

3. Confirm changed JSON parses.
4. Confirm changed Markdown has no broken local paths introduced by the
   feature.
5. Run focused tests covering:
   - dry-run with `--add-skill` performs no target mutation;
   - apply records a new skill in manifest;
   - repeated skills are deduplicated and sorted;
   - adding an already-recorded skill is idempotent;
   - user-modified managed prompts/docs are conflicts and remain unchanged;
   - unmanaged files remain unchanged;
   - no skill report or registry evidence causes a destructive overwrite;
   - validation behavior remains consistent with existing update flow.
6. Run adjacent update/manifest/render/apply tests affected by the change.
7. Exercise the command against a disposable temporary target repository before
   relying on apply behavior.

## Risks And Unknowns

1. Existing templates do not yet have a dedicated installed-skill placeholder;
   implementation must add a generic deterministic presentation without
   redesigning the harness flow.
2. Target repositories may not have a local skill registry; the command must
   preserve uncertainty instead of inventing details.
3. Some generated provider prompts may be user-modified; conservative conflicts
   are expected and must be actionable.
4. Future features may implement deeper skill-aware agent specialization, but
   this feature deliberately stops at safe indexing and generic harness
   awareness.
