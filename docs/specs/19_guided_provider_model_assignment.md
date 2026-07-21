# Feature 19: Guide Provider Model Assignment For Generated Agents

## Intent And User Outcome

When installing a harness for OpenCode, the AI creating the harness should be
able to choose explicit models for generated agents according to each agent's
role and the user's preferred cost/capability profile.

The user outcome is an approved table of model assignments before generated
agent files are rendered. Fast exploratory agents can use cheaper or faster
models, while specification, orchestration, implementation, review, and
stewardship agents can use models appropriate to their responsibility. If no
model assignment is approved, generated agents omit `model:` and OpenCode uses
its normal default model behavior.

This feature does not change the existing harness temperature design. Existing
`temperature` values in generated agent templates must remain unchanged unless
a separate approved feature explicitly changes them.

## Scope

- Add a provider-scoped model-assignment workflow for generated OpenCode agent
  files.
- Add a read-only OpenCode model discovery path that can execute the provider
  command `opencode models` only during OpenCode harness setup.
- Allow fallback to a user-provided list of exact available model IDs when the
  provider command is missing, fails, is unavailable, or changes output format.
- Allow the user to continue without explicit model assignment; in that case no
  generated OpenCode agent receives a `model:` frontmatter line.
- Support the generated base OpenCode roles:
  - `leader`
  - `spec-builder`
  - `implementer`
  - `reviewer`
  - `explorer`
  - `repository-steward`
- Let the installing AI propose assignments using one of these user-approved
  profiles:
  - `economy`: prefer cheaper/faster models where role safety allows.
  - `balanced`: balance token/cost savings with strong role performance.
  - `smart`: prefer stronger models for decision-heavy and code-heavy roles.
  - `max_performance`: prefer the strongest suitable models supplied by
    discovery or the user.
- Render explicit `model:` frontmatter only from an approved per-agent
  assignment.
- Preserve the approved selected assignments in install/update artifacts so
  later updates can keep rendering the same selected models unless the user
  approves a replacement assignment.

## Out Of Scope

- Support for Claude Code or any other future provider. Future providers may
  add their own discovery command and assignment mapping in separate features.
- Benchmarking models, querying live prices, validating credentials, proving
  remote availability, or measuring token usage.
- Automatically choosing models without showing the proposed assignment and
  receiving explicit user approval.
- Hard-coding concrete local model IDs into portable templates.
- Changing `temperature`, `permission`, tools, LSP behavior, reasoning effort,
  provider-native config files, or global `opencode.json` model settings.
- Assigning models to specialized agents beyond the base generated roles listed
  above. If specialized agents are introduced later, they need a separate
  contract or an explicitly approved default behavior.

## CLI, File, And Manifest Contracts

### Discovery Command Contract

The implementation must provide a read-only model discovery entry point for the
skill package, named:

```bash
node scripts/discover-models.mjs --repo <path> --provider opencode [--json]
```

Repository-root documentation may show the equivalent package-root path:

```bash
node skills/agent-harness-kit/scripts/discover-models.mjs --repo <path> --provider opencode [--json]
```

For `--provider opencode`, this command may run provider-native discovery using
`opencode models` with the target repository as its working directory. It must
execute the provider command without shell interpolation, must not write to the
target repository, and must not treat provider discovery as authorization to
mutate harness files.

Machine-readable output must be deterministic and include at least:

```json
{
  "mode": "discover-models",
  "provider": "opencode",
  "status": "available | unavailable",
  "source": "opencode_models | unavailable",
  "models": ["provider/model-id"],
  "warnings": []
}
```

If `opencode models` is unavailable, exits unsuccessfully, times out, or cannot
be parsed safely, discovery must return `status: "unavailable"` with a warning
that the installing AI can show to the user. Discovery failure must not block a
normal install path because the user can provide the list manually or continue
without explicit model assignment.

Unsupported providers remain errors for this feature rather than silently using
OpenCode behavior.

### User Approval And Assignment Input

The installing AI owns the proposal step. It must:

1. Obtain available model IDs from discovery or from an exact user-provided
   list.
2. Ask the user for one of the supported profiles: `economy`, `balanced`,
   `smart`, or `max_performance`.
3. Propose a table mapping each generated base OpenCode role to either a model
   ID or no explicit assignment.
4. Explain role intent briefly enough that the user can see why cheaper/faster
   models may be appropriate for `explorer` and stronger models may be
   appropriate for decision-heavy or code-heavy roles.
5. Ask for explicit approval before the assignment is supplied to planning or
   rendering.

Approved assignment data supplied to the deterministic scripts must use this
shape:

```json
{
  "provider": "opencode",
  "profile": "economy | balanced | smart | max_performance",
  "source": "opencode_models | manual_user",
  "approved": true,
  "agents": {
    "leader": "provider/model-id",
    "spec-builder": "provider/model-id",
    "implementer": "provider/model-id",
    "reviewer": "provider/model-id",
    "explorer": "provider/model-id",
    "repository-steward": "provider/model-id"
  }
}
```

The exact transport is left to the implementer only if the observable contract
is preserved. An approved JSON file passed to planning is acceptable. Inline CLI
JSON or another deterministic input form is acceptable only if it remains safe,
documented, testable, and equivalent for users and automation.

Validation requirements:

- `provider` must match the install provider.
- `approved` must be `true`; unapproved data must be rejected before rendering.
- `profile` must be one of the supported profiles.
- `source` must be `opencode_models` or `manual_user`.
- Agent keys must be limited to the generated base OpenCode roles in this spec.
- Model IDs must be non-empty strings in basic provider/model form with no
  whitespace, for example `<provider>/<model-id>`.
- When a discovered or user-supplied available-model list is present, selected
  model IDs must come from that list unless the user explicitly confirms an
  override in the approval step.

### Plan Contract

Install plans may include an optional top-level `agent_model_assignment` object
with the approved assignment shape above. If absent, no explicit model
frontmatter is rendered.

Human plan output must report whether model assignment is:

- not requested,
- unavailable and skipped,
- supplied manually, or
- approved for specific agents.

JSON plan output must preserve the selected assignment exactly enough for
rendering and for review by the user or automation. It must not require storing
the entire raw provider command output.

### Template And Render Contract

OpenCode agent templates must not hard-code concrete local model IDs. They must
use optional, provider-scoped placeholders or an outcome-equivalent template
mechanism that renders:

```yaml
model: <provider/model-id>
```

only when the matching agent has an approved assignment.

When no assignment exists for an agent, the rendered frontmatter must omit the
`model:` line entirely instead of rendering an empty, null, commented, or
placeholder value.

The placeholder contract must remain deterministic. Any optional model
placeholder introduced by this feature must resolve either to a complete valid
`model:` line or to an empty string before output is written.

Existing generated `temperature` values must be unchanged by this feature.

### Install Report And Manifest Contract

Install reports must summarize selected model assignments by agent when an
assignment is approved. If no assignment is approved, reports must say that
generated agents rely on the provider default model.

The manifest must preserve selected model assignments for generated provider
agents using a provider-scoped top-level field such as:

```json
{
  "agent_model_assignment": {
    "provider": "opencode",
    "profile": "balanced",
    "source": "opencode_models",
    "agents": {
      "explorer": "provider/model-id"
    }
  }
}
```

The manifest must not store unapproved proposals. It should store only selected
assignments needed to reproduce future renders, not the full raw discovery
output.

Generated agent files remain normal managed files. Their installed checksums
must include the exact rendered `model:` lines, and updates may overwrite only
when manifest ownership and checksum evidence allow it.

On update:

- If a new approved assignment is supplied, managed unchanged agent files may be
  re-rendered with the new selected models.
- If no new assignment is supplied but the manifest contains a previous
  `agent_model_assignment`, the previous assignment remains the default render
  input so updates do not silently remove model frontmatter.
- If neither the update input nor the manifest contains an assignment, agents
  render without `model:`.
- User-modified managed agents whose current checksum differs from manifest
  must be preserved and reported as conflicts.

## Failure And Non-Destructive Behavior

- Model discovery is read-only and must never write target-repository files.
- Failure to discover models with `opencode models` must not block installation.
- Invalid assignment JSON, unknown agent names, unsupported profiles, invalid
  model ID shape, or provider mismatches must fail before any target-repository
  mutation.
- Unapproved model assignments must not be rendered.
- Existing unmanaged OpenCode agent files remain conflicts and must not be
  adopted or overwritten implicitly.
- Managed user-modified agent files remain conflicts when checksums mismatch.
- Manifest updates must include only successfully applied files and the selected
  assignment state that corresponds to those applied files.
- The implementation must not silently fall back from an unsafe update to an
  overwrite or to removing model lines.

## Implementation Constraints And Required Skills

Required skills: none.

Implementation constraints:

- Keep provider-specific model discovery and model frontmatter behavior under
  OpenCode-specific scripts, templates, docs, or adapters.
- Do not move OpenCode paths, `model:` frontmatter, or provider command details
  into base templates.
- Validate OpenCode frontmatter shape against current official OpenCode
  documentation or schema when needed.
- Use no shell interpolation when invoking `opencode models`.
- Preserve existing `temperature` values exactly unless another approved
  feature changes them.
