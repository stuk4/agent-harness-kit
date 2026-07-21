# Feature 20: Clean Git History Before Public Repository Release

## Intent And User Outcome

The user wants the existing private GitHub repository to be ready for a later
manual visibility change to public without exposing the previous commit
history through the public `main` or `dev` branches.

After this feature is implemented, the visible branch history on `origin` is a
single clean commit named exactly:

```text
Initial public release
```

Both `main` and `dev` point to that same commit. No other `origin` branches and
no local or remote tags remain. The user will change the repository visibility
to public manually after reviewing the result.

This is an explicitly approved destructive repository-maintenance operation for
this repository. It is not a change to the installable `agent-harness-kit`
skill behavior and does not weaken target-repository manifest, checksum, or
non-destructive harness behavior.

## Approved Assumptions

1. The implementer is authorized to perform a complete Git cleanup: create a
   new Git history from the current working-tree snapshot, leave only `main`
   and `dev`, push both with `--force-with-lease` to `origin`, and delete all
   other `origin` branches and all local/remote tags.
2. No backup is required before the cleanup. The implementer must not create a
   backup as part of this feature unless the user gives a new explicit
   instruction outside this spec.
3. Current staged, unstaged, and untracked non-ignored files are included in the
   new initial commit. Ignored untracked files remain excluded. Already tracked
   ignored files remain governed by Git's normal tracked-file behavior and are
   included if present in the index/working tree.
4. All remote branches on `origin` other than `main` and `dev` are deleted.
5. All local and remote tags are deleted.
6. The initial commit message is exactly `Initial public release`.
7. `main` and `dev` point to the same commit after the cleanup.
8. No secret scan or sensitive-data review is required before cleaning history.
   If historical secrets existed, rotating them remains outside this feature.
9. Only the `origin` remote may be used for remote mutation. If `origin` does
   not exist or does not point to GitHub, the implementation blocks.
10. Repository visibility is not changed. The user manually makes the GitHub
    repository public after this feature.
11. Final verification confirms branch and tag state only; package validation,
    product tests, and secret scanning are not required by this feature.

## Scope

- Inspect Git remote/branch/tag state only as needed to execute the cleanup
  safely.
- Create an orphan branch from the current working-tree snapshot.
- Commit the full non-ignored current snapshot as a single initial commit.
- Replace local `main` with the clean commit.
- Create or replace local `dev` so it points exactly to local `main`.
- Force-update `origin/main` and `origin/dev` using `--force-with-lease`.
- Delete every other branch on `origin`.
- Delete every local and remote tag.
- Prune local remote-tracking references after remote deletion.
- Optionally expire local reflogs and prune unreachable objects after the
  remote cleanup has succeeded, if the implementer uses equivalent Git commands
  and this does not change the approved branch/tag outcome.

## Public Snapshot Contents

The clean initial commit is a snapshot of this whole repository, not only the
installable skill package. The public repository intentionally contains both:

1. the installable skill package under `skills/agent-harness-kit/`; and
2. the repository-root development harness used to build and maintain that
   skill.

The root development harness is visible on GitHub as repository maintenance
material, but it is not the package installed by the `skills` CLI. The package
installed by the verified command remains `skills/agent-harness-kit/`.

Unless ignored by `.gitignore` or absent from the current snapshot, the clean
commit is expected to include the public/minimal root harness artifacts such as:

```text
AGENTS.md
CHECKPOINTS.md
feature_list.json
docs/architecture.md
docs/conventions.md
docs/verification.md
docs/specs/*.md
progress/current.md
progress/history.md
progress/archive/.gitkeep
.opencode/
opencode.json
```

The clean commit must continue to exclude files ignored by the existing public
safety policy, such as generated/local reports and local registry output:

```text
progress/impl_*.md
progress/review_*.md
progress/steward_*.md
progress/explore_*.md
progress/research_*.md
progress/archive/* except progress/archive/.gitkeep
.agents/skill-registry.md
```

Because the user explicitly approved including staged, unstaged, and untracked
non-ignored files, the implementer must treat `git status --short --branch` as
the source of truth for what will be captured before creating the orphan commit.
The implementer should report this status in the implementation evidence so the
user can see which root harness and skill files entered the clean public
snapshot.

## Out Of Scope

- Creating a backup, bundle, duplicate clone, or archive.
- Scanning the current tree or old history for secrets.
- Rotating credentials, tokens, API keys, or other secrets.
- Creating a new GitHub repository.
- Changing repository visibility from private to public.
- Changing GitHub repository settings, such as default branch or branch
  protection rules.
- Creating releases, packages, deployments, uploads, marketplace entries,
  `skills.sh` publication, or any publish/release/deploy command.
- Changing product files, skill package files, templates, schemas, manifests,
  CLI contracts, or harness behavior unless needed only because those files are
  already part of the current snapshot being committed.

