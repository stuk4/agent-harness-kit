# Feature 14: Add Fixtures And End-To-End Acceptance Coverage

## Intent And User Outcome

Add real, minimal target-repository fixtures and acceptance coverage that
exercises the harness install/update pipeline end to end without mutating the
fixture sources.

The user outcome is confidence that the skill can install and safely update a
harness in representative backend, frontend, and generic repositories, and that
the distributable package is no longer invalid solely because `fixtures/` only
contains `.gitkeep`.

Fixtures simulate target repositories. Tests must copy them to temporary
directories before running any command that writes files.

## Scope

1. Add three source fixtures under `fixtures/`:
   - `fixtures/backend-nest/`
   - `fixtures/frontend-next/`
   - `fixtures/generic/`
2. Keep fixtures minimal, static, text-based, and safe for distribution.
3. Add end-to-end acceptance tests that run the install pipeline against
   disposable copies of the fixtures.
4. Validate the initial install flow for at least one fixture copy, and cover
   backend, frontend, and generic fixture presence and basic planning/rendering
   behavior.
5. Validate a user-modified managed-file conflict flow against a disposable copy
   with an installed harness.
6. Verify the source `fixtures/` tree remains unchanged after acceptance tests.
7. Run `validate-skill-package.mjs` and confirm feature 14 resolves the prior
   `fixtures_not_publication_ready` failure unless another real package issue
   exists.

## Out Of Scope

1. Building full Nest, Next, or production application examples.
2. Installing dependencies or committing `node_modules/`.
3. Running fixture application lint/build/test commands.
4. Adding or changing product CLI contracts.
5. Modifying install/update safety rules.
6. Mutating source fixtures during tests.
7. Adding secrets, local absolute paths, DatosChile-specific content, or heavy
   generated artifacts.
8. Creating advanced monorepo or fullstack fixture coverage.

## Fixture Contracts

The source fixture tree must contain:

```text
fixtures/
├── backend-nest/
├── frontend-next/
└── generic/
```

Each fixture must be a small target repository simulation with enough evidence
for the existing scripts to inspect, plan, render, apply, update, and validate a
harness.

### `fixtures/backend-nest/`

Purpose: simulate a backend Node/Nest-like repository.

Required observable properties:

- includes a `package.json` with backend-like dependencies or metadata;
- includes scripts such as `lint`, `build`, and/or `test` when useful for
  detection;
- includes minimal source files under a backend-oriented path such as `src/`;
- does not need to be a complete runnable Nest app.

### `fixtures/frontend-next/`

Purpose: simulate a frontend Next-like repository.

Required observable properties:

- includes a `package.json` with frontend/Next-like dependencies or metadata;
- includes minimal frontend structure such as `app/`, `pages/`, or equivalent;
- may include a small config marker if needed for detection;
- does not need to be a complete runnable Next app.

### `fixtures/generic/`

Purpose: simulate a repository without clear framework-specific signals.

Required observable properties:

- includes minimal project files such as `README.md`;
- avoids backend/frontend-specific dependencies or framework markers;
- is useful for verifying the generic fallback without invented architecture.

## CLI And Pipeline Contracts

Feature 14 must not add new user-facing commands or change existing CLI
contracts. Acceptance tests use existing scripts:

```text
scripts/inspect-repo.mjs
scripts/plan-install.mjs
scripts/render-templates.mjs
scripts/apply-harness.mjs
scripts/update-harness.mjs
scripts/validate-harness.mjs
scripts/validate-skill-package.mjs
```

The initial install flow against a disposable fixture copy must include:

1. optional inspection with `inspect-repo --repo <copy> --json`;
2. deterministic planning with `plan-install --repo <copy> --provider opencode
   --variant auto --json` or equivalent existing supported arguments;
3. rendering to an explicit temporary output directory with
   `render-templates`;
4. a non-mutating `apply-harness --mode dry-run` pass;
5. a writing `apply-harness --mode apply` pass against only the disposable
   copy;
6. read-only `validate-harness --repo <copy> --json`.

The user-modified conflict flow must:

1. install a harness into a disposable fixture copy;
2. modify at least one managed generated prompt/doc file in that copy;
3. run `update-harness --repo <copy> --mode apply --json`;
4. confirm the modified file is preserved;
5. confirm the update reports a conflict/checksum mismatch for that file;
6. confirm the manifest records only applied changes and does not claim a fresh
   checksum for the preserved user-modified file.

## File And Manifest Contracts

Source fixtures are package artifacts and must be safe to distribute:

- no secrets;
- no local absolute paths;
- no `node_modules/`;
- no large generated files;
- no DatosChile-specific project assumptions;
- no committed harness installation output unless explicitly approved by this
  spec, which it is not.

Harness output generated by tests belongs only in temporary copies. Any manifest
created during tests must be created in the temporary copy and must follow the
existing manifest ownership/checksum contract.

