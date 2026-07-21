# Feature 16: Add official OpenCode LSP configuration support

## Intent And User Outcome

Generated harnesses that select the OpenCode provider should be able to opt
in to project-level OpenCode LSP configuration using only current official
OpenCode documentation and schema. Users get a safe, explicit way to have the
harness plan, render, apply, validate, and manifest a minimal `opencode.json`
that enables OpenCode built-in LSP support, without overwriting existing
OpenCode configuration or changing the DatosChile-style operational flow.

LSP remains auxiliary evidence for agents. Configuring OpenCode LSP does not
make LSP a required harness capability, a source of scope decisions, or proof
of complete functional impact.

## Current Evidence

- Official OpenCode LSP docs at `https://opencode.ai/docs/lsp` state that LSP
  is disabled by default and can be enabled through the `lsp` section in
  OpenCode config.
- Official OpenCode config docs at `https://opencode.ai/docs/es/config/` state
  that project config uses `opencode.json` at the project root, supports JSON
  and JSONC, and is validated by `https://opencode.ai/config.json`.
- The current OpenCode config schema allows top-level `$schema` and `lsp` where
  `lsp` is either boolean or an object of server entries.
- Existing `scripts/plan-install.mjs` currently plans base files and provider
  OpenCode agent templates, but no script or template creates, plans, renders,
  applies, or validates `opencode.json`, `opencode.jsonc`, or
  `.opencode/opencode.json`.
- Existing non-destructive planning and apply behavior already treats unmanaged
  existing files as conflicts and permits managed updates only when the current
  checksum matches the manifest.
- Feature 10 provider agents currently state that agents must not create or
  modify `opencode.json` or `opencode.jsonc` just to enable LSP unless a
  separately approved task authorizes that work. This feature supplies that
  separate authorization for the installer path only.

## Scope

This feature must:

1. Add support for an explicit user opt-in to OpenCode LSP configuration for
   generated harnesses.
2. Add a provider-specific template for root project config:

   ```text
   templates/providers/opencode/opencode.json.tmpl
   ```

3. Render that template to the target repository root:

   ```text
   opencode.json
   ```

4. Generate only this minimal official schema-valid OpenCode config:

   ```json
   {
     "$schema": "https://opencode.ai/config.json",
     "lsp": true
   }
   ```

5. Plan `opencode.json` only when both conditions are true:
   - selected provider is `opencode`;
   - the user explicitly opted in to OpenCode LSP configuration.
6. Preserve non-destructive behavior for existing OpenCode config files.
7. Record applied `opencode.json` in the manifest like any other managed file,
   with the source template and exact installed checksum.
8. Validate generated OpenCode config against the official config schema or an
   outcome-equivalent local validator for the fields this feature emits.
9. Keep base templates provider-independent.
10. Preserve the DatosChile-style harness flow and existing role semantics:
    LSP remains optional, provider-native, and auxiliary.

## Out Of Scope

This feature does not:

- Generate `opencode.jsonc`.
- Modify global OpenCode config under `~/.config/opencode/`.
- Generate `.opencode/opencode.json`.
- Merge or adopt existing unmanaged OpenCode config.
- Preserve or modify arbitrary pre-existing OpenCode config fields.
- Install TypeScript, language servers, or stack dependencies.
- Add custom LSP server entries, per-stack `command`, `env`, `extensions`, or
  `initialization` config.
- Add provider configs, models, permissions, MCP servers, plugins, or agent
  inline config to `opencode.json`.
- Enable LSP by default for all OpenCode harness installs.
- Make LSP evidence mandatory for agents.

## CLI, File, And Manifest Contracts

### CLI Contract

The implementation must introduce an explicit opt-in for OpenCode LSP
configuration. The preferred observable contract is a planner flag:

```bash
node scripts/plan-install.mjs --repo <target> --provider opencode --enable-opencode-lsp
```