## CLI, File, And Manifest Contracts

This feature has no product CLI, target-repository file, schema, or manifest
contract changes.

The only externally observable contract is the Git repository state after the
cleanup:

- local `main`, local `dev`, `origin/main`, and `origin/dev` exist;
- all four refs resolve to the same commit;
- that commit is the single visible commit on those branches;
- the commit subject is exactly `Initial public release`;
- no local tags remain;
- no remote tags remain on `origin`;
- no remote branches remain on `origin` other than `main` and `dev`.

## Failure And Destructive Behavior

This feature is destructive by design. The approved destructive operations are:

- replacing local branch history for `main` and `dev`;
- force-updating `origin/main` and `origin/dev` with `--force-with-lease`;
- deleting all non-`main`/`dev` branches on `origin`;
- deleting all local and remote tags;
- optionally pruning local unreachable objects after successful remote cleanup.

The implementer must block and report exact evidence before remote mutation if:

- `origin` does not exist;
- `origin` does not point to GitHub, identified by a GitHub HTTPS or SSH remote
  URL such as `https://github.com/...` or `git@github.com:...`;
- Git cannot create the orphan commit from the current snapshot;
- the working tree contains no committable content;
- local Git state prevents branch replacement in a way that would require
  deleting files outside normal Git branch mechanics.

The implementer must block and report exact evidence after attempted remote
mutation if:

- `git push --force-with-lease` fails for `main` or `dev`;
- GitHub rejects deletion of an extra branch because it is the default branch,
  protected branch, or otherwise server-protected;
- deleting tags fails;
- final verification shows any mismatch with the acceptance criteria.

The implementer must not fix protected/default branch failures by changing
GitHub repository settings. If such a failure occurs, the feature remains
blocked until the user resolves the GitHub setting manually or approves a new
feature/decision.

This feature does not promise forensic erasure. GitHub, local backups, forks,
caches, pull-request refs, or previously cloned repositories may retain old
objects outside the visible `main`/`dev` branch and tag state governed here.

## Required Command Order

The implementer may use exact or outcome-equivalent Git commands, but must keep
this observable order: preflight, create clean commit, update `main`/`dev`, push
approved branches, delete disallowed refs, prune, verify.

### 1. Preflight Evidence

Confirm the current directory is the intended Git repository and capture current
state:

```bash
git status --short --branch
git remote -v
git remote get-url origin
git branch --show-current
git branch --format="%(refname:short)"
git branch -r --format="%(refname:short)"
git tag -l
git ls-remote --heads origin
git ls-remote --tags origin
```

Blocking checks in this step:

- `git remote get-url origin` must succeed.
- The `origin` URL must be a GitHub URL.

### 2. Create The Clean Snapshot Commit

Create an orphan branch, stage the whole current non-ignored snapshot, and
create the single initial commit:

```bash
git switch --orphan clean-public-history
git add -A
git commit -m "Initial public release"
```

If `git switch --orphan` is unavailable, `git checkout --orphan
clean-public-history` is an allowed equivalent.

The commit command must produce a commit. If it reports nothing to commit, the
implementer blocks rather than creating an empty commit.

### 3. Replace Local `main` And `dev`

Rename the orphan branch to `main` and force local `dev` to the same commit:

```bash
git branch -M main
git branch -f dev main
```

At this point, verify the local branches match before pushing:

```bash
git rev-parse main
git rev-parse dev
git log --oneline main
git log --oneline dev
```

`git rev-parse main` and `git rev-parse dev` must return the same commit.

### 4. Force-Update Approved Remote Branches

Push exactly `main` and `dev` to `origin` using `--force-with-lease`:

```bash
git push --force-with-lease origin main:main
git push --force-with-lease origin dev:dev
```

Plain `--force` is not allowed unless the user gives a new explicit approval.

### 5. Delete Disallowed Remote Branches

List `origin` branches after the approved pushes:

```bash
git ls-remote --heads origin
```

For every branch on `origin` other than `main` and `dev`, delete it:

```bash
git push origin --delete <branch-name>
```

The implementer must not delete `main` or `dev`. If GitHub rejects deletion of
an extra branch, the implementer reports the exact branch and error.

### 6. Delete Remote Tags

List remote tags:

```bash
git ls-remote --tags origin
```

For every remote tag, delete it with a tag ref path:

```bash
git push origin --delete refs/tags/<tag-name>
```

### 7. Delete Local Tags

List local tags:

```bash
git tag -l
```

For every local tag, delete it:

```bash
git tag -d <tag-name>
```

### 8. Prune Remote-Tracking References

Refresh and prune local references to deleted remote branches/tags:

```bash
git fetch --prune --prune-tags origin
```

If the implementer chooses to remove local unreachable old objects after the
remote state is already correct, these commands are allowed but not a substitute
for branch/tag verification:

