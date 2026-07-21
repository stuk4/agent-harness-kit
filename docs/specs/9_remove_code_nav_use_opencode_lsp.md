# Feature 9: Remove code-nav and use optional provider-native OpenCode LSP guidance

## Intent And User Outcome

Remove the harness-local `code-nav` semantic-navigation tool and replace
its mandatory guidance with optional provider-native LSP guidance. The
first concrete provider target is OpenCode: generated OpenCode harness
instructions should tell agents to use OpenCode's native LSP capability
when it is available and verified from current official documentation.

Users should no longer see the harness promise a custom TypeScript,
Python, or multi-language semantic-navigation implementation. Instead,
agents should rely on provider capabilities, direct file reads, text/path
search, and other verifiable evidence. LSP should improve navigation when
available, but absence of LSP must not block ordinary harness work.

## Current Evidence

The current repository contains a harness-local `code-nav` implementation
and live prompt guidance:

- `.agents/scripts/code-nav.mjs` dispatches to the current code-nav core.
- `.agents/scripts/code-nav/` contains the implementation, TypeScript
  adapter, and tests.
- `.agents/code-nav.md` documents the code-nav helper contract.
- `AGENTS.md`, `.opencode/agents/implementer.md`,
  `.opencode/agents/explorer.md`, `.opencode/agents/reviewer.md`, and
  `docs/verification.md` reference current `code-nav` usage.
- Generated harness templates include `{{code_nav_supported_languages}}`
  as a placeholder contract.

The original feature-9 direction would have expanded `code-nav` to Python
partial support. That direction is superseded by this spec: the harness
must remove the custom `code-nav` capability rather than expanding it.

## Scope

This feature must:

1. Remove `code-nav` as a harness-local tool and as a promised or
   required semantic-navigation capability.
2. Remove code-nav implementation, documentation, and tests that exist
   solely to support the harness-local tool, including expected paths:
   - `.agents/scripts/code-nav.mjs`
   - `.agents/scripts/code-nav/`
   - `.agents/code-nav.md`
3. Replace mandatory `code-nav` instructions in live prompts, generated
   templates, durable docs, and verification guidance with provider-native
   semantic-navigation wording.
4. Add concrete OpenCode guidance that treats LSP as optional and
   provider-native.
5. Use `https://opencode.ai/docs/lsp` as the initial official reference
   for OpenCode LSP.
6. Require agents to treat OpenCode LSP documentation as a live source:
   before configuring or activating LSP, the agent must check current
   official OpenCode documentation.
7. If the known OpenCode LSP link is stale, unavailable, or redirects to
   unusable content, require the agent to search for current official
   OpenCode LSP documentation before acting.
8. If current official documentation cannot be verified, require the agent
   to leave LSP unconfigured/unverified, continue without blocking, and
   avoid inventing configuration.
9. Preserve non-LSP fallback guidance: direct file reads, text/path search,
   provider tools, tests, docs, and other evidence remain valid navigation
   sources.
10. Leave a provider-extension pattern for future providers without adding
    concrete LSP instructions for providers other than OpenCode in this
    feature.

## Out Of Scope

This feature does not:

- Implement a custom LSP client.
- Replace `code-nav` with another harness-local multi-language semantic
  navigation tool.
- Add Python, TypeScript, or any other language-specific semantic adapter.
- Install language servers such as `pyright`, `typescript-language-server`,
  `pylsp`, `gopls`, or `rust-analyzer`.
- Automatically create or modify OpenCode, editor, LSP, package-manager,
  or target-repository configuration files.
- Require LSP for harness installation, update, implementation, review, or
  exploration.
- Add concrete LSP setup instructions for providers other than OpenCode.
- Treat unavailable LSP as a harness validation failure.

## CLI, File, And Manifest Contracts

### CLI Contract

After this feature, there is no harness-local `code-nav` CLI contract.
The CLI entry point `.agents/scripts/code-nav.mjs` must be removed rather
than expanded.

