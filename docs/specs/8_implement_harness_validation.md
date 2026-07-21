# Feature 8: Implement Installed Harness Validation

## Intent And User Outcome

Implement a read-only validation CLI for installed harnesses so users and later
automation can verify that a target repository contains the required harness
files, valid feature tracking, and a manifest whose checksums still match the
managed files on disk.

The user outcome is a deterministic command that reports whether a harness is
valid, what is wrong when it is not valid, and which exact paths need attention,
without mutating the target repository or silently repairing anything.

## Approved Assumptions

1. This spec applies to the existing pending feature
   `8 / implement_harness_validation`; no new feature id or duplicate feature
   name is created.
2. The feature needs a long-form spec because it defines a CLI contract,
   manifest/checksum validation, exit codes, read-only safety, JSON output, and
   acceptance behavior.
3. The feature implements `scripts/validate-harness.mjs` as a CLI executable with
   `node scripts/validate-harness.mjs --repo <path>` and `--json` for
   deterministic machine-readable output.
4. Validation is read-only: it does not modify the target repository, correct
   files, create reports, or update the manifest.
5. The CLI validates the required base harness files: `AGENTS.md`,
   `feature_list.json`, `CHECKPOINTS.md`, `docs/architecture.md`,
   `docs/conventions.md`, `docs/verification.md`, `progress/current.md`,
   `progress/history.md`, and `.agent-harness/manifest.json`.
6. `feature_list.json` must be valid JSON, have a minimum harness-compatible
   shape, and contain at most one feature with `status: "in_progress"`.
7. The manifest must be valid JSON, respect `schemas/harness-manifest.schema.json`,
   not list itself as a managed file, and contain valid `sha256:<64 hex>`
   checksums.
8. For each file listed in the manifest, validation checks that the file exists
   and that its current checksum exactly matches the manifest checksum.
9. Files not listed in the manifest are not errors by themselves; validation
   reports required-file problems, missing managed files, and checksum drift for
   managed files.
10. For the provider configured in the manifest, validation checks only
    invariants that can be verified with current repository artifacts. Because
    OpenCode provider templates do not exist yet, this feature does not require
    complete provider-specific agent validation.
11. Agent validation is conservative: if provider-specific agent files exist in a
    recognized location, the command may validate basic frontmatter shape, but it
    must not invent deep provider rules before those provider templates and
    contracts exist.
12. Exit codes are documented for this feature: `0` when there are no validation
    errors, `1` for CLI usage or operational failure, and `2` when the inspected
    harness is invalid.
13. Human output lists exact paths, severity, and reason. `--json` output returns
    a stable object with `valid`, `errors`, `warnings`, and a summary.
14. Verification includes representative valid and invalid repositories built as
    temporary repositories or disposable fixtures, without permanently mutating
    source fixtures.
15. Creating provider-specific templates, implementing `update-harness.mjs`,
    creating `validate-skill-package.mjs`, migrating old manifests, and repairing
    invalid harnesses are out of scope.

## Scope

This feature covers:

- Creating `scripts/validate-harness.mjs`.
- Reusing the existing checksum contract from `scripts/lib/checksum.mjs` for
  managed file checksum verification.
- Loading and validating `.agent-harness/manifest.json` against the existing
  manifest contract and schema intent.
- Validating required installed harness paths.
- Validating the minimum `feature_list.json` shape and the at-most-one
  `in_progress` invariant.
- Reporting deterministic human and JSON validation results.
- Returning stable exit codes for valid harnesses, invalid harnesses, and
  operational/usage failures.
- Focused tests or fixtures that cover valid and invalid representative cases.

## Out Of Scope

This feature does not:

- Repair, rewrite, normalize, or migrate invalid harness files.
- Update `.agent-harness/manifest.json`.
- Implement `scripts/update-harness.mjs`.
- Implement `scripts/validate-skill-package.mjs`.
- Create OpenCode or other provider-specific templates.
- Require complete provider-specific agent validation before provider contracts
  and templates exist.
- Create a durable `feature-list.schema.json` unless the implementer needs one
  for an outcome-equivalent internal implementation. The observable feature-list
  contract remains the minimum checks in this spec.
- Validate application code, package commands, build output, lint output, or test
  suites inside the target repository.

## CLI Contract

The CLI path is:

```bash
node scripts/validate-harness.mjs --repo <path>
```

Supported flags:

- `--repo <path>`: required target repository path.
- `--json`: optional deterministic machine-readable output.

Unknown flags, missing flag values, a missing `--repo`, or a `--repo` path that
cannot be inspected are CLI/operational failures and return exit code `1`.

The command must not require network access or target package installation. It
must inspect files directly from the selected target repository.

### Exit Codes

The command returns:

- `0`: validation completed and no validation errors were found.
- `1`: CLI usage error or operational failure, such as unreadable target path,
  unreadable required file due to permissions, malformed CLI arguments, or an
  unexpected runtime exception.
- `2`: validation completed and the inspected harness is invalid.