Equivalent naming is allowed only if it remains explicit, provider-scoped, and
documented in tests and reports. Without this explicit opt-in, planning must
not include `opencode.json`.

Provider behavior must be:

- `--provider opencode` without LSP opt-in: no `opencode.json` action.
- `--provider opencode --enable-opencode-lsp`: plan a template-backed action
  targeting `opencode.json` when safe.
- Non-OpenCode providers: no `opencode.json` action, even if an LSP flag is
  passed; the command should either ignore the flag with a clear no-op reason
  or fail clearly. The implementer must choose one behavior and cover it in
  tests because both are outcome-equivalent for safety: no non-OpenCode config
  is written.

Rendering and applying keep their existing contracts:

- `render-templates.mjs` renders only from the explicit plan and writes only to
  the explicit render output directory.
- `apply-harness.mjs` applies only authorized plan actions and keeps dry-run
  non-mutating.

### File Contract

Expected new template file:

```text
templates/providers/opencode/opencode.json.tmpl
```

Expected rendered target path when opted in:

```text
opencode.json
```

`opencode.jsonc` is not generated by this feature. If `opencode.jsonc` exists
in the target repository, it is treated as an existing OpenCode configuration
signal that requires a conflict/explicit decision rather than automatic
generation of `opencode.json` beside it.

### Manifest Contract

No manifest schema change is introduced. Applied `opencode.json` is a normal
managed file and must be recorded with:

- template path: `templates/providers/opencode/opencode.json.tmpl`
- exact installed checksum

The manifest must be updated only for successfully applied changes.

## Failure And Non-Destructive Behavior

- Existing unmanaged `opencode.json` must be a conflict, not an overwrite,
  adoption, or merge.
- Existing unmanaged `opencode.jsonc` must be a conflict or explicit-decision
  blocker for this feature, because generating root `opencode.json` beside it
  could silently change project config precedence and behavior.
- Managed `opencode.json` can update only when the current checksum matches the
  manifest checksum.
- Managed user-modified `opencode.json` must remain unchanged and become a
  conflict.
- Missing official OpenCode docs/schema during implementation or verification
  must block or fail verification rather than inventing config.
- Invalid generated config must fail verification.
- The generated config must not include secrets, absolute local paths, custom
  language-server commands, or project-specific assumptions.
- Installing a harness with LSP opt-in may configure OpenCode to try built-in
  LSP servers, but the harness must still document that servers start only when
  file extensions and documented server requirements are satisfied.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

- Official OpenCode docs/schema are the contract. The `customize-opencode`
  helper may be used as research evidence when available, but it is not an
  implementation requirement and must not replace official docs/schema.
- Keep provider-specific config under `templates/providers/opencode/`.
- Keep `templates/base/` free of OpenCode paths and config.
- Do not generate JSONC.
- Do not implement JSON merge/adoption of existing unmanaged OpenCode config.
- Preserve existing manifest/checksum safety rules.
- Preserve existing provider agent guidance that LSP is optional and auxiliary;
  this feature authorizes only the installer-controlled, explicit opt-in config
  path.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Exact flag name for explicit opt-in if it is clear, provider-scoped, and
  covered by tests. `--enable-opencode-lsp` is preferred.
- Internal helper names and decomposition for provider output discovery.
- Whether generated config validation uses the fetched official JSON schema or
  a local equivalent validator limited to this feature's emitted fields.
- Test fixture organization.
- Whether a non-OpenCode provider with the LSP flag fails clearly or produces a
  clear no-op, because both preserve the observable safety outcome: no
  OpenCode config is planned or written for other providers.

These choices are delegated because they cannot change the specified user
outcome: only explicit OpenCode opt-in can plan a minimal, schema-valid,
non-destructively managed `opencode.json`.

The implementer may not decide:

- To enable LSP by default.
- To generate `opencode.jsonc`.
- To overwrite, adopt, or merge unmanaged OpenCode config.
- To add custom LSP server entries or install language-server dependencies.
- To place OpenCode config in base templates.
- To treat LSP evidence as mandatory or conclusive.