No new replacement CLI is introduced by this feature.

### File Contract

Expected files to remove include:

```text
.agents/scripts/code-nav.mjs
.agents/scripts/code-nav/
.agents/code-nav.md
```

Expected files that may need reference updates include, but are not
limited to:

```text
AGENTS.md
.opencode/agents/implementer.md
.opencode/agents/explorer.md
.opencode/agents/reviewer.md
docs/verification.md
templates/base/AGENTS.md.tmpl
templates/PLACEHOLDER_CONTRACT.md
templates/providers/opencode/agents/*.md.tmpl
```

Any `{{code_nav_supported_languages}}` generated-template contract must be
removed or replaced with provider-native semantic-navigation wording. New
template placeholders, if any, must not imply that the harness owns or
installs LSP support.

### Provider Contract

For OpenCode, generated and live agent guidance must state that:

- LSP is an optional OpenCode/provider capability, not a harness-local
  requirement.
- Agents should check current official OpenCode LSP documentation before
  configuring, activating, or relying on LSP.
- The initial reference is `https://opencode.ai/docs/lsp`.
- If that reference is stale or unavailable, agents should search for the
  current official OpenCode LSP documentation.
- If no current official documentation can be verified, agents should not
  invent configuration and should continue with non-LSP evidence.

For future providers, this feature may document the generic extension
point: provider adapters can later declare whether they support native LSP
or equivalent semantic navigation, but no non-OpenCode provider-specific
behavior is implemented here.

### Manifest Contract

No target harness manifest or checksum schema changes are introduced by
this feature. Removing generated references to code-nav and adding
OpenCode LSP guidance still uses the existing manifest ownership and
checksum protections when installed or updated in target repositories.

## Failure And Non-Destructive Behavior

- Removing `code-nav` must not add any destructive write behavior.
- The harness must not install language servers automatically.
- The harness must not create or edit OpenCode/LSP configuration files
  automatically in this feature.
- If OpenCode LSP is unavailable, unconfigured, or undocumented in the
  current environment, the agent must continue without blocking.
- If official documentation cannot be verified, the agent must avoid
  guessing configuration syntax or commands.
- Agents must continue to verify code impact through direct reads,
  searches, tests, docs, and provider-native tools where available.
- Target-repository files remain protected by existing plan/apply,
  manifest ownership, and checksum rules.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

- Remove `code-nav` files and references instead of retaining it as a
  deprecated required tool.
- Do not add a custom LSP client or language-specific semantic adapter.
- Do not add runtime dependencies for semantic navigation.
- Do not make OpenCode LSP mandatory.
- Do not hard-code unofficial LSP setup commands as authoritative.
- Keep the OpenCode LSP URL as an initial reference, not as the only
  acceptable evidence if it becomes stale.
- Preserve the rule that navigation evidence is not proof of complete
  functional impact; agents must still verify with direct evidence and
  relevant checks.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Exact wording and section placement for the new LSP guidance.
- Whether to replace `code-nav` references with a shared phrase such as
  "provider-native semantic navigation" or more role-specific wording.
- How to organize reference-removal verification searches.
- Whether removed `code-nav` tests are deleted outright or replaced by
  tests/checks that verify the absence of mandatory `code-nav` guidance.
- Whether a new provider capability placeholder is needed, as long as it
  does not imply harness-owned LSP installation or support.

These are outcome-equivalent because they do not change observable user
behavior: `code-nav` is gone, OpenCode LSP is optional and doc-verified,
and non-LSP fallback remains available.

The implementer may not decide:

- To keep `code-nav` as a required or advertised harness capability.
- To implement partial Python support or any other language adapter.
- To install language servers automatically.
- To generate or modify LSP configuration without explicit future
  authorization outside this feature.
- To make missing LSP block harness operation or validation.
- To invent OpenCode LSP configuration when current official docs cannot
  be verified.