```bash
git reflog expire --expire=now --all
git gc --prune=now --aggressive
```

### 9. Final Verification

Run final Git verification:

```bash
git rev-parse main
git rev-parse dev
git rev-parse origin/main
git rev-parse origin/dev
git branch -a
git tag -l
git ls-remote --heads origin
git ls-remote --tags origin
git log --oneline --all
```

Required final state:

- `main`, `dev`, `origin/main`, and `origin/dev` resolve to the same commit.
- `git log --oneline --all` shows only the clean public commit for active refs.
- The clean public commit subject is exactly `Initial public release`.
- `git tag -l` returns no local tags.
- `git ls-remote --tags origin` returns no remote tags.
- `git ls-remote --heads origin` returns only `refs/heads/main` and
  `refs/heads/dev`.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

- Use only Git operations needed for this repository cleanup.
- Do not invoke `gh` or GitHub API commands to change visibility, default
  branch, branch protections, releases, packages, deployments, or marketplace
  state.
- Do not run product validation/build/test commands; this feature verifies Git
  state only.
- Do not edit product files intentionally as part of implementation. Current
  working-tree content may be captured in the clean commit because the user
  explicitly approved including staged, unstaged, and untracked non-ignored
  files.
- Report exact command outputs needed to prove final branch/tag state.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide only internal command mechanics that cannot change
the specified outcome, such as:

- using `git checkout --orphan` instead of `git switch --orphan` if required by
  the installed Git version;
- using a small shell loop or script to iterate extra branches and tags instead
  of typing each deletion command manually;
- choosing equivalent Git listing commands for refs, as long as final evidence
  proves the same branch/tag state;
- whether to run local reflog expiration and garbage collection after remote
  cleanup succeeds.

The implementer may not decide to:

- keep any branch on `origin` other than `main` and `dev`;
- keep any local or remote tag;
- use a different commit message;
- create a backup;
- perform a secret scan and block on its result;
- change repository visibility or GitHub repository settings;
- use plain `--force` instead of `--force-with-lease`;
- publish, release, deploy, upload, or register the skill/repository anywhere.

## Repository Knowledge Impact

Existing durable docs and previous feature specs define publication as manual
Git hosting and prohibit adding/running publish, release, upload, marketplace,
or visibility-changing automation. This feature creates a narrow, explicit,
user-approved exception for Git repository history cleanup on the already
configured `origin` remote.

This exception does not alter the product distribution contract:

- the installable skill remains under `skills/agent-harness-kit/`;
- installation guidance remains based on `npx skills add
  https://github.com/<owner>/<repo> --skill agent-harness-kit` until a real
  public coordinate exists;
- no publish/release/deploy/marketplace command becomes part of the product;
- target-repository non-destructive behavior, manifests, and checksum safety
  remain unchanged.

No durable architecture, conventions, verification policy, or checkpoint update
is required unless implementation discovers active docs that now falsely state
that no remote Git mutation may ever be performed after this explicit feature.

## Acceptance Criteria

1. Local `main` exists, `origin/main` exists, and both point to the same commit.
2. Local `dev` exists, `origin/dev` exists, and both point to the same commit as
   `main`.
3. The shared commit is the only visible commit reachable from `main`, `dev`,
   `origin/main`, and `origin/dev` in normal Git log output.
4. The shared commit subject is exactly `Initial public release`.
5. No local tags remain.
6. No remote tags remain on `origin`.
7. No remote branches remain on `origin` other than `main` and `dev`.
8. If branch/tag deletion or force-with-lease push is blocked by GitHub or Git,
   the implementation reports the exact blocker and does not change repository
   visibility or GitHub settings to work around it.
9. The implementation does not create backups, scan secrets, change visibility,
   publish, release, deploy, upload, or register the repository/skill.

## Verification

Required verification commands after implementation:

```bash
git rev-parse main
git rev-parse dev
git rev-parse origin/main
git rev-parse origin/dev
git branch -a
git tag -l
git ls-remote --heads origin
git ls-remote --tags origin
git log --oneline --all
```

Verification passes only when:

- all four branch refs resolve to one identical commit;
- the commit subject is `Initial public release`;
- no branch other than `main` and `dev` appears in `git ls-remote --heads
  origin`;
- `git tag -l` is empty;
- `git ls-remote --tags origin` is empty.

## Risks And Unknowns

- This is destructive and intentionally proceeds without backup.
- This does not guarantee forensic erasure from GitHub internals, caches,
  previous clones, forks, pull-request refs, backups, or third-party systems.
- If historical commits contained secrets, this feature does not scan for them
  or rotate them.
- Protected branches, default-branch settings, or remote permissions may block
  deletion of extra branches. The implementer must report those blockers rather
  than changing GitHub settings.
