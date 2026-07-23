# Feature 23: Document Post-Install Harness Usage Diagrams

## Intent And User Outcome

After installing an agent harness, users need an immediate visual explanation
of how project work moves through the named agents. The public repository should
show the complete lifecycle diagram, while the external maintenance actor using
`agent-harness-kit` should finish every successful initial installation with a
short, exact guide that tells the user which actor to use next.

The user outcomes are:

1. A visitor to the public `agent-harness-kit` repository can understand the
   post-install lifecycle without reconstructing it from prose.
2. A user who has just configured and installed a harness receives the same
   concise role-selection guide every time the initial apply succeeds.
3. Reload and handoff safety remains explicit: the external actor does not
   continue into project lifecycle work or substitute for a named agent.
4. No target-repository README or generated project content is overwritten to
   deliver this documentation.

The exact diagram content is part of this feature's observable contract. It is
included below so the implementer must copy it rather than inventing,
redesigning, translating, abbreviating, or reconstructing it.

## Scope

This feature includes:

- adding the approved large lifecycle diagram to the repository-root
  `README.md`;
- adding the approved quick-guide block to
  `skills/agent-harness-kit/SKILL.md` as a mandatory final conversational
  response template;
- documenting the quick-guide trigger and handoff behavior in
  `skills/agent-harness-kit/README.md`;
- preserving the existing `reload_required`, named-agent handoff, and external
  maintenance boundary from Feature 22;
- literal verification of both approved blocks;
- verification that success and non-success operation classes are
  distinguished correctly in the skill instructions.

## Out Of Scope

This feature does not:

- modify or generate `README.md` in a target repository;
- add either diagram to generated target `AGENTS.md`, generated named-agent
  prompts, or target operational docs;
- add the quick guide to `.agent-harness/install-report.md`;
- change `install-harness.mjs`, `update-harness.mjs`, or another CLI solely to
  print the diagrams;
- add or change CLI flags;
- change machine-readable JSON output;
- change manifest, ownership, checksum, report, or schema contracts;
- show the quick guide after dry-run, blocked, or failed installation;
- require the quick guide after update, repair, or validation-only operations;
- add Mermaid, SVG, PNG, screenshots, or another diagram format;
- localize the approved Spanish text;
- change role ownership or lifecycle sequencing;
- add provider support;
- guarantee runtime actor identity or model compliance beyond the normative
  skill instruction.

## File And Behavior Contracts

### Repository-root README

“Project README” means the repository-root file:

```text
README.md
```

It does not mean:

- `skills/agent-harness-kit/README.md`;
- a README in a target repository;
- a generated harness artifact.

The root README MUST add a Spanish section containing the exact normative
large-diagram block below. The section may be placed where it best supports the
existing public usage narrative, but it must remain clearly separate from the
publication-boundary text.

### Installable skill instructions

`skills/agent-harness-kit/SKILL.md` MUST contain a mandatory post-install
response rule and the exact normative quick-guide block below.

The rule MUST tell the external maintenance actor:

1. Evaluate the final result of the initial `install-harness --mode apply`
   invocation.
2. Show the quick guide only when:
   - `status` is `complete`; or
   - `status` is `partial` and `authorized_partial` is `true`.
3. Do not show the quick guide as success guidance when:
   - the operation is `--mode dry-run`;
   - planning or apply is blocked;
   - `status` is `failed`;
   - `status` is an unauthorized partial;
   - the operation is update, repair, or validation-only.
4. When `reload_required` is `true`, first tell the user to quit and restart
   OpenCode or begin a fresh session.
5. After any required reload instruction, reproduce the quick guide exactly.
6. Hand off and stop. Do not invoke, impersonate, or substitute for
   `spec-builder`, `leader`, or another installed named agent in the external
   maintenance session.

The external actor may include a concise installation-result sentence before
the reload instruction and guide. It MUST NOT alter the normative guide block.

### Package README

`skills/agent-harness-kit/README.md` MUST document:

- that `SKILL.md` owns the mandatory conversational template;
- the exact successful initial-apply trigger classes;
- the non-success and non-initial-operation exclusions;
- reload guidance precedence;
- the final stop/handoff boundary.