Warnings do not make the command invalid by themselves. If warnings exist without
errors, the command returns `0` and reports `valid: true` in JSON output.

### Human Output

Default human output must be deterministic and concise. It must include:

- the inspected repo path;
- whether the harness is valid;
- each validation error with exact repository-relative path, severity, and
  reason;
- each warning with exact path when applicable;
- a short summary of error and warning counts.

The exact wording is delegated as long as it is stable enough for humans to act
on and does not hide invalid paths or checksum drift.

### JSON Output

With `--json`, stdout must be a stable JSON object. The minimum shape is:

```json
{
  "valid": false,
  "repo": "/absolute/or/resolved/repo/path",
  "summary": {
    "errors": 1,
    "warnings": 0,
    "managed_files_checked": 8
  },
  "errors": [
    {
      "code": "managed_checksum_mismatch",
      "path": "AGENTS.md",
      "message": "Current checksum does not match manifest checksum."
    }
  ],
  "warnings": []
}
```

The implementer may add fields if they are deterministic and do not weaken the
minimum contract. Error and warning arrays must be deterministically ordered, for
example by validation phase and then repository-relative path.

## Required File Validation

Validation must require these installed harness files:

```text
AGENTS.md
feature_list.json
CHECKPOINTS.md
progress/current.md
progress/history.md
.agent-harness/manifest.json
```

Each missing required file is a validation error with an exact path. Directories
that exist where a required file is expected are validation errors.

`progress/archive/.gitkeep` is part of the base template set, but this feature's
required validation focuses on the durable harness files named above. The
implementer may warn when the archive directory or `.gitkeep` is absent, but it
must not fail validation solely for that absence unless a broader required-file
contract is explicitly added by a later feature.

## Feature List Validation Contract

`feature_list.json` validation must check at least:

- the file exists at the target root;
- the file parses as JSON;
- the top-level value is an object;
- `features` exists and is an array;
- every feature item that is inspected for status is an object;
- at most one feature has `status: "in_progress"`.

If `_meta.rules.valid_status` exists and is an array, statuses outside that array
may be reported as warnings or errors at the implementer's discretion, provided
the required acceptance behavior is not weakened. The at-most-one `in_progress`
rule is always an error when violated.

This feature does not require a full JSON Schema for `feature_list.json`; the
minimum observable contract is the parseability, shape, and concurrency invariant
above.

## Manifest Validation Contract

Validation must read:

```text
.agent-harness/manifest.json
```

The manifest validation must check at least:

- the manifest file exists and parses as JSON;
- the top-level value is an object;
- required current fields from the existing manifest contract are present:
  `manifest_version`, `harness_version`, `provider`, `repo_type`, `variant`,
  `use_feature_list`, `generated_by`, `files`, and `installed_skills`;
- `files` is an object;
- `.agent-harness/manifest.json` is not a key in `files`;
- every `files` entry is an object containing a valid `checksum` string in the
  canonical `sha256:<64 lowercase hex>` format;
- every `files` key is a normalized repository-relative path that does not escape
  the target repository;
- every managed file exists as a file;
- every managed file's current checksum matches the manifest checksum exactly.

The implementation should use `schemas/harness-manifest.schema.json` as the
durable manifest contract. If using a full JSON Schema engine would require a new
dependency, the implementer may perform equivalent explicit validation with Node
built-ins instead. This choice is delegated because the observable outcome is the
same when the same invalid conditions are reported.

## Provider And Agent Validation Contract

This feature must not pretend that provider-specific validation is complete
before provider templates and provider-specific contracts exist.

Minimum provider behavior:

- The manifest `provider` value must be present and non-empty.
- If provider-specific agent files are listed in the manifest, they are subject
  to the same managed file existence and checksum validation as all managed
  files.
- Existing unlisted provider files are not validation errors solely because they
  are unlisted.

Conservative optional agent checks:

- If recognized provider agent files exist in paths such as
  `.opencode/agents/*.md`, the validator may check for basic YAML-frontmatter
  boundaries.
- Basic frontmatter warnings or errors must not encode provider-specific role
  semantics not yet defined by the provider adapter feature.
- The validator must not require OpenCode agent files until the OpenCode adapter
  feature defines and installs them.

Leader/reviewer behavioral checks from the general product spec are acknowledged
as future provider-template validation unless the required text is present in
current artifacts and can be checked without inventing provider-specific wording.

## Non-Destructive And Failure Behavior

- Validation is read-only and must not write, delete, rename, format, or repair
  files in the target repository.
- Validation must not create missing directories or reports.
- Validation must not update manifest checksums, even when the current file bytes
  are easy to compute.
- Validation must not adopt unmanaged files.
- Validation must not run target repository build, lint, test, package-manager,
  install, or application commands.
- Operational failures should identify the failing path or operation when safe to
  do so.
- Validation errors should be accumulated when practical so users see all known
  structural issues from one run instead of only the first invalid file.

## Implementation Constraints And Required Skills