- Preserve the existing planning/render/apply separation. Discovery and
  planning may prepare data but must not apply target-repository changes.
- Keep generated files free of unresolved placeholders, absolute local paths,
  secrets, and concrete model IDs that were not selected through the approved
  assignment flow.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Internal helper names and module decomposition for discovery, validation,
  and render context construction.
- Whether assignment input is supplied to planning through a JSON file, inline
  JSON, or another deterministic documented mechanism, provided the approved
  assignment contract, validation behavior, and user-visible outcomes are the
  same.
- The exact human-readable table formatting in plan and install reports,
  provided each agent and selected model are visible.
- The exact safe parser for `opencode models` output, provided parse failure
  becomes `status: "unavailable"` rather than a blocking install failure.
- The exact ranking prompt wording used by generated instructions for the
  installing AI, provided the role/profile behavior and explicit approval
  requirement remain observable.
- Test fixture layout and helper names.

These choices are delegated because alternatives do not change the specified
observable outcome: discovery is read-only, assignments are approved before
rendering, templates omit models by default, selected models render into the
correct generated agents, temperature is unchanged, and update safety remains
checksum-governed.

The implementer may not decide:

- To hard-code this repository's local model IDs into portable templates.
- To assign models without user approval.
- To make `opencode models` failure block installation.
- To change `temperature` as part of this feature.
- To write model settings into `opencode.json` instead of generated agent
  frontmatter.
- To weaken manifest ownership or checksum conflict behavior.

## Repository Knowledge Impact

This feature likely changes durable repository knowledge after implementation:

- `docs/architecture.md` may need to record provider-scoped model assignment as
  part of the OpenCode provider boundary and manifest preservation behavior.
- `docs/conventions.md` may need template and CLI conventions for optional
  model placeholders, discovery commands, and approved assignment input.
- `docs/verification.md` may need required checks for model assignment renders,
  discovery fallback, unchanged temperature, and update preservation.

The repository-steward gate should run after implementation if durable docs or
verification policy are changed.

## Acceptance Criteria

1. A read-only OpenCode model discovery command exists, supports `--repo`,
   `--provider opencode`, and `--json`, and reports unavailable discovery
   without mutating the target repository.
2. The model-assignment workflow allows the installing AI to use discovered or
   user-provided exact model IDs, choose a supported profile, show a per-agent
   proposal, and proceed only after explicit user approval.
3. Plans can carry an approved `agent_model_assignment`; without one, generated
   OpenCode agents omit `model:` and use provider defaults.
4. Generated OpenCode agent templates never hard-code concrete local model IDs.
5. Rendered agents with approved assignments include the correct `model:` line
   for each assigned base role.
6. Rendered agents without assignments omit `model:` entirely.
7. Existing generated `temperature` values are unchanged in all rendered
   OpenCode agents.
8. Invalid assignment inputs fail before target-repository mutation.
9. Install reports and manifests preserve selected assignments without storing
   unapproved proposals or raw provider command output.
10. Updates preserve previous manifest assignments when no replacement is
    supplied, and they preserve user-modified agent files as checksum conflicts.
11. Existing non-destructive behavior for unmanaged files, manifest ownership,
    and checksums is not weakened.

## Verification

- Refresh the local skill registry.
- Confirm changed JSON parses.
- For every changed `.mjs` file, run `node --check <file>`.
- Test discovery success with a controlled or mocked `opencode models` output.
- Test discovery unavailable/failure behavior and confirm installation can
  continue without explicit assignment.
- Test render with no assignment and confirm every generated OpenCode agent
  omits `model:`.
- Test render with approved assignments and confirm each assigned generated
  OpenCode agent includes the expected `model:` line.
- Test invalid assignment inputs: unknown agent, unsupported profile, provider
  mismatch, invalid model shape, and `approved: false`.
- Test that `temperature` output is unchanged with and without assignments.
- Validate rendered OpenCode agent frontmatter against current official
  documentation/schema or an equivalent local validator limited to emitted
  fields.
- Test non-destructive update behavior for a managed unchanged agent, a managed
  user-modified agent, and an unmanaged existing agent.
- Confirm the manifest records only successfully applied files and selected
  model assignments corresponding to applied renders.

## Risks And Unknowns

- `opencode models` output may change, so parser failure must remain a safe
  unavailable-discovery result with manual fallback.
- Model names alone do not prove real cost, token efficiency, quality, or
  availability for the user's account.
- Future providers will need their own discovery and assignment contracts.
- Overly strict model ID validation could reject valid provider-specific model
  IDs; validation should remain basic and safety-focused rather than attempting
  to mirror every provider's model naming scheme.
