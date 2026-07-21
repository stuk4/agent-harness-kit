# Feature 18: Prepare GitHub-Ready Skill Repository Layout

## Intent And User Outcome

Prepare this repository for manual publication on GitHub as a public Agent
Skills repository while keeping the installable skill cleanly separated from
the development harness used to build it.

The user outcome is a repository that can be uploaded or pushed to GitHub and
shared as a skills CLI source, with the actual installable skill located under:

```text
skills/agent-harness-kit/
```

The root repository remains the public project/development container. It may
contain public documentation, license, GitHub Actions, and a minimal sanitized
development harness, but it must not expose full internal progress archives,
secrets, local machine paths, active local state, or unsupported publication
commands.

This feature prepares files for publication only. It must not create a GitHub
repository, add or change a remote, push commits, create releases, call a
registry, or execute any remote publication command.

## Sources To Verify

Implementation must verify the current behavior and wording against these
sources before changing installation or publication contracts:

1. Vercel Agent Skills guide:
   `https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context`
2. skills CLI docs: `https://skills.sh/docs/cli`
3. skills FAQ: `https://skills.sh/docs/faq`
4. Agent Skills specification: `https://agentskills.io/specification`
5. Vercel changelog:
   `https://vercel.com/changelog/introducing-skills-the-open-agent-skills-ecosystem`
6. Public example repository: `https://github.com/clerk/skills`
7. Public example skill page:
   `https://www.skills.sh/coreyhaines31/marketingskills/site-architecture`

Source conclusions already gathered for this spec:

- Official sources describe a skill as a directory containing at minimum a
  `SKILL.md` file.
- `SKILL.md` frontmatter requires `name` and `description`.
- The `name` field must be lowercase alphanumeric plus hyphens, 1-64
  characters, and must match the parent directory name.
- Optional supporting resources may include directories such as `scripts/`,
  `references/`, and `assets/`; this repository also uses `templates/`,
  `schemas/`, and `fixtures/` as package resources for its own product.
- Official sources document installing from GitHub sources with the skills CLI,
  including `npx skills add <owner/repo>` style usage.
- The Vercel guide and observed skills pages document targeting a specific skill
  in a multi-skill repository with `--skill <name>`, for example:

  ```bash
  npx skills add https://github.com/coreyhaines31/marketingskills --skill site-architecture
  ```

- Official sources and the skills CLI docs do not require all skills to live
  under a `skills/` directory. That is an observed public repository convention,
  not a mandatory spec rule.
- `https://github.com/clerk/skills` is an observed example of a repository using
  a `skills/` tree with multiple skill directories.
- Official sources do not document a `publish` command for `skills.sh`. Public
  listing/discovery is described as Git hosting plus installation telemetry.

If current official sources contradict these conclusions during implementation,
the implementation must stop and report the contradiction instead of inventing
or silently changing a publication contract.

## Scope

This feature must:

1. Move the installable skill package from repository root into
   `skills/agent-harness-kit/`.
2. Keep `agent-harness-kit` as the skill name and ensure
   `skills/agent-harness-kit/SKILL.md` frontmatter `name` matches the parent
   directory.
3. Make `skills/agent-harness-kit/` self-contained for installation and local
   package validation, including current package resources:

   ```text
   SKILL.md
   README.md
   scripts/
   templates/
   schemas/
   references/
   fixtures/
   ```

4. Move product resources such as `templates/providers/opencode/` into the
   installable package because they are part of what the skill installs or uses.
5. Keep the repository root as the GitHub/development container, with public
   project documentation, license, GitHub workflow, and a minimal public-safe
   harness.
6. Add a root `LICENSE` file using the MIT license.
7. Replace root README license wording such as `License: TBD` with MIT license
   wording.
8. Add or update `.gitignore` so local/generated/private artifacts are not
   published accidentally.
9. Add a safe GitHub Actions workflow, for example
   `.github/workflows/validate.yml`, that runs local validation checks only.
