# Feature 13: Validate The Distributable Skill Package

## Intent And User Outcome

Add a local, read-only package validation CLI that tells a maintainer whether
the distributable skill package is structurally ready for manual publication or
installation through `skill.sh` workflows.

The user outcome is a pre-publication check:

```bash
node scripts/validate-skill-package.mjs
```

The command reports missing required package files/directories, invalid skill
metadata, obvious packaging hazards such as local absolute paths or secrets,
and provider-coupling mistakes without mutating the repository.

## Scope

1. Create `scripts/validate-skill-package.mjs` as a Node ESM CLI.
2. Validate the package rooted at the current working directory by default.
3. Support human-readable output by default and deterministic JSON output with
   `--json`.
4. Validate minimum package structure:
   - `SKILL.md`
   - `README.md`
   - `scripts/`
   - `templates/`
   - `schemas/`
   - `references/`
   - `fixtures/`
5. Validate required package scripts currently defined by `SPEC.md`:
   - `scripts/inspect-repo.mjs`
   - `scripts/plan-install.mjs`
   - `scripts/render-templates.mjs`
   - `scripts/apply-harness.mjs`
   - `scripts/update-harness.mjs`
   - `scripts/validate-harness.mjs`
   - `scripts/validate-skill-package.mjs`
6. Validate `SKILL.md` frontmatter contains non-empty `name` and
   `description` fields.
7. Scan distributable text artifacts for obvious local absolute paths and
   obvious secrets.
8. Validate that package validation is provider-independent and does not
   require OpenCode-specific templates to exist in order to run.
9. Report all findings deterministically with stable categories and paths.
10. Add focused tests for valid and invalid temporary packages.

## Out Of Scope

1. Publishing to `skill.sh`.
2. Running `skill.sh` commands.
3. Installing package dependencies.
4. Contacting remote services or registries.
5. Deciding the final distributable package name.
6. Auto-fixing missing files, metadata, paths, or secrets.
7. Creating real acceptance fixtures for feature 14.
8. Enforcing future provider adapters that are not implemented yet.
9. Requiring `schemas/feature-list.schema.json` until it exists as an
   implemented package contract.

## CLI Contract

`scripts/validate-skill-package.mjs` must support:

```bash
node scripts/validate-skill-package.mjs [--json]
```

Rules:

- The command validates the package at `process.cwd()`.
- It does not accept or require `--repo`; target-repository validation remains
  owned by `scripts/validate-harness.mjs`.
- `--json` emits deterministic machine-readable output.
- Human output summarizes validity and lists findings with exact paths and
  reasons.
- Unknown flags are usage errors.
- The command must not mutate files.

Exit codes:

- `0`: package is valid.
- `1`: usage or operational error.
- `2`: package is readable but invalid.

The JSON output must include at least:

- `valid: boolean`
- `root: string` or an equivalent package-root field
- `errors: array`
- `warnings: array`
- finding objects with deterministic `code`, `path` when applicable, and
  human-readable `message` or `detail`.

The implementer may include additional deterministic metadata such as counts,
checked paths, or version labels.

## File And Package Contracts

Required top-level package artifacts:

```text
SKILL.md
README.md
scripts/
templates/
schemas/
references/
fixtures/
```

Required script artifacts for this feature:

```text
scripts/inspect-repo.mjs
scripts/plan-install.mjs
scripts/render-templates.mjs
scripts/apply-harness.mjs
scripts/update-harness.mjs
scripts/validate-harness.mjs
scripts/validate-skill-package.mjs
```

Required schema artifacts for this feature:

```text
schemas/harness-manifest.schema.json
```

`schemas/feature-list.schema.json` must not be required by this feature unless
it already exists or is separately introduced by an approved feature. Its
absence may be reported as informational only if the implementer chooses to
surface future-contract gaps.

`fixtures/` must exist and contain at least one file or directory other than
`.gitkeep` for the package to pass pre-publication validation. If it contains
only `.gitkeep`, validation must mark the package invalid with a clear fixture
finding. This feature does not create the missing fixture content.

## Frontmatter Contract

`SKILL.md` must start with YAML-like frontmatter delimited by `---` lines and
must include non-empty `name` and `description` fields.

The validator must not decide the final package name. If the existing package
uses the placeholder name still allowed by `SPEC.md`, the validator may accept
it as structurally valid unless it violates another explicit package rule.

The validator does not need a full YAML parser; a deterministic frontmatter
parser for the required scalar fields is sufficient.

## Packaging Hazard Contract

The validator must scan distributable text artifacts for:

1. obvious local absolute paths, including common developer-machine prefixes
   such as `/Users/`, `/home/`, and Windows drive paths;
2. obvious secrets, including common token, API key, password, private key, and
   credential assignment patterns.

The scan must cover distributable text artifacts under:

- `SKILL.md`
- `README.md`
- `scripts/`
- `templates/`
- `schemas/`
- `references/`

The scan should skip binary files, dependency directories, VCS internals, and
operational progress/history files unless they are part of the distributable
package surface. The exact extension allowlist or binary-detection mechanics are
delegated to the implementer as long as the observable package surface above is
covered.