The package README does not need to duplicate the complete large lifecycle
diagram. It may reproduce the quick guide only if it remains byte-for-byte
consistent with the normative block; linking readers to the authoritative
`SKILL.md` block is acceptable.

### No target-repository mutation

Neither diagram becomes an install-plan action or a generated target file. This
feature MUST NOT:

- plan, create, adopt, checksum, update, or repair a target `README.md`;
- add a manifest entry for a target README;
- classify a target README as `managed_static` or `seeded_mutable`;
- change target-file ownership or update conflict behavior.

## Normative Diagram 1: Root README Lifecycle Diagram

The following Markdown fragment is literal. The implementation MUST place this
heading and fenced `text` block in the root `README.md` without changing the
content inside the block.

````markdown
## Cómo usar el harness después de instalarlo

```text
┌──────────────────────────────────────────────┐
│        HARNESS INSTALADO CORRECTAMENTE       │
└──────────────────────┬───────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────┐
│ 1. REINICIA OPENCODE                         │
│                                              │
│ Los agentes nuevos se cargan al iniciar una  │
│ sesión nueva. No continúes en esta sesión.   │
└──────────────────────┬───────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────┐
│ 2. ¿QUÉ QUIERES HACER?                       │
└───────────────┬──────────────────┬───────────┘
                │                  │
       Nueva funcionalidad    Feature existente
                │                  │
                ▼                  ▼
┌───────────────────────┐  ┌───────────────────────┐
│ INVOCA SPEC-BUILDER   │  │ INVOCA LEADER         │
│                       │  │                       │
│ “Quiero agregar       │  │ “Trabaja en la        │
│ autenticación”        │  │ feature 12”            │
└───────────┬───────────┘  └───────────┬───────────┘
            │                          │
            │ crea feature pending     │ selecciona feature
            └────────────┬─────────────┘
                         ▼
┌──────────────────────────────────────────────┐
│ 3. EL LEADER ORQUESTA EL TRABAJO             │
└──────────────────────┬───────────────────────┘
                       │
                       ▼
┌──────────────────────┐
│ EXPLORER             │
│ Recopila evidencia   │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ IMPLEMENTER          │
│ Implementa y prueba  │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ REPOSITORY-STEWARD   │
│ Actualiza docs si    │
│ corresponde          │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ REVIEWER             │
│ Revisa y decide      │
└──────────┬───────────┘
           │
      ┌────┴────────┐
      │             │
      ▼             ▼
┌───────────┐  ┌──────────────────┐
│ APPROVED  │  │ CHANGES_REQUESTED│
└─────┬─────┘  └────────┬─────────┘
      │                 │ vuelve al implementer
      ▼                 └───────────────┐
┌───────────────────────────────────────┴──────┐
│ 4. EL LEADER PIDE TU APROBACIÓN PARA CERRAR │
└──────────────────────┬───────────────────────┘
                       │ usuario aprueba
                       ▼
┌──────────────────────────────────────────────┐
│ FEATURE CERRADA                              │
│                                              │
│ • Estado → done                              │
│ • Historial actualizado                      │
│ • Informes archivados                        │
│ • Sesión restablecida                        │
└──────────────────────────────────────────────┘
```
````

Literal equality includes:

- the heading text;
- every box-drawing character;
- every arrow;
- capitalization;
- accents and punctuation;
- role names;
- ordering;
- line breaks and interior spacing needed to preserve the boxes.

## Normative Diagram 2: External Actor Quick Guide

The following Markdown fragment is literal. `SKILL.md` MUST include it as the
mandatory final conversational template.

````markdown
### Guía rápida

```text
┌──────────────────────────────────────────────┐
│ QUIERO DEFINIR UNA FEATURE NUEVA             │
│ → Usa spec-builder                           │
├──────────────────────────────────────────────┤
│ QUIERO TRABAJAR EN UNA FEATURE EXISTENTE     │
│ → Usa leader                                 │
├──────────────────────────────────────────────┤
│ QUIERO INSTALAR, REPARAR O ACTUALIZAR        │
│ EL HARNESS                                   │
│ → Usa un agente externo + agent-harness-kit  │
├──────────────────────────────────────────────┤
│ NO USES UN AGENTE GENÉRICO PARA MODIFICAR    │
│ feature_list.json, progress/* O LOS REPORTES │
└──────────────────────────────────────────────┘
```
````