10. Add `CONTRIBUTING.md` and `SECURITY.md` as minimal GitHub community files.
11. Update root documentation to explain:
    - the repository is a GitHub/development container;
    - the installable skill lives under `skills/agent-harness-kit/`;
    - publication is manual GitHub hosting plus sharing the repo coordinate;
    - installation should use the verified skills CLI form.
12. Update the package README under `skills/agent-harness-kit/` to explain usage
    of the skill itself: inspect, plan, render, dry-run/apply, update, and
    validate.
13. Adjust script path resolution so scripts continue to work from the new skill
    package root and do not accidentally depend on the old repository root.
14. Adjust package validation so it validates `skills/agent-harness-kit/` as the
    package root and still catches finalized metadata errors, local paths,
    obvious secrets, unsafe placeholders, and obsolete publication commands.
15. Preserve all target-repository harness safety behavior and generated-output
    contracts.

## Public Development Harness Policy

The user chose to publish a minimal clean development harness rather than the
complete internal implementation history.

The public root may keep these development-harness files when they are clean and
safe:

```text
AGENTS.md
CHECKPOINTS.md
feature_list.json
docs/
progress/current.md
.opencode/
opencode.json
```

The public root must not publish the full internal progress/report history. At
minimum:

- `progress/current.md` must be idle/no-active-feature in the public-ready
  state except while a local implementation is actively running.
- `progress/archive/` report history must not be part of the public source tree
  intended for GitHub publication; keep at most an empty placeholder such as
  `.gitkeep` if the directory is needed.
- `progress/history.md` may be reduced to a minimal public-safe history or
  bootstrap history instead of the full internal feature log.
- `feature_list.json` may be reduced to a public bootstrap/sanitized backlog
  rather than the full internal feature history, provided the implementation
  does not break the local review/closeout workflow before the feature is
  approved.
- `.opencode/` is a development harness for this repository, not part of the
  installable skill. It must not be copied under `skills/agent-harness-kit/`.
- `.opencode/` and `opencode.json`, if kept in the public root, must contain no
  secrets, private local paths, personal account data, or non-portable local
  configuration.

Because local closeout reports may still be produced during this feature,
implementation may use `.gitignore` rules or another explicit public-safety
mechanism so future local reports are not accidentally added to the public GitHub
tree. The final implementation report must explain exactly how the public
harness is kept minimal without preventing the normal review and closeout flow.

## Out Of Scope

This feature does not:

1. Create a GitHub repository.
2. Add, remove, or modify Git remotes.
3. Commit or push changes.
4. Create GitHub releases.
5. Register with a marketplace or call a remote registry.
6. Execute `npx skills add` against a remote repository.
7. Add a remote `publish`, `upload`, or deployment command.
8. Choose a real public `<owner>/<repo>` coordinate.
9. Change the skill name away from `agent-harness-kit`.
10. Change target-repository manifest ownership, checksum safety, update
    preservation, provider behavior, or generated harness contracts except for
    internal package-root path resolution required by the migration.
11. Add new AI providers.
12. Require `skills.sh` availability for local validation or local script usage.
13. Add `CODE_OF_CONDUCT.md` unless separately requested.

## CLI, File, And Manifest Contracts

### Repository Layout Contract

The public-ready repository layout must be equivalent to:

```text
repo-root/
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── SECURITY.md
├── .gitignore
├── .github/
│   └── workflows/
│       └── validate.yml
├── AGENTS.md
├── CHECKPOINTS.md
├── feature_list.json
├── docs/
├── progress/
│   ├── current.md
│   ├── history.md          # minimal/sanitized public history, if kept
│   └── archive/            # no internal report history intended for public GitHub
├── .opencode/              # optional public-safe development harness only
├── opencode.json           # optional public-safe provider config only
└── skills/
    └── agent-harness-kit/
        ├── SKILL.md
        ├── README.md
        ├── scripts/
        ├── templates/
        ├── schemas/
        ├── references/
        └── fixtures/
```

