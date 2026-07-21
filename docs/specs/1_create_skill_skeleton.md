# Feature 1: Create the distributable skill skeleton

## Assumptions Approved

| # | Assumption |
|---|------------|
| 1 | This spec applies to the existing feature `1 / create_skill_skeleton`; it does not create a new feature. |
| 2 | The skill is based on the harness pattern documented in this repository: `AGENTS.md`, durable docs, progress tracking, required feature backlog/checkpoints, base agents, and a future manifest. |
| 3 | That harness pattern must be generalized for external repositories, without implicit dependency on DatosChile or OpenCode. |
| 4 | The skeleton is created at the current repository root because the final package name is still undecided. |
| 5 | Only the minimum distributable package artifacts are in scope: `SKILL.md`, `README.md`, `scripts/`, `templates/`, `schemas/`, `references/`, and `fixtures/`. |
| 6 | `SKILL.md` uses valid frontmatter with a stable placeholder name, not a final package name. |
| 7 | `README.md` describes basic usage, scope, and limits without promising final publication or complete functionality. |
| 8 | `references/datoschile-observed-decisions.md` documents observed decisions so DatosChile remains a reference, not an implicit dependency. |
| 9 | No functional scripts are created yet; `scripts/` is structure only, preserved with `.gitkeep` if needed. |
| 10 | `templates/`, `schemas/`, and `fixtures/` are structure only, preserved with `.gitkeep` if needed. |
| 11 | No OpenCode-specific or other provider-specific metadata is included in this feature. |
| 12 | Implementation is non-destructive: existing files are not overwritten without an explicit decision. |
| 13 | Verification does not require `node scripts/validate-skill-package.mjs` if that script does not exist yet. |

## Intent And User Outcome

Create the minimum distributable skill skeleton so later features can add scripts, templates, schemas, fixtures, validation, and provider adapters without reorganizing the package structure.

After this feature, the repository has a portable package shape and public metadata for the future skill, while making clear that the skill is not functionally complete yet.

## Scope

Create or ensure the following root-level artifacts exist:

- `SKILL.md`
- `README.md`
- `scripts/`
- `templates/`
- `schemas/`
- `references/`
- `fixtures/`
- `references/datoschile-observed-decisions.md`

Empty directories may be preserved with `.gitkeep` or an equivalent minimal marker. Such marker files must not imply completed functionality.

## Out Of Scope

- Implementing CLI scripts.
- Creating functional harness templates.
- Defining the placeholder syntax for templates.
- Creating JSON Schemas for manifest or feature tracking.
- Creating complete fixtures or end-to-end acceptance coverage.
- Creating `.agent-harness/manifest.json` or checksum ownership behavior.
- Creating OpenCode or other provider adapters.
- Selecting the final package name.
- Publishing to `skill.sh`.

The exact template inventory and placeholder contract are intentionally left to feature 2, `create_base_templates`.

## CLI, File, And Manifest Contracts

No new CLI contract is introduced by this feature.

`SKILL.md` must contain valid frontmatter with:

```yaml
---
name: <placeholder-package-name>
description: <portable description>
---
```

The `name` value must be treated as a placeholder and must not be presented as the final package name. The description must describe a skill that installs, configures, and safely updates agent harnesses across repositories without depending on one provider.

`README.md` must state that the package is an in-progress distributable skill skeleton and must not claim that install, update, validation, or publication flows already work.

`references/datoschile-observed-decisions.md` must document that DatosChile-derived decisions are evidence for generalizing the harness, not required behavior for every target repository.

No manifest is created or updated in this feature.

## Non-Destructive And Failure Behavior

- Existing files must not be overwritten silently.
- If an intended file already exists with incompatible content, implementation must stop or report the conflict rather than replacing it.
- Existing directories may be reused only to add missing in-scope skeleton files without altering unrelated content.
- No file may introduce absolute developer-machine paths, secrets, or DatosChile-only assumptions into distributable artifacts.
- Provider-specific paths such as `.opencode/agents/` must not be created by this feature.

## Implementation Constraints And Required Skills

No specialized external skill is required for implementation.

Implementation must:

- keep the skeleton portable;
- avoid new package dependencies;
- avoid functional placeholders that appear to implement future scripts, templates, schemas, or fixtures;
- keep base package content provider-independent;
- use ASCII unless existing repository context requires otherwise.

## Outcome-Equivalent Decisions Delegated To Implementer

- The implementer may choose `.gitkeep` or another minimal marker for empty directories because the observable outcome is only that the skeleton paths exist without functional content.
- The implementer may choose the exact wording of README sections as long as the README states usage intent, current limits, and non-complete status.
- The implementer may choose the exact placeholder package name as long as it is stable, valid in `SKILL.md` frontmatter, and clearly not final.
- The implementer may choose local helper commands for verification because no new product CLI behavior is specified by this feature.

These delegated decisions cannot change the required file set, provider independence, non-destructive behavior, or acceptance outcomes.

## Repository Knowledge Impact

This feature records the initial package boundary for the distributable skill. It does not change durable architecture, conventions, verification policy, or checkpoints by itself.

The skeleton should make visible that future generated harnesses are based on this repository's documented harness pattern:

- `AGENTS.md`
- durable docs under `docs/`
- progress tracking under `progress/`
- required `feature_list.json` and `CHECKPOINTS.md`
- base agents such as leader, spec-builder, implementer, reviewer, and explorer
- future manifest ownership and checksums
- future provider adapters, starting with OpenCode in a later feature

The reference to DatosChile must remain documented as source evidence only, so future templates do not accidentally embed DatosChile-specific assumptions.

## Acceptance Criteria

- `SKILL.md` exists with valid `name` and `description` frontmatter.
- `README.md` exists and accurately describes the skeleton's current scope and limits.
- Only necessary skeleton artifacts are created: `scripts/`, `templates/`, `schemas/`, `references/`, `fixtures/`, and required minimal marker/reference files.
- `references/datoschile-observed-decisions.md` exists and frames DatosChile as reference evidence, not a required target-repository architecture.
- No provider-specific metadata or provider-specific paths are introduced.
- No functional scripts, templates, schemas, fixtures, manifest, or validation CLI are added prematurely.
- Portable package validation for this feature passes: created artifacts contain no absolute local paths, obvious secrets, or DatosChile-only assumptions.

## Verification

Required verification for this feature:

```bash
node .agents/scripts/refresh-skill-registry.mjs
```

Also verify:

- changed JSON parses if `feature_list.json` is modified;
- created Markdown contains no broken local paths introduced by this feature;
- created distributable artifacts contain no absolute developer-machine paths or obvious secrets;
- no provider-specific files or metadata were added;
- the acceptance criteria above are satisfied.

Do not require `node scripts/validate-skill-package.mjs` for this feature if that script does not exist yet. Full package validation belongs to feature 13.

## Risks And Unknowns

- The final package name remains undecided.
- Full portable package validation depends on a later feature.
- Template contracts and exact template inventory are not defined here and must be specified under feature 2.
- Schema contracts are not defined here and must be specified when manifest and feature-list validation are implemented.