## Repository Knowledge Impact

This feature changes durable repository knowledge because the current
harness instructions describe `code-nav` as the semantic-navigation helper.
After implementation, durable docs and prompts must communicate that
semantic navigation is provider-native and optional.

Expected knowledge updates include:

- `AGENTS.md`: remove the `code-nav` section and replace it with
  provider-native semantic-navigation guidance and non-LSP fallback rules.
- `.opencode/agents/*.md`: add OpenCode LSP guidance where relevant,
  including the official documentation check and stale-link fallback.
- `docs/verification.md`: remove code-nav test/doctor requirements and
  add verification for absence of mandatory code-nav references.
- Generated templates: remove `{{code_nav_supported_languages}}` or any
  equivalent required code-nav wording.

The steward gate must decide whether `docs/architecture.md`,
`docs/conventions.md`, or `CHECKPOINTS.md` need durable updates after the
implementation, especially if provider-native semantic navigation becomes
an architectural convention.

## Acceptance Criteria

Implementation is accepted when:

1. `.agents/scripts/code-nav.mjs`, `.agents/scripts/code-nav/`, and
   `.agents/code-nav.md` are removed.
2. Live prompts, generated templates, and durable docs no longer require
   or advertise `code-nav` as a harness capability.
3. `feature_list.json` and template placeholder contracts no longer expose
   `{{code_nav_supported_languages}}` as a required generated-harness
   input.
4. OpenCode agent guidance treats LSP as optional provider-native
   functionality.
5. OpenCode guidance points first to `https://opencode.ai/docs/lsp` and
   instructs agents to verify current official documentation before
   configuring or activating LSP.
6. If the known link is stale or unavailable, OpenCode guidance instructs
   agents to search for current official OpenCode LSP documentation.
7. If current official documentation cannot be verified, guidance instructs
   agents to continue without LSP and not invent configuration.
8. The harness remains usable without LSP through direct reads, text/path
   search, provider tools, tests, and other verifiable evidence.
9. No automatic language-server installation or LSP configuration write is
   introduced.
10. Existing non-destructive install/update behavior, manifest ownership,
    and checksum protections are preserved.

## Verification

Required verification:

1. Refresh the skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Confirm changed JSON parses, including `feature_list.json`.
3. Confirm changed Markdown has no broken local paths introduced by this
   feature.
4. Confirm no absolute developer-machine paths or obvious secrets were
   added to distributable artifacts.
5. Search the repository for `code-nav` and confirm any remaining mentions
   are historical, intentionally scoped, or part of archived/feature-spec
   discussion rather than active required guidance.
6. Search for `{{code_nav_supported_languages}}` and confirm it is removed
   from active template contracts.
7. Confirm `.agents/scripts/code-nav.mjs`, `.agents/scripts/code-nav/`,
   and `.agents/code-nav.md` no longer exist.
8. Confirm OpenCode guidance references `https://opencode.ai/docs/lsp` as
   an initial official reference and requires checking current official
   documentation before configuring or activating LSP.
9. Confirm guidance handles stale or unavailable OpenCode LSP docs by
   searching for current official documentation and continuing without LSP
   if verification fails.
10. Confirm no validation/test command still requires `code-nav` or its
    removed doctor/tests.
11. Confirm any changed `.mjs` files pass syntax checks with
    `node --check <changed-file>.mjs`.

## Risks And Unknowns

- OpenCode LSP documentation may change; prompts must treat the URL as an
  initial reference and require current official verification.
- Removing `code-nav` may require careful prompt updates so agents retain
  enough evidence-gathering guidance without semantic navigation.
- Future provider adapters may need their own LSP guidance, but this
  feature intentionally implements only OpenCode-specific guidance.
- Some historical references to `code-nav` may remain in archived feature
  specs or progress reports; verification must distinguish historical
  records from active required guidance.
