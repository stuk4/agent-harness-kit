# Feature 7: Implement Harness Manifest And Checksums

## Intent And User Outcome

Implement the durable harness manifest contract so installed harness files can be
owned, checksummed, and safely updated later without overwriting user changes.

The user outcome is that a successful conservative apply records exactly which
target files are managed by the harness, which source template generated each
file, and the checksum of the exact bytes currently installed in the target
repository.

## Approved Assumptions

1. This spec applies to the existing pending feature
   `7 / implement_manifest_checksums`; no new feature id or duplicate feature
   name is created.
2. The feature needs a long-form spec because it defines a durable manifest
   contract, JSON schema, checksums, ownership, post-apply generation, and
   non-destructive behavior.
3. Feature 7 extends the existing post-apply flow: the manifest is written only
   from actions actually applied successfully, not from actions that were merely
   planned, rendered, blocked, skipped, or conflicted.
4. `schemas/harness-manifest.schema.json` defines the formal contract for
   `.agent-harness/manifest.json`, with minimum fields `harness_version`,
   `provider`, `repo_type`, `variant`, `use_feature_list`, `files`,
   `installed_skills`, and deterministic generation metadata.
5. Checksums always use `sha256:<hex64>` and are calculated from the exact bytes
   written in the target repository, not from templates, plans, or rendered files
   before apply.
6. A shared checksum helper, for example `scripts/lib/checksum.mjs`, may be
   created or existing checksum logic may be consolidated to avoid duplicated
   checksum/pattern behavior without changing observable behavior.
7. Implementation may extend `apply-harness.mjs` to write the manifest after
   successful apply instead of creating a separate CLI, because the manifest must
   know exactly which files were applied.
8. Manifest updates are conservative: they add/update entries only for files
   applied successfully and preserve existing valid entries for managed files not
   touched by the current apply, as long as those entries remain valid and do not
   contradict newly applied results.
9. `.agent-harness/manifest.json` is written as a generated artifact controlled by
   this feature, but it is not recorded inside `files` to avoid circular
   ownership.
10. `.agent-harness/install-report.md` remains out of scope by default. Feature 7
    manages manifest and schema only, not full install-report generation.
11. For new installs, `installed_skills` defaults to `[]` unless the plan or an
    explicit configuration already provides skills. This feature does not detect
    installed skills automatically.
12. `harness_version` is a stable MVP value, initially `"0.1.0"`, defined in code
    or a local constant. It is not inferred from package publishing or `skill.sh`.
13. Manifest writes are atomic and non-destructive. If an existing manifest is
    invalid, has an unexpected shape, or cannot be reconciled safely with applied
    files, the command must fail or block before silently overwriting it.
14. Verification covers schema validity, checksums from exact target bytes,
    manifest entries for successfully applied/preserved valid files, idempotent
    repeated identical apply, and conflict/preservation when a managed file is
    modified by the user.
15. Full installed-harness validation, advanced conservative update behavior,
    newly installed skill incorporation, versioned migrations, full install-report
    generation, and publication through `skill.sh` are out of scope.

## Scope

This feature covers:

- Creating `schemas/harness-manifest.schema.json`.
- Creating or consolidating checksum helper logic, such as
  `scripts/lib/checksum.mjs`.
- Extending the apply flow so successful `--mode apply` writes or updates
  `.agent-harness/manifest.json` after target file writes complete.
- Recording only successfully applied template-backed files as new or updated
  manifest entries.
- Preserving existing valid manifest entries for files not touched by the current
  apply when those entries remain compatible.
- Computing manifest checksums from exact bytes in the target repository after
  writes complete.
- Reporting manifest write/update information in deterministic apply output.
- Focused tests for schema parsing, checksum exactness, idempotence, and
  preservation of user-modified managed files.

## Out Of Scope

This feature does not:

- Validate a full installed harness; feature 8 owns full harness validation.
- Implement conservative update workflows beyond preserving existing valid
  manifest entries and honoring apply's existing runtime safety checks.
