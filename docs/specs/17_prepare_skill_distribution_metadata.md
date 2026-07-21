# Feature 17: Prepare Distributable Skill Metadata And Installation Documentation

## Intent And User Outcome

Prepare this repository to be used and shared as a real Agent Skills package,
rather than a skeleton with placeholder distribution text. The user outcome is
that an agent can read `SKILL.md`, understand when and how to use the package to
install or update harnesses, and that the repository owner can manually publish
or share the repository as an installable skill package using verified Agent
Skills and `skills` CLI documentation.

The feature must not publish the repository, contact a registry, or make remote
publication decisions. The user will upload or expose the repository manually.
This feature prepares the files, metadata, and local validation needed before
that manual step.

## Current Evidence

- `SKILL.md` currently uses `name: <placeholder-package-name>` and still says
  the package is a skeleton whose install, update, validation, and publication
  flows are not functional.
- `README.md` currently describes scripts, templates, schemas, and fixtures as
  placeholders for future work even though those artifacts now exist.
- `SPEC.md` currently refers to `skill.sh` and placeholder commands such as
  `skill install <skill-package-name>`, `skill update <skill-package-name>`, and
  `skill publish --name <skill-package-name>`.
- Repository research found no official documentation for `skill.sh` as written;
  the verified ecosystem is `skills.sh` and the `skills` CLI.
- Verified sources for implementation:
  - Vercel Knowledge Base:
    `https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context`
  - Skills CLI docs: `https://skills.sh/docs/cli`
  - Skills FAQ: `https://skills.sh/docs/faq`
  - Vercel changelog:
    `https://vercel.com/changelog/introducing-skills-the-open-agent-skills-ecosystem`
  - Agent Skills specification: `https://agentskills.io/specification`
- Verified source conclusions to preserve:
  - Skills are folders containing `SKILL.md`, with optional supporting files.
  - The Agent Skills `name` field must be lowercase alphanumeric plus hyphens,
    must not start or end with a hyphen, must not contain consecutive hyphens,
    and must match the parent directory name for a packaged skill.
  - Installation is documented with the `skills` CLI, for example
    `npx skills add <owner/repo>`.
  - The Vercel KB and `skills.sh` FAQ state there is no special publish command
    for `skills.sh`; publishing/listing means hosting a Git repository and
    having users install it through the `skills` CLI, with discoverability driven
    by the ecosystem/telemetry rather than a `skill publish` contract.

## Scope

This feature must:

1. Adopt `agent-harness-kit` as the intended package/skill name for repository
   metadata and documentation, provided implementation confirms it satisfies the
   Agent Skills naming rules and does not conflict with a local/package-level
   invariant.
2. Replace active package-name placeholders in product-facing metadata and docs
   that are meant to describe the current distributable package.
3. Update `SKILL.md` so it is the operational entrypoint for agents, including:
   - valid Agent Skills frontmatter using `name: agent-harness-kit`;
   - a description that says what the skill does and when to use it;
   - concise instructions for using the bundled scripts to inspect, plan,
     render, dry-run/apply, update, and validate harnesses;
   - non-destructive safety rules: no unmanaged overwrites, no user-modified
     managed overwrites, manifest/checksum checks before safe updates, and
     dry-run/planning before writes.
4. Update `README.md` so it reflects the current package state, explains how an
   agent/user can use the repository locally, and documents official installation
   through the `skills` CLI after the user has made the repository available.
5. Correct active `skill.sh` distribution wording to the verified `skills.sh` /
   `skills` CLI ecosystem where current package/distribution docs are updated.
6. Document installation with the verified form:

   ```bash
   npx skills add <owner/repo>
   ```

   Use `<owner/repo>` as a placeholder because the user has not yet uploaded the
   repository or provided a final public Git owner/repository coordinate.
7. Document local/Git fallback usage so the skill remains usable without
   depending on `skills.sh` availability.
8. Document that manual publication is the user's responsibility: host the repo,
   share the repo coordinate, and let users install with the `skills` CLI.
9. Remove or demote any active `skill publish`, `skill install`, or `skill
   update` commands that are not backed by the verified sources.
10. Optionally strengthen `validate-skill-package.mjs` and its tests so current
    package metadata fails when it still contains finalized-name placeholders or
    skeleton/future status that contradicts implemented flows.
11. Preserve all existing harness install/update safety behavior and generated
    harness contracts.

## Out Of Scope

This feature does not:

1. Publish, upload, or register the package anywhere.
2. Execute `npx skills add` against a remote repository.
3. Implement a remote registry, marketplace integration, or publication API.
4. Add a `skill publish`, `skill upload`, or equivalent command.
5. Rename the Git repository, create a public Git remote, or choose the future
   `<owner/repo>` coordinate.