Implementation may keep additional public documentation files if they are
accurate, safe, and do not duplicate the installable package in a confusing way.

### Skill Package Contract

`skills/agent-harness-kit/SKILL.md` must start with valid Agent Skills
frontmatter:

```yaml
---
name: agent-harness-kit
description: <non-empty description that explains when agents should use it>
---
```

The `name` value must match the parent directory `agent-harness-kit`.

Package resources required for the existing product must live under
`skills/agent-harness-kit/` or be referenced through a documented safe package
root resolution mechanism. Active package behavior must not depend on incidental
repository-root paths.

### Installation Documentation Contract

The root README and package README must document only verified installation
forms. The preferred current form for a multi-skill repository is:

```bash
npx skills add https://github.com/<owner>/<repo> --skill agent-harness-kit
```

If current official docs verify direct tree-path installation, docs may also
mention:

```bash
npx skills add https://github.com/<owner>/<repo>/tree/main/skills/agent-harness-kit
```

The placeholder `<owner>/<repo>` must remain until the user creates or chooses a
real public GitHub repository coordinate.

The docs must not present these as current contracts:

```bash
skill publish ...
skill install ...
skill update ...
```

Historical mentions in archived specs are acceptable only when clearly
historical and not active user guidance.

### GitHub Actions Contract

The workflow must:

- run on safe local repository contents only;
- not publish, deploy, upload, or create releases;
- not require repository secrets;
- run package validation against `skills/agent-harness-kit/`;
- run syntax checks and focused tests relevant to changed scripts;
- avoid mutating source fixtures or committing generated outputs.

### `.gitignore` Contract

`.gitignore` must exclude local/generated/private artifacts such as:

```text
node_modules/
.env
.env.*
*.log
coverage/
dist/
tmp/
.cache/
.DS_Store
.agent-harness/
progress/archive/*
```

The exact list may be adjusted, but it must not hide required public source
artifacts such as:

```text
skills/
.github/
templates/
fixtures/
schemas/
references/
docs/
AGENTS.md
CHECKPOINTS.md
feature_list.json
```

If `.opencode/` remains public, `.gitignore` must not accidentally ignore the
specific public-safe files the user intends to publish. If provider-local files
inside `.opencode/` are unsafe, ignore only those unsafe local artifacts rather
than the installable package templates under `skills/agent-harness-kit/`.

### Manifest Contract

No target-repository manifest schema change is introduced. Existing manifest
ownership and checksum rules continue to apply to generated target repositories.
Moving this repository's package root must not weaken apply/update validation,
manifest updates, or checksum comparisons.

## Failure And Non-Destructive Behavior

- If official source verification fails or contradicts the documented install
  examples, implementation must stop and report the contradiction.
- If moving resources would require changing target-repository behavior beyond
  package-root path resolution, implementation must stop and report the needed
  decision.
- If the repository contains secrets, private local paths, or personal provider
  config in files intended for GitHub, implementation must remove, ignore, or
  report them before acceptance.
- If `feature_list.json` or `progress/` sanitization would prevent the normal
  local review/closeout workflow, implementation must preserve the workflow and
  document the public-safety mechanism instead of silently breaking closeout.
- Dry-run/planning semantics for target repositories remain unchanged.
- Existing unmanaged target files remain conflicts rather than implicit
  adoptions or overwrites.
- User-modified managed target files remain conflicts when current checksums do
  not match the manifest.
- CI must not write to target repositories except disposable fixtures or temp
  copies used by existing tests.
- No remote publication command may be added or run.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

1. Re-verify the Sources To Verify before changing installation docs.
2. Keep the installable package self-contained under `skills/agent-harness-kit/`.
3. Preserve local execution without requiring `skills.sh` availability.
4. Keep `SKILL.md` concise enough to act as an agent entrypoint.
5. Do not add broad `allowed-tools` frontmatter pre-approvals.
6. Keep `templates/providers/opencode/` package-owned and installable; do not
   confuse it with root `.opencode/` development harness files.