- Add `update-harness.mjs` behavior.
- Incorporate newly installed skills automatically; feature 12 owns that flow.
- Implement versioned manifest migrations.
- Generate a full `.agent-harness/install-report.md`.
- Publish or package the skill for `skill.sh`.
- Weaken apply's existing no-force, no-merge, and no-unmanaged-adoption behavior.

## Manifest Contract

The manifest path is always:

```text
.agent-harness/manifest.json
```

The manifest must be valid JSON with deterministic object ordering. The minimum
shape is:

```json
{
  "manifest_version": 1,
  "harness_version": "0.1.0",
  "provider": "opencode",
  "repo_type": "backend",
  "variant": "auto",
  "use_feature_list": true,
  "generated_by": "skill-create-harness",
  "files": {
    "AGENTS.md": {
      "template": "templates/base/AGENTS.md.tmpl",
      "checksum": "sha256:<64 lowercase hex characters>"
    }
  },
  "installed_skills": []
}
```

### Required Top-Level Fields

- `manifest_version`: integer schema/contract version for the manifest file,
  initially `1`.
- `harness_version`: stable harness version string, initially `"0.1.0"`.
- `provider`: selected provider from the plan, for example `"opencode"`.
- `repo_type`: repository type from the plan.
- `variant`: selected variant from the plan, for example `"auto"`.
- `use_feature_list`: `true` for new harness behavior.
- `generated_by`: deterministic generator identifier.
- `files`: object keyed by repository-relative managed file paths.
- `installed_skills`: array of skill names, defaulting to `[]` for this feature.

No timestamp or machine-specific absolute path is required or allowed as a
required field because manifest output must remain deterministic.

### `files` Entries

Each managed file entry must include:

```json
{
  "template": "templates/base/feature_list.json.tmpl",
  "checksum": "sha256:<64 lowercase hex characters>"
}
```

`template` is required for template-backed files applied by the current harness.
The schema may allow a future `generator` field for generated artifacts, but this
feature must not record `.agent-harness/manifest.json` itself in `files`.

All `files` keys must be normalized repository-relative paths. Absolute paths,
empty paths, parent-directory escapes, and duplicate normalized paths are invalid.

## Schema Contract

`schemas/harness-manifest.schema.json` must be a valid JSON Schema document that
defines the durable manifest contract above.

The schema must validate at least:

- required top-level fields;
- allowed primitive types;
- checksum format `^sha256:[0-9a-f]{64}$`;
- `files` as an object keyed by relative paths;
- each file entry requiring `checksum` and source metadata such as `template`;
- `installed_skills` as an array of strings;
- no required machine-local absolute paths or nondeterministic timestamps.

The schema may be permissive enough for future compatible fields, but it must not
allow malformed checksums or missing required ownership fields for current
entries.

## Apply Integration Contract

Feature 7 may extend `scripts/apply-harness.mjs` rather than adding a new CLI.
Observable behavior must remain conservative:

- `--mode dry-run` does not write the manifest.
- `--mode apply` writes or updates the manifest only after target file writes for
  safe actions complete.
- Manifest entries are created/updated only for actions actually written in the
  current successful apply run.
- Blocked, skipped, conflicted, generator-only, missing-rendered, or failed
  actions do not become new managed file entries.
- Existing valid manifest entries for untouched files may be preserved.
- Existing invalid manifests block before silent overwrite.
- The manifest write itself should be atomic.

The apply report should include deterministic manifest information, such as the
manifest path, whether it was written, and the number of managed file entries.
The exact field names are delegated as long as the report does not hide manifest
write failures or imply that unapplied files were recorded.

## Checksum Contract

Checksums must be calculated from exact target file bytes after a successful
write. The canonical format is:

```text
sha256:<64 lowercase hex characters>
```

If a shared helper is introduced, existing checksum behavior in planning and
apply must remain backward compatible. Refactoring is allowed only when
observable checksum strings, validation, and safety behavior are unchanged.

## Non-Destructive And Failure Behavior

- Never overwrite an invalid existing manifest silently.
- Never record planned-only, rendered-only, blocked, skipped, or conflicted paths
  as newly managed.