6. Add new AI providers for generated harness output.
7. Change target-repository harness file ownership, manifest schema, checksums,
   planning/apply semantics, update safety, or OpenCode provider behavior.
8. Make `skills.sh` required for local package execution or testing.
9. Claim name availability on `skills.sh` beyond what can be verified from
   official docs and local package rules before the repository is public.

## CLI, File, And Manifest Contracts

### Package Metadata And Documentation

Expected package-facing files to update include:

```text
SKILL.md
README.md
```

Implementation may also update these when necessary to keep durable contracts
accurate:

```text
SPEC.md
```

If durable docs change, the leader must run the repository-steward gate after
implementation and before review.

### Agent Skills Metadata Contract

`SKILL.md` must use valid Agent Skills frontmatter. At minimum:

```yaml
---
name: agent-harness-kit
description: <clear description of what the skill does and when agents should use it>
---
```

The description must be specific enough for an agent to activate this skill when
the user asks to install, configure, validate, or safely update an agent harness
in a repository.

If implementation includes optional frontmatter fields, they must be supported
by the Agent Skills specification or clearly documented as ecosystem-specific and
safe. The feature must not add broad `allowed-tools` pre-approvals unless a
separate explicit safety decision authorizes them.

### Distribution Documentation Contract

The package documentation must state that the verified installation path is the
`skills` CLI, for example:

```bash
npx skills add <owner/repo>
```

The documentation must not present these old placeholder commands as active
contracts:

```bash
skill install <skill-package-name>
skill update <skill-package-name>
skill publish --name <skill-package-name>
```

If such strings remain for historical/spec context, they must be clearly marked
as obsolete or historical, not current usage.

### Harness CLI And Manifest Contract

No user-facing harness CLI contract is changed by this feature. Existing scripts
remain the local execution path:

```text
scripts/inspect-repo.mjs
scripts/plan-install.mjs
scripts/render-templates.mjs
scripts/apply-harness.mjs
scripts/update-harness.mjs
scripts/validate-harness.mjs
scripts/validate-skill-package.mjs
```

No manifest schema change is introduced. Target-repository manifests still record
only successfully applied managed files with exact checksums under the existing
rules.

## Failure And Non-Destructive Behavior

- Documentation must not tell agents to write to a target repository before
  inspection, planning, and an explicit dry-run/apply decision.
- Documentation must not authorize overwriting unmanaged target files.
- Documentation must not authorize overwriting user-modified managed files whose
  current checksums differ from manifest checksums.
- Documentation must keep `skills.sh` optional for local execution; if the CLI or
  site is unavailable, local scripts and a cloned repository remain usable.
- If `agent-harness-kit` cannot satisfy Agent Skills naming rules, the
  implementation must block rather than choose another name.
- If official `skills.sh`/`skills` docs contradict this spec during
  implementation, implementation must report the contradiction rather than
  inventing commands.
- If validation finds remaining active placeholders, skeleton/future status, or
  unverified publish commands, implementation must remove, correct, or clearly
  mark them as non-current before acceptance.
- The feature must not add secrets, absolute developer-machine paths, local-only
  publication assumptions, or DatosChile-specific target-repository content to
  distributable artifacts.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

1. Use the verified sources listed in Current Evidence for Agent Skills and
   `skills` CLI behavior.
2. Keep `SKILL.md` concise enough to work as an agent entrypoint; move lengthy
   details to `README.md` or existing references only if needed.
3. Preserve local execution using Node scripts; do not introduce a dependency on
   `skills.sh` for testing or operation.
4. Keep examples provider-independent except where documenting the existing
   OpenCode MVP provider or optional OpenCode LSP support.
5. Do not add broad tool pre-approvals in `SKILL.md` frontmatter.
6. Do not modify target-repository output templates except if needed to remove
   obsolete distribution claims from generated docs; such changes must preserve
   harness behavior and safety.
7. Treat final public Git coordinate `<owner/repo>` as unknown until the user
   uploads the repository.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- exact section order and wording in `SKILL.md` and `README.md`, as long as the
  specified contracts, official sources, and safety rules are clear;
- whether package usage examples are shown as a single happy path or separate
  install/update/validate examples;
- whether placeholder/skeleton enforcement is added to existing package
  validation tests or new focused tests;
- whether to update `SPEC.md` directly for `skill.sh` -> `skills.sh` corrections
  or keep some obsolete mentions only when clearly historical and harmless;
- exact local verification command examples, provided they are commands already
  supported by the repository and do not mutate non-disposable target repos.

These choices are outcome-equivalent because they do not change the package name,
verified distribution channel, manual-publication boundary, harness CLI contracts,
manifest/checksum safety, or acceptance outcomes.

The implementer may not decide:

- to choose a package name other than `agent-harness-kit`;
- to document `skill publish` or another publish/upload command as official;
- to publish or upload the repository;
- to require `skills.sh` for local execution;
- to weaken any non-destructive target-repository safety rule.

## Repository Knowledge Impact

This feature records durable package-distribution decisions:

- the package/skill name is `agent-harness-kit` for metadata and docs;
- current distribution docs should refer to `skills.sh` and the `skills` CLI, not
  `skill.sh`;
- installation examples use `npx skills add <owner/repo>`;
- there is no verified `skill publish` contract; publishing/listing is manual Git
  hosting plus ecosystem discovery/telemetry;
- the repository remains locally usable without `skills.sh`.

Because this corrects durable package-distribution knowledge, implementation will
likely require repository-steward review if `SPEC.md`, architecture,
conventions, verification policy, or checkpoints are changed.

## Acceptance Criteria

Feature acceptance from `feature_list.json`:

1. `SKILL.md` uses the approved `agent-harness-kit` package name and no longer
   describes implemented flows as future skeleton work.
2. README and package documentation explain agent usage, local verification, and
   installation through `npx skills add <owner/repo>` based on verified official
   sources.
3. `skill.sh` placeholder commands are corrected or retired in favor of
   `skills.sh` / `skills` CLI documentation without inventing a publish command.
4. Publication remains a manual user action by hosting and sharing the repo; no
   remote publish command or marketplace integration is implemented.
5. Package validation passes and relevant placeholder, secret, local-path, and
   frontmatter checks cover the finalized metadata.

Expanded observable acceptance:

1. `SKILL.md` frontmatter satisfies the Agent Skills name/description rules and
   uses `name: agent-harness-kit`.
2. `SKILL.md` describes when agents should use the skill and gives enough
   operational direction to run the existing inspect/plan/render/apply/update/
   validate flow safely.
3. `README.md` no longer claims implemented flows are missing future work.
4. Current installation documentation uses `npx skills add <owner/repo>` and
   identifies `<owner/repo>` as the future public Git coordinate supplied after
   the user uploads the repository.
5. Current publication documentation states there is no special verified publish
   command for `skills.sh`; the user publishes by hosting/sharing the repository.
6. Active docs do not present `skill install`, `skill update`, or `skill publish`
   placeholder commands as current contracts.
7. The verified source URLs are cited in package docs or implementation report.
8. `validate-skill-package.mjs` still validates required structure, frontmatter,
   fixtures, local path hazards, and secret hazards.
9. If package validation is strengthened, tests cover valid finalized metadata
   and invalid placeholder/skeleton metadata.
10. No target-repository non-destructive behavior, manifest ownership rule, or
    checksum rule is weakened.
11. No remote publication command is run or added as product behavior.
12. No local absolute paths, secrets, or DatosChile-specific target content are
    added to distributable artifacts.

## Verification

Required verification for implementation:

1. Refresh the skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Confirm changed Markdown has no broken local links introduced by this feature.
3. Parse `SKILL.md` frontmatter and verify:
   - `name` is exactly `agent-harness-kit`;
   - `description` is non-empty and within Agent Skills limits;
   - the name satisfies lowercase/hyphen constraints.
4. Parse changed JSON files, including `feature_list.json` if touched during
   implementation.
5. Run syntax checks for changed `.mjs` files:

   ```bash
   node --check <changed-file>.mjs
   ```

6. If `validate-skill-package.mjs` or related tests change, run focused package
   validation tests.
7. Run package validation:

   ```bash
   node scripts/validate-skill-package.mjs
   ```

8. Search changed active docs for unresolved current-use placeholders, including:
   - `<placeholder-package-name>`;
   - `<skill-package-name>`;
   - `Usage (future)`;
   - claims that implemented flows are not functional;
   - active `skill install`, `skill update`, or `skill publish` commands.
9. Confirm any remaining placeholder strings are either historical/spec context
   or intentionally unresolved future public Git coordinates such as
   `<owner/repo>`.
10. Confirm current installation/publishing guidance matches the verified sources
    listed in this spec.
11. Confirm no secrets, absolute developer-machine paths, local-only publication
    assumptions, or DatosChile-specific target content were added.
12. Confirm no remote publication/upload command was run.

## Risks And Unknowns

1. `agent-harness-kit` can be verified against format rules now, but public
   discoverability or collision on `skills.sh` may not be fully knowable until
   the user hosts the repository and users install it.
2. `skills.sh` may evolve after this feature; docs should cite source URLs and
   avoid overclaiming behavior beyond the verified current docs.
3. Updating `SPEC.md` from `skill.sh` to `skills.sh` may reveal additional
   historical references that need careful wording rather than blanket removal.
4. Strengthening package validation may expose older fixture/spec placeholders;
   implementation must distinguish active package metadata from historical spec
   examples.
