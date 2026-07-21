# Feature 10: Add the OpenCode provider adapter

## Intent And User Outcome

Add the first provider-specific adapter templates for generated harnesses:
OpenCode agent templates. Users selecting `opencode` as the provider should
receive OpenCode-compatible general-role agents under `.opencode/agents/`
while base templates remain provider-independent.

The generated OpenCode harness should preserve the canonical operational
flow: feature backlog, checkpoints, durable docs, progress tracking,
leader orchestration, spec-builder assumptions, focused implementation,
strict review, bounded exploration, and repository-steward documentation
governance.

## Current Evidence

- `feature_list.json` feature 10 is pending and requires OpenCode
  templates under `templates/providers/opencode/agents/`.
- `SPEC.md` defines OpenCode as the MVP provider and lists provider files
  as `.opencode/agents/*.md`.
- `docs/architecture.md`, `docs/conventions.md`, `docs/verification.md`,
  and `CHECKPOINTS.md` require provider general-role templates under
  `templates/providers/<provider>/agents/` and require an explicit
  repository-steward gate.
- `scripts/plan-install.mjs` already looks for provider templates under
  `templates/providers/${provider}/agents` and maps them to
  `.opencode/agents/<role>.md` for the supported provider.
- `templates/providers/opencode/agents/` does not yet exist.
- Feature 9 removed harness-local `code-nav`; OpenCode guidance must use
  optional, provider-native, doc-verified semantic navigation/LSP guidance
  instead.

## Scope

This feature must:

1. Create OpenCode provider agent templates under:

   ```text
   templates/providers/opencode/agents/
   ```

2. Provide templates for these general roles:
   - `leader`
   - `spec-builder`
   - `implementer`
   - `reviewer`
   - `explorer`
   - `repository-steward`

3. Render those templates to:

   ```text
   .opencode/agents/<role>.md
   ```

   when the selected provider is `opencode`.

4. Keep base templates provider-independent; OpenCode paths, frontmatter,
   and provider-specific agent formatting must remain outside
   `templates/base/`.
5. Preserve generic delegation boundaries and role responsibilities:
   - `leader` orchestrates, delegates, closes sessions, and does not
     implement product code.
   - `spec-builder` defines feature specs through assumptions, preview,
     explicit approval, and backlog updates.
   - `implementer` implements exactly one approved feature unit.
   - `reviewer` validates and reports a verdict without editing product
     files.
   - `explorer` collects bounded factual evidence without deciding scope.
   - `repository-steward` updates only allowlisted durable repository docs
     after implementation and before review.
6. Generate `repository-steward` as a separate OpenCode agent because
   OpenCode supports file-based agents; do not replace it with only an
   embedded leader instruction in this feature.
7. Include feature-9 semantic-navigation guidance in OpenCode prompts:
   - do not mention or depend on `code-nav`;
   - OpenCode LSP/provider-native semantic navigation is optional;
   - start with `https://opencode.ai/docs/lsp` as the initial official
     reference;
   - verify current official OpenCode documentation before configuring,
     activating, or relying on LSP;
   - if the known link is stale, unavailable, or unusable, search for
     current official OpenCode LSP documentation;
   - if current official docs cannot be verified, do not invent
     configuration and continue with direct reads, text/path search, tests,
     docs, and other available evidence.
8. Add or update focused tests so planning and rendering cover OpenCode
   provider templates.
9. Verify generated OpenCode agent frontmatter is structurally valid for
   OpenCode file agents.

## Out Of Scope

This feature does not:

- Add providers other than OpenCode.
- Create or modify `opencode.json`, `opencode.jsonc`, or global OpenCode
  configuration.
- Install, enable, or configure OpenCode LSP or language servers.
- Add a custom semantic-navigation tool or restore `code-nav`.
- Add specialized stack-specific agents.
- Implement conservative update behavior.
- Change manifest schema or checksum semantics.
- Implement package validation or publication.

## CLI, File, And Manifest Contracts

### CLI Contract

Existing CLIs keep their names and modes. Observable provider behavior for
OpenCode must be:

- `plan-install.mjs --provider opencode` includes actions for OpenCode
  provider agent templates when they exist.
- Provider agent actions target `.opencode/agents/<role>.md`.
- Planning remains read-only except for explicitly requested plan output.
- Rendering writes only to the explicit render output directory and does
  not mutate final target paths.
- Applying remains governed by existing conservative plan/apply behavior;
  unmanaged existing `.opencode/agents/*.md` files are conflicts, not
  implicit updates or adoptions.

No new CLI flags are required by this feature.

### File Contract

Expected new template files:

```text
templates/providers/opencode/agents/leader.md.tmpl
templates/providers/opencode/agents/spec-builder.md.tmpl
templates/providers/opencode/agents/implementer.md.tmpl
templates/providers/opencode/agents/reviewer.md.tmpl
templates/providers/opencode/agents/explorer.md.tmpl
templates/providers/opencode/agents/repository-steward.md.tmpl
```

Expected rendered target files:

```text
.opencode/agents/leader.md
.opencode/agents/spec-builder.md
.opencode/agents/implementer.md
.opencode/agents/reviewer.md
.opencode/agents/explorer.md
.opencode/agents/repository-steward.md
```

The exact prompt wording may differ from this repository's live OpenCode
agents, but generated templates must preserve the same role boundaries,
non-destructive behavior, and provider-native semantic-navigation rules.

### OpenCode Frontmatter Contract

Each generated OpenCode agent template must include valid file-agent
frontmatter. The implementation must verify current official OpenCode
documentation or schema before relying on frontmatter fields whose exact
shape is not already proven in this repository.

Templates must avoid hard-coding local model IDs from this repository as a
portable requirement. They may use placeholders, omit optional model fields,
or use documented provider-neutral/default-safe fields, as long as rendered
agents are valid and portable.

### Manifest Contract

No manifest schema change is introduced. OpenCode provider files are normal
managed files when installed through the existing plan/render/apply flow and
must be recorded with their template path and exact installed checksum by
the existing manifest behavior.

## Failure And Non-Destructive Behavior

- OpenCode provider templates install only when provider selection is
  `opencode`.
- Existing unmanaged `.opencode/agents/*.md` files in a target repository
  remain conflicts and must not be overwritten or adopted implicitly.
- Missing required placeholders must fail rendering clearly.
- Invalid OpenCode frontmatter must fail tests or validation rather than
  being accepted silently.
- The feature must not create or modify OpenCode configuration files.
- Missing or unavailable OpenCode LSP must not block harness use.
- If current official OpenCode LSP documentation cannot be verified, agents
  must continue without LSP and must not invent configuration.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

- Do not require a non-registry skill. If an OpenCode customization helper
  is available in a given agent environment, it may be used as research
  evidence, but it is not an implementation requirement.
- Verify OpenCode frontmatter shape with current official OpenCode docs or
  schema when needed.
- Keep provider-specific files under `templates/providers/opencode/agents/`.
- Keep `templates/base/` free of OpenCode-specific paths and frontmatter.
- Do not mention `code-nav` in active generated OpenCode guidance.
- Do not add automatic LSP installation or configuration.
- Preserve the canonical DatosChile-style harness flow while genericizing
  project-specific names, paths, architecture, commands, and decisions.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Exact prompt wording, section names, and ordering inside each agent
  template.
- Whether optional OpenCode frontmatter fields such as model or temperature
  are omitted, placeholder-driven, or documented defaults, as long as the
  rendered file remains valid and portable.
- Test fixture organization for provider planning/rendering.
- Internal helper names and test helper decomposition.
- Whether to copy role text from live agents or use a faithful generalized
  abstraction, as long as observable role boundaries and acceptance
  outcomes are equivalent.

These choices are delegated because alternatives do not change the
observable contract: provider templates exist, render to the correct paths,
validate as OpenCode agents, preserve role boundaries, and remain
non-destructive.

The implementer may not decide:

- To omit `repository-steward` from OpenCode templates.
- To put OpenCode-specific paths or frontmatter in base templates.
- To restore or reference `code-nav` as active guidance.
- To create or edit `opencode.json` automatically.
- To install or configure LSP automatically.
- To overwrite unmanaged target OpenCode agent files.
- To hard-code DatosChile-specific project content into generated templates.

## Repository Knowledge Impact

This feature realizes durable provider-template contracts already recorded
in `SPEC.md`, `docs/architecture.md`, `docs/conventions.md`,
`docs/verification.md`, and `CHECKPOINTS.md`.

Expected durable-doc impact is limited. The steward gate should verify
whether any durable docs need small clarifications after implementation,
especially around OpenCode frontmatter validation or provider-template
verification. If implementation follows existing durable rules without
adding new architecture, no durable doc updates may be needed.

## Acceptance Criteria

Implementation is accepted when:

1. `templates/providers/opencode/agents/` exists and contains templates for
   `leader`, `spec-builder`, `implementer`, `reviewer`, `explorer`, and
   `repository-steward`.
2. Planning with provider `opencode` produces provider actions targeting
   `.opencode/agents/<role>.md` for all six roles.
3. OpenCode provider templates render successfully with representative
   backend, frontend, and generic configurations where existing rendering
   fixtures support those variants.
4. Rendered OpenCode agents have valid file-agent frontmatter according to
   verified OpenCode documentation/schema or an equivalent local validator.
5. Generated OpenCode prompts preserve generic role boundaries and do not
   authorize leader implementation, reviewer edits, explorer decisions, or
   steward edits outside the durable-doc allowlist.
6. `repository-steward` is generated as a separate OpenCode agent.
7. Base templates remain provider-independent and contain no OpenCode paths
   or frontmatter.
8. OpenCode templates do not mention `code-nav` as active guidance.
9. OpenCode templates include feature-9 provider-native semantic-navigation
   guidance: optional LSP, current official documentation verification,
   stale-link fallback search, no invented configuration, and non-LSP
   evidence fallback.
10. Existing unmanaged `.opencode/agents/*.md` files are planned as
    conflicts rather than overwritten or adopted.
11. OpenCode files install only when provider selection is `opencode`.
12. No automatic `opencode.json`, LSP, or language-server configuration is
    introduced.

## Verification

Required verification:

1. Refresh the skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Confirm changed JSON parses, including `feature_list.json` if changed.
3. Run JavaScript syntax checks for changed `.mjs` files:

   ```bash
   node --check <changed-file>.mjs
   ```

4. Run focused planning tests that prove provider `opencode` produces
   `.opencode/agents/*.md` actions for the six roles.
5. Run focused rendering tests that render OpenCode provider templates and
   confirm no unresolved required placeholders remain.
6. Verify rendered agent frontmatter is valid for OpenCode file agents.
7. Verify an unmanaged existing `.opencode/agents/<role>.md` in a
   representative target remains a conflict.
8. Verify base templates contain no OpenCode-specific paths or frontmatter.
9. Search active templates and prompts for `code-nav`; any remaining
   mention must be historical or intentionally scoped, not active guidance.
10. Verify OpenCode LSP guidance follows feature 9: optional,
    doc-verified, stale-link fallback, no invented configuration, and
    non-LSP fallback evidence.
11. Confirm no `opencode.json`, language-server install, or LSP config file
    is created by this feature.
12. Confirm changed Markdown has no broken local paths introduced by this
    feature.
13. Confirm no absolute developer-machine paths, secrets, or
    DatosChile-specific target content were added to distributable
    artifacts.

## Risks And Unknowns

- OpenCode agent frontmatter and configuration support may change; the
  implementation must verify current official documentation/schema rather
  than guessing.
- Portable defaults for model/frontmatter fields require care so generated
  agents are useful without depending on local model IDs.
- Provider templates must be detailed enough to preserve the canonical
  harness flow while avoiding DatosChile-specific target content.
- Feature 9 changed semantic-navigation expectations; tests must ensure new
  OpenCode templates do not accidentally restore `code-nav` wording.