## Repository Knowledge Impact

This feature introduces durable provider-config behavior that likely requires
steward review after implementation. Durable docs may need updates for:

- provider-specific config templates outside `agents/`;
- explicit OpenCode LSP opt-in behavior;
- validation of generated `opencode.json` against official schema;
- non-destructive handling of unmanaged `opencode.json` and `opencode.jsonc`.

The feature must not update durable docs during spec creation. After
implementation, the repository-steward gate decides whether to update
`docs/architecture.md`, `docs/conventions.md`, `docs/verification.md`, or
`CHECKPOINTS.md` within its allowlist.

## Acceptance Criteria

Implementation is accepted when:

1. `templates/providers/opencode/opencode.json.tmpl` exists.
2. Planning includes `opencode.json` only for provider `opencode` with explicit
   LSP opt-in.
3. Planning without explicit LSP opt-in does not include `opencode.json`.
4. The generated `opencode.json` contains only `$schema` and `lsp: true` and
   validates against the official OpenCode config schema or equivalent local
   validation for emitted fields.
5. `opencode.jsonc` is not generated.
6. Existing unmanaged `opencode.json` is preserved and reported as a conflict.
7. Existing unmanaged `opencode.jsonc` is preserved and reported as a conflict
   or explicit-decision blocker.
8. Managed unchanged `opencode.json` can update safely.
9. Managed user-modified `opencode.json` is preserved and reported as a
   conflict.
10. Successful apply records `opencode.json` in the manifest with exact written
    checksum.
11. Repeating the same LSP opt-in install/update is idempotent.
12. Base templates contain no OpenCode config paths or LSP config.
13. Generated agent guidance still treats LSP as optional, provider-native,
    doc-verified, and auxiliary.
14. No language-server install, TypeScript install, global OpenCode config, or
    custom LSP server config is introduced.

## Verification

Required verification:

1. Refresh the skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Confirm changed JSON parses, including `feature_list.json` if changed.
3. Run syntax checks for changed `.mjs` files:

   ```bash
   node --check <changed-file>.mjs
   ```

4. Run focused planning tests for:
   - provider `opencode` without LSP opt-in: no `opencode.json` action;
   - provider `opencode` with LSP opt-in: `opencode.json` action;
   - non-OpenCode provider behavior when LSP opt-in is supplied;
   - unmanaged `opencode.json` conflict;
   - unmanaged `opencode.jsonc` conflict/blocker.
5. Run focused rendering tests proving the generated config has no unresolved
   placeholders and contains only the approved minimal fields.
6. Validate generated `opencode.json` against `https://opencode.ai/config.json`
   or an equivalent local validator for this feature's emitted fields.
7. Run apply tests in disposable targets for create, managed unchanged update,
   managed modified conflict, dry-run non-mutation, manifest checksum, and
   idempotence.
8. Confirm no `opencode.jsonc`, `.opencode/opencode.json`, global OpenCode
   config, language-server install, or custom LSP server config is generated.
9. Confirm base templates contain no OpenCode config paths or provider-specific
   LSP config.
10. Confirm OpenCode LSP guidance remains optional, doc-verified, and auxiliary.
11. Confirm no absolute developer-machine paths, secrets, or DatosChile-specific
    target content were added to distributable artifacts.

## Risks And Unknowns

- Official OpenCode docs/schema may change; implementation must verify current
  official docs before relying on config shape.
- Some users may already have unmanaged OpenCode config with `lsp: true`; this
  feature intentionally preserves it as unmanaged instead of adopting or
  merging it. Safe adoption/merge can be a later feature.
- JSONC is officially supported by OpenCode, but this feature avoids generating
  it because JSON is simpler to validate with strict tooling and keeps the
  external contract narrower.
- Enabling `lsp: true` does not guarantee a specific server starts; server
  startup still depends on file extensions and documented per-language
  requirements.
