# Feature 24: Add A Basic Architecture Questionnaire

## Intent And User Outcome

During a new harness installation, the external maintenance actor asks the user
for a small amount of architecture context, displays one normalized summary,
and obtains explicit approval. The approved context seeds a useful
`docs/architecture.md` without pretending that intended structure already
exists and without changing target application code.

This is deliberately a basic architecture questionnaire. It does not create a
general architecture-detection, recommendation, migration, or decision-mode
system.

## Scope

This feature includes:

- a short conversational questionnaire covering observed structure, desired
  decisions, important components or flows, constraints, and unknowns;
- one bounded `architecture_context` in installation configuration version 1;
- explicit approval of the normalized context for new installations and
  replacement configurations;
- blocked planning when that required new context is missing or invalid;
- deterministic rendering of approved context into a safely seedable new
  `docs/architecture.md`;
- neutral stubs when the user explicitly leaves information unknown;
- persistence through the existing manifest configuration and a concise
  install-report summary;
- conservative compatibility for installed version-1 configurations that
  predate `architecture_context`;
- focused validation and verification of the new bounded behavior.

## Out Of Scope

This feature does not:

- add `schema_version: 2`;
- add automated `architecture_evidence` to repository inspection;
- add architecture modes such as `preserve_observed`, `evolve_observed`,
  `define_new`, `defer_with_stubs`, or `assisted_choice`;
- compare, rank, research, or recommend architecture alternatives;
- detect stale architecture evidence or bind decisions to inspected paths;
- introduce a special architecture migration framework;
- change provider or model-selection behavior;
- change Features 25, 26, or 27;
- add a CLI command or flag;
- create, move, delete, refactor, or otherwise modify target application code;
- overwrite unmanaged, user-modified managed, or existing seeded-mutable files;
- weaken existing dry-run, preflight, ownership, checksum, conflict, status,
  exit-code, temporary-cleanup, validation, reload, or handoff guarantees.

## Actors And Decision Ownership

### External maintenance actor

The external actor owns the conversation. Before preparing an approved
configuration for a new installation, it must ask for or explicitly record
`unknown` for these topics:

1. relevant current or observed repository structure;
2. architecture decisions the user wants the harness to document;
3. important components, boundaries, integrations, or principal flows;
4. material technical or operational constraints;
5. unresolved architecture questions.

The actor may combine topics into fewer concise questions. It must distinguish
observed facts from desired decisions, must not fill unknowns with stereotypes,
and must show the complete normalized context before requesting approval.

### Deterministic scripts

Scripts validate, normalize, plan, render, persist, report, and validate only
the approved context. They do not ask questions, design architecture, infer
approval, inspect for architecture evidence, or decide that one architecture is
better than another.

## Installation Configuration Contract

Installation configuration remains `schema_version: 1`. The schema gains an
optional compatibility property whose normalized shape is:

```json
{
  "architecture_context": {
    "approved": true,
    "summary": "Concise approved architecture summary",
    "observed_structure": [
      "Observed fact about the current repository"
    ],
    "approved_decisions": [
      "Architecture decision approved by the user"
    ],
    "constraints": [
      "Material approved constraint"
    ],
    "unknowns": [
      "Explicit unresolved question"
    ]
  }
}
```

Rules:

- `approved` must be literal `true` for a new installation or replacement
  configuration;
- `summary` must be a non-empty string after trimming;
- all four lists are required arrays and every member must be a non-empty
  string after trimming;
- lists may be empty, but at least one value must exist across
  `observed_structure`, `approved_decisions`, `constraints`, and `unknowns`;
- explicit unknowns are valid and satisfy the questionnaire without inventing
  an answer;
- unknown object keys are rejected;
- list ordering preserves the approved user-visible order;
- the context contains only the selected approved outcome, not raw dialogue,
  rejected drafts, research pages, credentials, secrets, or internal reasoning.

The property is optional at schema level only so installed legacy version-1
configuration remains readable. Operational readiness rules below determine
when it is required.

## CLI And Planning Contract

No command or argument is added. Existing inspection, plan, install, update,
and validation commands retain their current syntax.

For a new installation, the plan is blocked when `architecture_context` is
missing, malformed, false-approved, empty, or contains unsupported fields. A
blocked plan:

- identifies the invalid or unresolved architecture-context field;
- contains no executable actions;
- cannot authorize render, dry-run, or apply;
- remains blocked when partial operation is requested.

A valid context with only explicit unknowns is ready for this gate. Overall
readiness still depends on every other existing approved configuration and
preflight requirement.

A ready plan carries the normalized context needed for deterministic rendering
and reports that it is approved. A change to any context field after plan
creation makes the existing plan stale under the current configuration-integrity
contract.

## Rendering And File Contract

When `docs/architecture.md` can be safely created, its rendered content must
show:

- the approved summary;
- observed structure;
- approved decisions;
- constraints;
- unknowns or follow-up questions.