7. Use deterministic file ordering and path resolution in scripts/tests.
8. Prefer Node built-ins and existing test style.
9. Do not add dependencies unless the implementation report justifies why they
   are necessary and safe for distribution.
10. Update docs and tests together when CLI invocation paths change.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- exact README section order and wording, as long as the root-vs-package
  boundary and installation commands are clear;
- whether `validate-skill-package.mjs` accepts `--root <path>`, uses current
  working directory, or supports both, provided the documented command is stable
  and tests cover it;
- names and decomposition of internal path-resolution helpers;
- exact GitHub Actions job names and Node setup details, provided the workflow
  runs safe local checks only and does not require secrets;
- exact `.gitignore` patterns for equivalent local/generated artifacts, provided
  required source files remain publishable;
- whether to keep a minimal `progress/history.md` or an empty/bootstrap version,
  provided full internal report archives are not part of the public-ready source
  tree;
- whether `feature_list.json` is a minimal bootstrap file or a sanitized public
  backlog, provided it remains valid JSON and does not break review/closeout
  before approval.

These choices are outcome-equivalent because they do not change the selected
package root, package name, MIT license, manual publication boundary, skills CLI
install model, public harness-minimization policy, or target-repository safety
contracts.

The implementer may not decide:

- to keep the installable skill at repository root;
- to rename `agent-harness-kit`;
- to choose a license other than MIT;
- to add or run a remote publication command;
- to copy root `.opencode/` into the installable skill package;
- to publish full internal progress/archive reports as part of the public-ready
  source tree;
- to weaken non-destructive install/update behavior;
- to invent an installation command not backed by current sources.

## Repository Knowledge Impact

This feature records durable package-publication decisions:

- the repository root is the GitHub/development container;
- the installable skill package root is `skills/agent-harness-kit/`;
- the package name remains `agent-harness-kit` and matches the parent directory;
- the selected license is MIT;
- the recommended multi-skill repository install form is
  `npx skills add https://github.com/<owner>/<repo> --skill agent-harness-kit`,
  subject to source verification at implementation time;
- root `.opencode/` is development harness material, not installable package
  material;
- the public root harness should be minimal/sanitized rather than a full internal
  progress archive;
- publication remains manual GitHub hosting and sharing, with no publish command.

Implementation will likely require repository-steward review because it changes
durable architecture, conventions, verification policy, and possibly checkpoints.

## Acceptance Criteria

Feature acceptance from `feature_list.json`:

1. The installable skill is self-contained under `skills/agent-harness-kit` with
   `SKILL.md` name matching its parent directory and current resources moved or
   referenced safely.
2. Root repository files document the GitHub publication model, MIT license,
   validation workflow, and skills CLI installation without adding any remote
   publish command.
3. Internal development harness files are reduced to a minimal public-safe state
   or ignored, with no `progress/archive` history, secrets, local paths, or
   active local state intended for publication.
4. `.gitignore` and GitHub Actions preserve required source artifacts while
   excluding local/generated/private artifacts and running only safe validation
   checks.
5. Package validation and relevant tests pass against the new
   `skills/agent-harness-kit` package root without weakening manifest, checksum,
   provider, or non-destructive target-repository behavior.

Expanded observable acceptance:

1. Repository root no longer acts as the installable skill package root.
2. `skills/agent-harness-kit/SKILL.md` exists and has frontmatter
   `name: agent-harness-kit`.
3. The skill package includes or can resolve all required resources from within
   `skills/agent-harness-kit/`.
4. Root README clearly distinguishes root repository development files from the
   installable skill package.
5. Package README documents safe local usage of inspect/plan/render/apply/update
   and validation commands from the new layout.
6. Root `LICENSE` exists and contains MIT license text.
7. `README.md` no longer says `License: TBD`.
8. `CONTRIBUTING.md` and `SECURITY.md` exist with minimal accurate guidance.
9. `.github/workflows/validate.yml` exists and does not publish, deploy, upload,
   create releases, or require secrets.