Secret detection is intentionally heuristic. It must catch obvious hazards; it
does not claim cryptographic or exhaustive secret scanning.

## Provider Independence

Package validation must not require a specific AI provider to pass. In
particular:

- the validator may validate provider directories that exist;
- the validator must not require OpenCode-specific templates as the only way to
  consider the package structurally valid;
- the validator must not embed OpenCode-only assumptions into base package
  validation;
- provider-specific findings must identify the provider path that caused them.

This keeps the package validator suitable before manual publication of a
multi-provider-capable skill.

## Failure And Non-Destructive Behavior

The command is always read-only.

Behavior:

- Missing required files/directories are invalid-package findings, not
  automatic creations.
- Invalid `SKILL.md` metadata is an invalid-package finding.
- Obvious local absolute paths or obvious secrets are invalid-package findings.
- Unreadable files produce deterministic operational or invalid-package findings
  without partial mutation.
- Unknown flags are usage errors with exit code `1`.
- A readable package with validation errors exits `2`.

No validation result may publish, install, delete, rewrite, adopt, or otherwise
mutate package or target-repository files.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

1. Use ESM JavaScript (`.mjs`).
2. Prefer Node built-ins and avoid dependencies unless necessary.
3. Keep output deterministic: stable ordering for checked paths and findings.
4. Keep the validator package-focused; do not call target-repository mutation
   scripts.
5. Do not run product validation/build/test commands from inside the validator.
6. Do not contact remote services.
7. Ensure tests use temporary package directories or disposable copies, not
   destructive mutations of source fixtures.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- internal helper names and module decomposition;
- whether the CLI supports an additional hidden/test-only root parameter, if it
  does not alter the documented user contract;
- exact JSON field names beyond the required `valid`, package-root, `errors`,
  and `warnings` concepts;
- exact finding codes, provided they are deterministic and specific enough to
  identify structure, frontmatter, path, secret, fixture, and provider findings;
- exact text-file detection strategy, provided it covers the required package
  surface;
- exact obvious-secret regex patterns, provided common passwords, tokens, API
  keys, credentials, and private keys are covered;
- test fixture construction mechanics.

These choices are delegated because they do not change the observable CLI,
read-only behavior, exit-code contract, provider-independence requirement, or
acceptance outcomes.

## Repository Knowledge Impact

This spec records feature-specific validation decisions for the package
validator:

- no `--repo` is required;
- exit codes match the existing validate-harness convention;
- `fixtures/` must contain at least one non-`.gitkeep` entry for publication
  readiness;
- `schemas/feature-list.schema.json` is not required until implemented by an
  approved feature;
- hazard detection is heuristic and local-only.

Durable docs already state the planned package validator, package surface, and
verification command. If implementation changes durable architecture,
conventions, verification policy, or checkpoints, the leader must run the
repository-steward gate after implementation.

## Acceptance Criteria

Feature acceptance from `feature_list.json`:

1. `validate-skill-package.mjs` checks required package structure.
2. Absolute local paths and obvious secrets fail validation.
3. Validation does not depend on a specific AI provider.
4. Validation is suitable before manual publication.

Expanded observable acceptance:

1. `node scripts/validate-skill-package.mjs` runs from the package root.
2. `--json` output is deterministic and machine-readable.
3. Exit code is `0` for valid packages, `1` for usage/operational errors, and
   `2` for readable invalid packages.
4. Missing required top-level package artifacts are reported.
5. Missing required script artifacts are reported.
6. Invalid or missing `SKILL.md` frontmatter is reported.
7. Empty `fixtures/` containing only `.gitkeep` is reported as not publication
   ready.
8. Obvious local absolute paths fail validation.
9. Obvious secrets fail validation.
10. A package without provider-specific templates can still be valid when all
    provider-independent requirements pass.
11. The command is read-only.

## Verification

Required verification for implementation:

1. Refresh skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Syntax-check changed `.mjs` files:

   ```bash
   node --check scripts/validate-skill-package.mjs
   ```

3. Parse changed JSON files, including `feature_list.json` if touched.
4. Confirm changed Markdown has no broken local links introduced by the
   feature.
5. Run focused tests for:
   - a valid temporary package;
   - missing required files/directories;
   - invalid `SKILL.md` frontmatter;
   - empty fixtures except `.gitkeep`;
   - obvious local absolute path detection;
   - obvious secret detection;
   - provider-independent package validity;
   - `--json` deterministic output;
   - read-only behavior.
6. Run the validator against the current repository package and record the
   exact result. If it fails because `fixtures/` lacks real fixtures before
   feature 14, record that as an expected publication-readiness failure rather
   than weakening validation.

## Risks And Unknowns

1. The current `fixtures/` directory may contain only `.gitkeep`, so the current
   package may correctly fail publication-readiness validation until feature 14
   adds real fixtures.
2. `schemas/feature-list.schema.json` is mentioned in aspirational package
   shape text but is not implemented yet; requiring it here would expand scope.
3. Secret detection is heuristic and can have false positives or false
   negatives; the feature only promises obvious-hazard detection.
4. The package name is still undecided by `SPEC.md`; the validator must not turn
   that unresolved product decision into a blocking failure unless the
   frontmatter is structurally missing or empty.