Source fixture files are unmanaged fixture inputs. Tests must not overwrite,
adopt, or modify them.

## Failure And Non-Destructive Behavior

Acceptance tests must fail if:

- a source fixture changes during the test;
- install or update writes into `fixtures/` instead of a temporary copy;
- unmanaged existing files are overwritten;
- a user-modified managed file is overwritten;
- validation passes only by weakening manifest/checksum safety;
- package validation still fails solely because `fixtures/` has no real fixture
  entries.

If `validate-skill-package.mjs` reports another genuine packaging issue after
fixtures are added, implementation must report that exact issue rather than
weakening validation.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

1. Use existing Node ESM test style and test runner.
2. Prefer helpers/patterns already present in `scripts/tests/` for temporary
   repos, snapshots, CLI execution, and cleanup.
3. Copy fixtures to temporary directories before running writing commands.
4. Keep fixtures small and deterministic.
5. Do not run dependency installation, app lint/build/test, or remote commands.
6. Do not add provider-specific assumptions to base fixture contracts beyond
   using the existing OpenCode provider as the MVP install target in tests.
7. Preserve feature 11 and 12 non-destructive update behavior.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- exact minimal file contents for each fixture, as long as each fixture exposes
  the specified backend, frontend, or generic signals;
- whether acceptance tests live in a new test file or extend an existing test
  file;
- helper names and decomposition for copying fixtures, snapshots, CLI wrappers,
  and manifest assertions;
- exact temporary directory names;
- whether the end-to-end install flow is run against all fixtures or a focused
  subset, provided backend/frontend/generic fixture presence and at least one
  initial disposable install flow are covered, and planning/rendering coverage
  remains representative;
- exact managed file selected for the user-modified conflict scenario.

These decisions are outcome-equivalent because they do not change the durable
fixture paths, source-fixture immutability requirement, CLI contracts,
manifest/checksum safety, or acceptance outcomes.

## Repository Knowledge Impact

This spec records feature-specific decisions for durable fixtures and acceptance
coverage:

- fixtures are source target-repository simulations, not installed harnesses;
- writing flows must use disposable copies;
- fixtures are minimal signal providers, not complete apps;
- `validate-skill-package.mjs` should stop failing for `fixtures_not_publication_ready` once real fixture entries exist.

Durable docs already state that fixtures are disposable target repositories and
tests must not mutate source fixtures. If implementation changes that policy or
adds new fixture verification requirements beyond this feature, the leader must
run the repository-steward gate after implementation.

## Acceptance Criteria

Feature acceptance from `feature_list.json`:

1. Backend, frontend, and generic fixtures exist.
2. Initial install flow passes against a disposable copy.
3. User-modified managed-file conflict flow passes.
4. Acceptance tests leave source fixtures unchanged.

Expanded observable acceptance:

1. `fixtures/backend-nest/`, `fixtures/frontend-next/`, and `fixtures/generic/`
   exist and contain real distributable files beyond `.gitkeep`.
2. Source fixtures contain no local absolute paths, obvious secrets,
   `node_modules/`, or heavy generated artifacts.
3. Acceptance tests copy fixture sources to temporary directories before any
   writing command runs.
4. Initial install pipeline succeeds against a disposable fixture copy and
   `validate-harness` reports the installed harness valid.
5. The user-modified conflict flow preserves the modified managed file and
   reports a conflict/checksum mismatch.
6. Manifest entries remain consistent with only applied changes.
7. Source fixture snapshots before and after tests are identical.
8. `validate-skill-package.mjs` no longer fails solely due to
   `fixtures_not_publication_ready`.

## Verification

Required verification for implementation:

1. Refresh skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Syntax-check changed `.mjs` files:

   ```bash
   node --check <changed-test-or-script>.mjs
   ```

3. Parse changed JSON files, including fixture `package.json` files and
   `feature_list.json` if touched.
4. Run focused fixture acceptance tests.
5. Run relevant adjacent install/update/validation tests if helpers or flows are
   shared.
6. Run:

   ```bash
   node scripts/validate-skill-package.mjs
   ```

   and record whether package validation now passes or, if it fails, the exact
   remaining finding.
7. Confirm source `fixtures/` snapshots are unchanged after acceptance tests.
8. Confirm no local absolute paths, secrets, DatosChile-specific project data,
   dependency directories, or fixture-only assumptions were added.

## Risks And Unknowns

1. Fixtures that are too realistic can become maintenance-heavy; fixtures that
   are too minimal may not exercise enough detection signals.
2. The package validator may reveal unrelated publication-readiness issues once
   fixtures are added.
3. The MVP provider is OpenCode, so end-to-end install tests will likely select
   OpenCode even though fixtures themselves must not become provider-specific
   application examples.
4. Future fixture coverage may add monorepo/fullstack cases, but this feature is
   limited to backend, frontend, and generic acceptance coverage.