10. `.gitignore` excludes local/generated/private artifacts and does not exclude
    required public source artifacts.
11. `progress/archive/` internal reports are not part of the public-ready source
    tree except an optional placeholder.
12. `progress/current.md`, if kept, is idle in the public-ready state.
13. `feature_list.json`, if kept public, is valid JSON and minimal/sanitized
    according to the public development harness policy.
14. Root `.opencode/`, if kept public, contains no secrets, local absolute paths,
    or personal provider configuration.
15. Documentation uses verified `skills` CLI installation wording and does not
    invent `skill publish` or equivalent commands.
16. The placeholder `<owner>/<repo>` remains explicitly unresolved until the user
    creates a public GitHub repository.
17. `validate-skill-package.mjs` validates the new package root and catches
    active placeholder metadata, obsolete skeleton/future status, obvious
    secrets, obvious local paths, invalid frontmatter, and obsolete legacy skill
    commands.
18. Relevant tests for package validation/path migration pass.
19. Existing harness apply/update/manifest/checksum/provider behavior is not
    weakened.
20. No remote publication, GitHub push, release, marketplace registration, or
    remote install command is run.

## Verification

Required verification for implementation:

1. Refresh the skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Re-verify the Sources To Verify and record current findings in the
   implementation report.
3. Parse changed JSON files, including `feature_list.json` if touched.
4. Parse `skills/agent-harness-kit/SKILL.md` frontmatter and confirm:
   - `name` is exactly `agent-harness-kit`;
   - parent directory is exactly `agent-harness-kit`;
   - `description` is non-empty and within Agent Skills limits;
   - `name` satisfies lowercase/hyphen rules.
5. Run syntax checks for every changed `.mjs` file:

   ```bash
   node --check <changed-file>.mjs
   ```

6. Run focused tests for changed script/path/package-validation behavior.
7. Run package validation against the new package root using the documented
   command.
8. Confirm changed Markdown has no broken local links introduced by this feature.
9. Search active docs for forbidden active current-use strings:
   - `<placeholder-package-name>`;
   - `<skill-package-name>`;
   - `License: TBD`;
   - `Usage (future)`;
   - `not yet functional`;
   - active `skill publish`, `skill install`, or `skill update` commands.
10. Confirm remaining `<owner>/<repo>` placeholders are intentional and documented
    as future public GitHub coordinates.
11. Confirm no obvious secrets, private keys, tokens, or absolute developer-machine
    paths are present in public-ready artifacts.
12. Confirm `.github/workflows/validate.yml` contains no deploy/publish/release
    behavior and references no repository secrets.
13. Confirm `.gitignore` does not exclude required source artifacts such as
    `skills/`, `.github/`, `schemas/`, `templates/`, `fixtures/`, `references/`,
    or public docs.
14. Confirm `progress/archive/` public-ready contents are empty or placeholder-only
    and that any local closeout reports are ignored or otherwise excluded from
    publication intent.
15. Confirm existing target-repository safety tests relevant to touched scripts
    still pass, especially if path resolution changed.
16. Confirm no remote publication/upload/push/release/install command was run.

## Risks And Unknowns

1. The final public GitHub `<owner>/<repo>` coordinate is intentionally unknown.
2. `skills/<name>/` is an observed public convention, not a formal requirement;
   implementation must not overclaim it as mandatory.
3. Moving package resources can break relative path assumptions if scripts or
   tests still assume the repository root is the package root.
4. Sanitizing `feature_list.json` and `progress/` must be balanced against the
   local review/closeout workflow used by this repository.
5. Existing untracked or historical files may need careful classification as
   public source, ignored local state, or removed internal history.
6. GitHub Actions should remain simple and safe; adding CI must not create an
   accidental publication or deployment pathway.
7. Future changes in `skills.sh` CLI behavior may require documentation updates;
   this feature should cite sources and avoid claims beyond verified behavior.