Literal equality has the same meaning as for Diagram 1. The external actor
MUST NOT paraphrase, localize, reorder, shorten, or replace this guide with a
new diagram.

## Operational Sequencing

### Successful complete initial apply

The external actor's final response sequence is:

```text
installation result summary
-> restart/fresh-session instruction when reload_required is true
-> exact quick-guide block
-> explicit stop/handoff statement
-> no named-agent invocation in the same maintenance session
```

### Authorized partial initial apply

When `status: partial` and `authorized_partial: true`, the actor MUST first
state that optional work remains incomplete. It then follows the same reload,
guide, and stop/handoff sequence because the Feature 22 contract permits this
result to exit successfully only when required work and validation remain
valid.

### Non-success and excluded operations

For dry-run, blocked, failed, or unauthorized-partial results, the external
actor MUST show diagnostics and safe next steps rather than the quick guide. It
must not imply that the harness is ready for project work.

For update, repair, and validation-only operations, existing Feature 22 reload
and handoff rules continue to apply, but this feature does not require the
quick-guide block to be repeated.

## CLI, JSON, Report, Manifest, And Schema Contracts

This is a documentation and skill-instruction feature. It introduces no new
public CLI or target file contract.

Specifically:

- command names and flags remain unchanged;
- exit codes remain unchanged;
- `complete`, `partial`, and `failed` semantics remain unchanged;
- JSON result shape remains unchanged;
- `.agent-harness/install-report.md` content requirements remain unchanged;
- manifest version and entries remain unchanged;
- `managed_static` and `seeded_mutable` classifications remain unchanged;
- checksums and migration behavior remain unchanged;
- schemas remain unchanged.

The skill uses existing result fields, including `status`,
`authorized_partial`, and `reload_required`, to choose the required response.

## Failure And Non-Destructive Behavior

- A diagram mismatch is a documentation/acceptance failure; the implementer
  must copy the normative block rather than repair it creatively.
- Failure to preserve the exact quick guide in `SKILL.md` blocks acceptance.
- Failure to distinguish successful initial apply from dry-run/failure blocks
  acceptance because it could falsely tell the user to begin project work.
- Existing target repositories are not mutated by this feature.
- Existing unmanaged target README files remain untouched.
- Existing target manifest ownership and checksum behavior is not weakened.
- The external actor still stops after handoff and must not continue because it
  has displayed the guide.

## Compatibility

- The diagrams use UTF-8 box-drawing, arrows, accents, and curly quotation
  marks. Root and package Markdown files must preserve those exact characters.
- Markdown renderers that do not support proportional diagram alignment still
  retain a readable fenced-text representation.
- The feature is OpenCode-oriented because the approved large diagram requires
  restarting OpenCode, matching current provider support.
- Future providers or localized diagrams require separate approved features.
- Existing install/update automation remains compatible because no CLI or JSON
  contract changes.

## Implementation Constraints And Required Skills

Required implementation skills: none.

Implementation constraints:

1. Copy the normative blocks directly from this spec.
2. Do not retype or redraw them from memory.
3. Preserve UTF-8 content and fenced `text` formatting.
4. Keep the root README's public repository/package boundary accurate.
5. Keep package instructions self-contained under
   `skills/agent-harness-kit/`.
6. Preserve current OpenCode-only provider wording.
7. Preserve Feature 22's maintenance, reload, handoff, status, and exit-code
   contracts.
8. Do not change target templates or installer actions to write a README.
9. Do not add a remote publish, deploy, upload, release, or marketplace action.
10. Tests must compare normative content literally rather than checking only a
    few keywords.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- where the new lifecycle section appears within the root README, provided it
  remains in the root README and does not disrupt installation/publication
  guidance;
- where the mandatory final-response rule appears within `SKILL.md`, provided
  it is unambiguously normative and adjacent enough to the external maintenance
  boundary to be followed;