Observed statements and approved intended decisions must remain visibly
separate. Empty sections use neutral prose such as `None recorded` or a pending
stub; exact Markdown wording and layout are not contractual. Unknowns must not
be replaced by backend, frontend, framework, persistence, deployment,
scheduling, integration, or directory assumptions.

Rendering uses only normalized approved fields. It fails on an unresolved
placeholder or invalid context before a target write.

Architecture context authorizes only harness-document rendering already
allowed by the plan. It never authorizes an application source path, module
creation, movement, deletion, or refactor.

## Ownership And Non-Destructive Behavior

This feature introduces no target path or ownership class.

- A newly seeded `docs/architecture.md` retains its existing
  `seeded_mutable` classification.
- Normal update never overwrites an existing seeded-mutable architecture doc,
  even when its current bytes equal the original seed.
- An unmanaged existing architecture doc is preserved and never adopted
  implicitly.
- Explicit repair retains the existing seeded-mutable repair contract.
- User-modified managed-static files remain checksum conflicts and retain
  their current bytes.
- Existing preflight, exact-byte checksum, manifest-entry, partial-result, and
  abort-before-mutation rules remain unchanged.

The operation must not claim that a newly approved context was rendered into an
existing preserved document when no write occurred.

## Manifest And Install Report Contract

Manifest ownership remains version 2. The existing manifest `configuration`
stores the normalized version-1 `architecture_context` together with the other
approved configuration fields.

The manifest must not add a top-level architecture object or persist raw
conversation, rejected summaries, inferred repository architecture, or other
transient material.

The managed install report includes a concise architecture section identifying:

- that configuration schema version remains 1;
- the approved summary;
- whether observations, decisions, constraints, or unknowns were recorded;
- the action for `docs/architecture.md`: created, preserved, skipped, or
  conflicted;
- that architecture context did not authorize application-code changes;
- existing conflicts, validation outcome, final status, reload guidance, and
  handoff where already required.

The report remains coherent with the plan, manifest, rendered file action,
machine result, and installed validation. It does not need to reproduce the
full questionnaire transcript.

## Update And Compatibility Contract

An installed schema-version-1 configuration without `architecture_context` is
a readable legacy input.

For update without replacement configuration:

- the existing configuration may be reused without inventing architecture;
- current files, ownership, checksums, provider policy, and model assignments
  retain their existing behavior;
- absence of architecture context is reported as legacy information, not
  silently converted into approval;
- no architecture document or application file is rewritten to create missing
  context.

Any replacement configuration and every new installation must include a
complete valid approved `architecture_context`. Architecture-only patch files
are not introduced by this feature.

When an installed configuration already contains valid context, update without
replacement reuses that exact approved context. Reuse does not claim that
mutable documentation or application code still matches the summary.

## Failure And Operational Behavior

Planning or operation blocks or fails before unsafe mutation when:

- required architecture context is absent;
- approval is absent or not literal `true`;
- summary is empty;
- a required list is absent or contains an empty or non-string member;
- all four lists are empty;
- an unknown field or unsupported architecture-mode field appears;
- a blocked or stale plan is supplied to render or apply;
- an architecture-derived action targets application code;
- an existing ownership or checksum conflict prevents a required action;
- plan, render, manifest, report, result, or validation describes incompatible
  contexts or file outcomes.

Errors identify the exact field, forbidden action, conflict path, or incoherent
artifact. The operation does not silently approve, invent a missing answer,
select a mode, downgrade required work, or overwrite an unsafe path.

All existing operational meanings for dry-run, complete, partial, failed, exit
codes, temporary cleanup, post-validation, reload guidance, and named-agent
handoff remain unchanged.

## Installed-Harness Validation

Validation remains read-only. For an installed configuration containing
`architecture_context`, it verifies:

- the exact bounded shape and literal approval;
- non-empty summary and valid list contents;
- at least one observation, decision, constraint, or unknown;
- manifest configuration and install-report coherence;
- `docs/architecture.md` ownership under existing rules;
- approved-versus-observed distinctions when the document was seeded from this
  context;
- neutral unknown handling and absence of unsupported affirmative claims;
- absence of architecture-authorized application paths in managed artifacts;
- all inherited required-file, ownership, checksum, provider, lifecycle,
  status, reload, and handoff checks.

Legacy installed configurations without the field remain readable and are not
failed solely for that absence.

Validation checks shape, approval, rendering, persistence, and safety. It does
not claim that the architecture is optimal or currently implemented.

## Implementation Constraints And Required Skills

Required implementation skills: none.

Implementation must:

1. remain self-contained under `skills/agent-harness-kit/`;
2. use existing ESM, Node-first, deterministic-output conventions;
3. preserve inspection, planning, rendering, dry-run, and apply boundaries;
4. keep `schema_version: 1` and manifest ownership version 2;
5. avoid network access, model calls, and target application execution;
6. avoid adding architecture evidence detection or decision modes;
7. preserve unmanaged, user-modified managed, and seeded-mutable files;
8. use only approved normalized fields for rendering and persistence;
9. keep generic and unknown output neutral;
10. use disposable target copies for writing tests;
11. preserve statuses, exit codes, cleanup, reload guidance, and handoff.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- local helper, function, and module names;
- internal decomposition of normalization, render context, reporting, and
  validation;
- exact Markdown layout and neutral empty-section wording;
- equivalent deterministic formatting and sorting mechanics that preserve
  approved list order;
- fixture names, test-helper names, and disposable-copy mechanics;
- additional diagnostics that do not alter readiness, persistence, ownership,
  user choices, safety, or acceptance outcomes.

These decisions are delegated because their alternatives cannot change the
five questionnaire topics, configuration shape, approval gate, rendered
information, legacy behavior, file preservation, application-code prohibition,
or existing lifecycle guarantees.

The implementer may not add architecture modes, infer approval, invent facts,
require every unknown to be resolved, overwrite existing architecture docs,
write application code, introduce configuration version 2, or implement any
Feature 25-27 behavior.

## Repository Knowledge Impact

This feature changes durable repository knowledge and requires the repository-
steward gate after implementation and before review.

Expected areas are:

- `docs/architecture.md`: the bounded approved architecture context as an
  installation input without automated architecture design;
- `docs/conventions.md`: version-1 context shape, neutral rendering, and the
  new-install approval gate;
- `docs/verification.md`: valid and invalid context, legacy readability,
  neutral stubs, and non-destructive document behavior;
- `CHECKPOINTS.md`: an objective questionnaire-approval checkpoint only if
  warranted by implemented behavior.

The steward records only decisions approved here and behavior actually
implemented.

## Acceptance Criteria

1. The external actor asks about observed structure, desired decisions,
   important components or flows, constraints, and unknowns, then displays one
   normalized summary for explicit approval.
2. Installation configuration remains version 1 and accepts the exact bounded
   `architecture_context` shape defined here.
3. New installation and replacement configuration block without literal
   approval, a non-empty summary, all four valid lists, and at least one list
   value.
4. Explicit unknowns are valid, do not require invented answers, and render as
   neutral pending information.
5. A safely seedable new `docs/architecture.md` shows the approved summary,
   observed structure, decisions, constraints, and unknowns without presenting
   intent as implemented code.
6. Existing unmanaged or seeded-mutable architecture docs are preserved under
   existing ownership and conflict behavior.
7. Architecture context never plans, renders, owns, repairs, creates, moves,
   deletes, or refactors target application code.
8. Manifest configuration and install report retain only approved bounded
   context and the truthful architecture-document action.
9. Legacy version-1 installations without architecture context remain readable
   for update without replacement and never gain inferred approval.
10. Feature 24 introduces no automated architecture evidence, modes,
    configuration version 2, assisted alternatives, or model behavior.
11. Existing dry-run, preflight, ownership, checksums, conflicts, seeded-
    mutable behavior, statuses, exit codes, cleanup, validation, reload, and
    handoff guarantees remain intact.

## Verification

Implementation and review must:

- refresh the local skill registry;
- parse every changed JSON and schema;
- run `node --check` for every changed `.mjs` file;
- validate an approved context with each list populated;
- validate an approved context containing only explicit unknowns;
- reject missing or false approval, empty summary, absent lists, invalid list
  members, all-empty lists, unknown keys, and architecture-mode fields;
- prove a blocked plan contains no executable actions and cannot render,
  dry-run, or apply;
- render a representative new architecture document and verify approved facts,
  decisions, constraints, and unknowns remain distinct;
- verify neutral output contains no unsupported stack or layout claims;
- test absent architecture doc creation, unmanaged preservation, seeded-mutable
  preservation, existing managed conflict behavior, and idempotence;
- verify manifest and report contain approved bounded context but no raw
  dialogue, rejected draft, architecture evidence dump, secret, or internal
  reasoning;
- test update reuse with and without legacy architecture context;
- prove no target application path appears in architecture-derived actions;
- run the existing orchestrated dry-run before apply in disposable targets;
- run installed-harness and package validation required by durable policy;
- confirm source fixtures remain unchanged;
- confirm `git diff --check` and every acceptance criterion.

## Risks And Unknowns

- User answers may be incomplete. Explicit unknowns preserve that uncertainty
  instead of turning it into invented architecture.
- The approved context documents direction but cannot prove correctness or
  implementation state.
- Existing mutable architecture documentation may differ conceptually from a
  later approved context. Preservation takes priority; reconciliation remains
  separate named-agent work.
- Features 25-27 currently have specifications written against the former
  expanded Feature 24 contract. They require separate user-approved revisions
  before implementation and are not changed by this feature.