- Never record `.agent-harness/manifest.json` as owning itself.
- Preserve user-modified managed files by relying on apply's runtime checksum
  drift blocking; do not update their manifest entries when their write is
  blocked.
- If manifest writing fails after file writes, report the failure clearly. The
  implementation must not claim a fully successful managed install when the
  manifest was not written.
- Manifest content must not contain absolute developer-machine paths or secrets.

## Implementation Constraints And Required Skills

- Use ESM JavaScript (`.mjs`) for any scripts/helpers.
- Prefer Node built-ins and avoid dependencies unless separately approved.
- Keep JSON deterministic and consistently formatted.
- Use exact file bytes for all checksums.
- Preserve plan/render/apply separation except for the approved post-apply
  manifest write.
- Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Helper names and module boundaries.
- Whether manifest writing is implemented directly in `apply-harness.mjs` or in a
  helper invoked by apply.
- The exact deterministic ordering of object fields, as long as it is stable.
- The exact atomic write temporary filename strategy.
- Test organization and whether tests construct minimal plans or reuse existing
  planner/renderer helpers.

These decisions are delegated because alternatives cannot change the specified
observable outcome when manifest schema, checksum semantics, conservative write
behavior, and reporting guarantees are preserved.

## Repository Knowledge Impact

This feature formalizes a contract already present in `SPEC.md` and durable docs:
manifest ownership with checksums. Spec creation does not require durable doc
changes.

Implementation should route through the repository-steward gate only if it
discovers that durable architecture, conventions, verification policy, or
checkpoints need new decisions beyond this approved feature-local contract.

## Acceptance Criteria

1. `schemas/harness-manifest.schema.json` exists and defines the durable manifest
   contract.
2. Manifest checksum values use `sha256:<hex64>` calculated from exact target
   bytes after successful writes.
3. Successful apply writes `.agent-harness/manifest.json` atomically in apply
   mode and never in dry-run mode.
4. The manifest records newly managed entries only for files successfully applied
   in the current run, plus preserved existing valid entries for untouched files.
5. Blocked, skipped, conflicted, missing-rendered, and generator-only actions do
   not become newly managed file entries.
6. `.agent-harness/manifest.json` is not recorded as a managed file in its own
   `files` object.
7. `feature_list.json` and `CHECKPOINTS.md` can be recorded with exact checksums
   when they are successfully applied.
8. `installed_skills` defaults to `[]` for new manifests unless explicit input is
   already present.
9. Existing invalid or unreconcilable manifests are not silently overwritten.
10. Repeating an identical apply is idempotent: manifest content and managed file
    checksums remain stable when target files are unchanged.
11. Existing managed user-modified files remain preserved and their manifest
    entries are not updated when apply blocks the write.
12. Feature 7's existing entry in `feature_list.json` links to this spec.

## Verification

Minimum verification:

```bash
node --check <changed .mjs files>
```

Manifest-specific verification must cover:

- `schemas/harness-manifest.schema.json` parses as JSON.
- A generated manifest parses as JSON and matches the schema's required shape.
- Checksums in `files` match exact bytes currently installed in the target repo.
- Manifest includes successfully applied template-backed files.
- Manifest excludes `.agent-harness/manifest.json` itself.
- Manifest excludes blocked, skipped, conflicted, and generator-only actions.
- Dry-run performs no manifest write.
- Repeated identical apply is idempotent.
- An invalid existing manifest is preserved/blocked rather than silently
  overwritten.
- A managed file modified by the user is preserved by apply and its manifest
  entry is not updated.
- No absolute local paths, secrets, or DatosChile-specific target content are
  introduced in manifest/schema artifacts.

Tests must use disposable repositories or temporary directories and must not
mutate source fixtures or this live repository as a target.

## Risks And Unknowns

- Feature 8 will provide full installed-harness validation; this feature only
  creates the manifest/schema contract and write behavior.
- Feature 11 will implement advanced conservative update behavior.
- Feature 12 will define skill incorporation and updates to `installed_skills`.
- Full install-report generation remains pending.
- The MVP `harness_version` may need a future versioning policy before external
  publication.