- where the explanatory paragraph appears in the package README;
- whether literal verification extends an existing test or uses a new focused
  test file;
- helper names and internal test decomposition.

These choices are delegated because they cannot change the literal diagram
content, trigger conditions, failure behavior, handoff, target mutation, or
public contracts.

The implementer may not decide:

- to replace either diagram with a semantic equivalent;
- to change any character, label, arrow, line, or ordering in a normative
  block;
- to show the quick guide after excluded operations;
- to omit it after an eligible initial apply;
- to put the large diagram only in the package README instead of root README;
- to modify a target README;
- to change CLI/JSON/report/manifest/schema behavior;
- to allow the external actor to continue into feature work after showing it.

## Repository Knowledge Impact

No durable architecture, convention, verification-policy, or checkpoint change
is expected. The feature documents and operationalizes decisions already
approved and implemented by Feature 22.

Expected stewardship outcome:

```text
NO_DOCUMENTATION_CHANGES
```

The repository-steward should be invoked only if implementation evidence shows
that an existing durable document became factually inaccurate. It must not edit
durable docs merely to duplicate the diagrams.

## Acceptance Criteria

1. Root `README.md` contains Normative Diagram 1 exactly, including its heading
   and fenced `text` block.
2. `skills/agent-harness-kit/SKILL.md` contains Normative Diagram 2 exactly,
   including its heading and fenced `text` block.
3. `SKILL.md` makes the quick guide mandatory after an initial apply with
   `status: complete`.
4. `SKILL.md` makes the quick guide mandatory after an initial apply with
   `status: partial` only when `authorized_partial: true`.
5. `SKILL.md` does not present the guide as success output for dry-run, blocked,
   failed, unauthorized-partial, update, repair, or validation-only operations.
6. `reload_required: true` causes restart/fresh-session guidance to precede the
   guide.
7. The external actor is told to stop and hand off after the guide without
   invoking or impersonating named agents.
8. `skills/agent-harness-kit/README.md` documents the same trigger, exclusion,
   reload, and handoff behavior without contradiction.
9. No target README or generated target template is added or modified for the
   diagrams.
10. No CLI, JSON, install-report, manifest, ownership, checksum, or schema
    contract changes.
11. Existing OpenCode-only support and publication boundaries remain accurate.
12. Literal verification fails for any changed normative character, line,
    ordering, or spacing that breaks the approved boxes.

## Verification

- Refresh the local skill registry.
- Confirm changed Markdown has balanced fences and no broken local links.
- Parse and validate `SKILL.md` frontmatter.
- Extract the root README lifecycle fragment and compare it exactly with
  Normative Diagram 1.
- Extract the `SKILL.md` quick-guide fragment and compare it exactly with
  Normative Diagram 2.
- Include a negative literal-comparison test proving a changed character or
  line is rejected.
- Verify `SKILL.md` text covers:
  - complete initial apply;
  - authorized partial initial apply;
  - reload precedence;
  - mandatory guide;
  - final stop/handoff;
  - dry-run exclusion;
  - blocked/failed/unauthorized-partial exclusion;
  - update/repair/validation-only exclusion.
- Confirm package README guidance matches the skill contract.
- Search target templates and install-plan outputs to confirm no target README
  action was introduced.
- Confirm no changed CLI/JSON/report/manifest/schema artifact is needed for the
  implementation.
- Run focused package documentation/validation tests.
- Run:

  ```bash
  node skills/agent-harness-kit/scripts/validate-skill-package.mjs --root skills/agent-harness-kit
  ```

- Run the equivalent package-root validator from
  `skills/agent-harness-kit/`.
- Confirm no absolute developer-machine paths, secrets, or publication commands
  were added.
- Confirm `git diff --check` passes.

## Risks And Limitations

- UTF-8 box characters are visually sensitive to accidental edits, so literal
  tests are required.
- Some proportional-font renderers may visually misalign the diagram despite
  correct source; fenced text is the portable contract.
- Skill instructions can normatively require the external actor's final
  response but cannot authenticate the actor or mathematically guarantee model
  compliance.
- The quick guide intentionally applies only to successful initial apply. Users
  may request broader maintenance-operation display behavior in a later
  feature.