- Use ESM JavaScript (`.mjs`).
- Prefer Node built-ins and avoid new dependencies unless separately approved.
- Follow existing CLI conventions used by `inspect-repo.mjs`,
  `plan-install.mjs`, `render-templates.mjs`, and `apply-harness.mjs`: plain
  argument parsing, `--repo`, `--json`, deterministic stdout, and errors to
  stderr.
- Reuse existing checksum behavior from `scripts/lib/checksum.mjs` instead of
  defining a conflicting checksum format.
- Keep validation deterministic across runs for the same repository state.
- Do not add absolute developer-machine paths, secrets, or DatosChile-specific
  target assumptions to distributable artifacts.
- Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Local helper names and module decomposition.
- Whether validation helpers live inside `validate-harness.mjs` or in small
  library modules.
- Whether manifest schema validation is performed by a full JSON Schema engine or
  by explicit equivalent checks using Node built-ins, because the observable
  invalid/valid outcomes are specified above.
- Exact error code strings, as long as they are deterministic, specific, and do
  not hide the required path/reason.
- Exact human-output wording.
- Exact temporary fixture construction in tests, as long as source fixtures are
  not permanently mutated.

These decisions are delegated because alternatives cannot change the specified
observable outcome when the CLI flags, exit codes, read-only behavior, required
file checks, feature-list invariant, manifest checksum verification, and output
shape are preserved.

## Repository Knowledge Impact

This spec records feature-local validation contracts already implied by
`SPEC.md`, durable docs, and feature 8 acceptance criteria. Spec creation does
not require durable architecture, convention, verification, or checkpoint changes.

Implementation should route through the repository-steward gate only if it
discovers that durable architecture, conventions, verification policy, or
checkpoints need new decisions beyond this approved feature-local contract.

Known repository facts at spec time:

- `scripts/lib/checksum.mjs` already defines the canonical checksum format and
  helper behavior.
- `schemas/harness-manifest.schema.json` already exists as the manifest schema.
- No `schemas/feature-list.schema.json` exists yet.
- Provider-specific templates under `templates/providers/` are not yet present.
- Source fixtures are currently minimal, so representative validation fixtures may
  need to be created by tests in temporary directories or as disposable fixture
  content within this feature's allowed implementation scope.

## Acceptance Criteria

1. `scripts/validate-harness.mjs` exists and supports
   `--repo <path>` and `--json`.
2. The command is read-only and does not mutate the target repository in valid or
   invalid cases.
3. The command returns documented exit codes: `0` for valid, `1` for usage or
   operational failure, and `2` for an invalid harness.
4. Validation requires `feature_list.json`, `CHECKPOINTS.md`, the durable docs,
   progress files, `AGENTS.md`, and `.agent-harness/manifest.json`.
5. `feature_list.json` must parse as JSON, expose a minimum feature-list shape,
   and contain at most one `in_progress` feature.
6. `.agent-harness/manifest.json` must parse as JSON, match the current manifest
   contract, exclude itself from `files`, and contain valid managed file entries.
7. Every manifest-managed file exists and has a current checksum that exactly
   matches the recorded checksum.
8. Missing required files, malformed JSON, malformed manifest entries, missing
   managed files, and checksum mismatches are reported with exact paths and
   reasons.
9. `--json` output contains deterministic `valid`, `errors`, `warnings`, and
   summary fields.
10. Representative valid and invalid cases are covered by tests or disposable
    fixture verification.
11. Feature 8's existing entry in `feature_list.json` links to this spec.

## Verification

Minimum verification for implementation:

```bash
node --check scripts/validate-harness.mjs
```

Validation-specific verification must cover:

- `node scripts/validate-harness.mjs --repo <valid-harness>` returns `0`.
- `node scripts/validate-harness.mjs --repo <invalid-harness>` returns `2` for
  at least one invalid structural case.
- `node scripts/validate-harness.mjs --repo <valid-harness> --json` emits valid,
  deterministic JSON with `valid: true`.
- Missing `feature_list.json` or `CHECKPOINTS.md` fails validation.
- Malformed `feature_list.json` fails validation.
- More than one `in_progress` feature fails validation.
- Missing `.agent-harness/manifest.json` fails validation.
- Malformed manifest JSON fails validation.
- A manifest entry with an invalid checksum string fails validation.
- A manifest-managed file missing from disk fails validation.
- A manifest-managed file whose current bytes differ from the manifest checksum
  fails validation.
- Validation does not mutate the target repository; test by comparing file tree
  contents before and after at least one valid and one invalid run.
- Source fixtures are not permanently mutated.

General verification expectations still apply: refresh the skill registry,
confirm changed JSON parses, confirm changed Markdown has no broken local paths
introduced by the feature, and confirm no absolute local paths or obvious secrets
were added to distributable artifacts.

## Risks And Unknowns

- Provider-specific agent validation is intentionally partial until provider
  templates and role contracts exist.
- No `feature-list.schema.json` exists at spec time, so feature-list validation is
  intentionally minimal and explicit.
- A future provider adapter may strengthen agent frontmatter or role validation.
- A future update feature may use this validator before and after updates, but
  update behavior itself remains out of scope here.
