# Feature 2: Create provider-independent harness templates

## Intent And User Outcome

Create the provider-independent base templates that the distributable
skill will later render into target repositories. A user who installs a
harness should receive the same core operational structure regardless of
AI provider, including the required executable backlog and review
checkpoints.

The structural source of truth for these templates is the proven harness
pattern from `datoschile-api`. This feature must preserve that harness
structure faithfully, then genericize project-specific details so the
templates become reusable across repositories.

The templates must be generic enough for backend, frontend, fullstack,
and generic repositories. They must preserve uncertainty instead of
inventing repository architecture, commands, business rules, or provider
behavior.

"Generic" does not mean inventing a new harness layout. It means taking
the exact structural pattern from `datoschile-api` and removing or
parameterizing project-specific content while preserving the tested
workflow shape.

## Scope

This feature creates static base templates under `templates/base/` for:

```text
templates/base/AGENTS.md.tmpl
templates/base/docs/architecture.md.tmpl
templates/base/docs/conventions.md.tmpl
templates/base/docs/verification.md.tmpl
templates/base/progress/current.md.tmpl
templates/base/progress/history.md.tmpl
templates/base/feature_list.json.tmpl
templates/base/CHECKPOINTS.md.tmpl
```

The common harness templates are:

- `AGENTS.md.tmpl`
- `feature_list.json.tmpl`
- `CHECKPOINTS.md.tmpl`
- `docs/architecture.md.tmpl`
- `docs/conventions.md.tmpl`
- `docs/verification.md.tmpl`
- `progress/current.md.tmpl`
- `progress/history.md.tmpl`

## Out Of Scope

This feature does not:

- Implement `render-templates.mjs`, `plan-install.mjs`,
  `apply-harness.mjs`, `update-harness.mjs`, manifest writing, or harness
  validation.
- Create provider-specific templates, including OpenCode agent files or
  any path under `.opencode/`.
- Create stack-specific specialized agent templates.
- Create `.agent-harness/manifest.json` or
  `.agent-harness/install-report.md` templates. Those files are generated
  operational artifacts for later planning/apply/manifest features.
- Choose the final distributable skill package name.
- Modify target repositories.

## CLI, File, And Manifest Contracts

### CLI Contract

No new CLI is introduced by this feature.

Future render and install commands must treat these files as static
templates that are rendered from resolved configuration. The future
rendering flow must fail clearly if any required placeholder remains
unresolved.

### File Contract

All files created by this feature are package artifacts, not installed
target-repository files. They live under `templates/base/` and use paths
relative to the target repository they will eventually render into.

Base templates must not contain provider-specific output paths such as
`.opencode/agents/`. Provider-specific files belong under provider
template directories in later features.

Base templates must not contain:

- absolute developer-machine paths,
- secrets or secret-like values,
- DatosChile-only assumptions,
- fixture-only assumptions,
- invented target-repository architecture.

### Manifest Contract

This feature does not create or update target manifests.

Later manifest features must be able to refer to these templates by their
package-relative source paths, for example `base/AGENTS.md.tmpl`, when
recording installed managed files.

## Placeholder Contract

Templates use one documented placeholder syntax:

```text
{{variable_name}}
```

Placeholder names are lowercase snake_case. Required placeholders must be
fully resolved before a rendered file is installed.

The minimum required placeholders for representative rendering are:

```text
{{project_name}}
{{repo_type}}
{{ai_provider}}
{{package_manager}}
{{lint_command}}
{{build_command}}
{{test_command}}
```

When template instructions mention `code-nav` language support, they must
not hardcode a single programming language such as TypeScript. They must
use a placeholder describing the harness-configured supported languages:

```text
{{code_nav_supported_languages}}
```

This placeholder describes the languages the generated harness should
assume are supported by `code-nav` for that installation. It does not
authorize inventing real support in `code-nav`; it only parameterizes the
instructions emitted by the harness.

Responsibility is split as follows:

1. The agent or chat AI using the skill detects values from repository
   evidence or asks the user for missing values.
2. The future rendering script validates strictly that no required
   placeholder remains unresolved.

Templates may include explicit human-readable unknown sections for facts
that cannot be safely inferred, but those sections must be rendered text,
not unresolved required placeholders.

## Failure And Non-Destructive Behavior

This feature only adds templates to the distributable package. It must
not mutate any target repository.

Future behavior constrained by these templates:

- Required unresolved placeholders are render failures.
- Missing repository evidence must be represented as explicit unknowns or
  questions, not invented facts.
- New-harness renders must always include `feature_list.json` and
  `CHECKPOINTS.md`; any retained compatibility field must keep behavior
  equivalent to `true`.
- Provider-specific content must be absent from base templates so future
  provider selection cannot accidentally install the wrong provider files.

## Implementation Constraints And Required Skills

Implementation constraints:

- Use the `datoschile-api` harness structure as the canonical template
  baseline. Generalize only the project-specific content; do not redesign
  the harness structure.
- Keep all base templates provider-independent.
- Keep the generated new-harness flow aligned with required
  `feature_list.json` and `CHECKPOINTS.md` files.
- When template instructions mention `code-nav`, refer to
  `{{code_nav_supported_languages}}` instead of hardcoding a single
  language.
- Prefer ASCII in generated template content unless a specific template
  requires otherwise.
- Preserve the repository safety model: no overwriting unmanaged or
  user-modified target files is authorized by these templates.

Required skills: none.

## Outcome-Equivalent Decisions Delegated To Implementer

The implementer may decide:

- Exact section wording inside each template, because equivalent wording
  does not change the file inventory, placeholder contract, safety model,
  or provider boundary.
- Exact ordering of subsections inside Markdown templates, as long as the
  required operational information is present and uncertainty remains
  explicit.
- Whether to use temporary local render fixtures or small helper snippets
  during verification, because those mechanics do not change installed
  template contracts.
- Additional non-required placeholders only when representative renders
  document and resolve them; otherwise new required placeholders are an
  observable contract change and must be explicit in implementation
  evidence.

The implementer must not decide observable alternatives such as a
different placeholder syntax, different template inventory, or adding
provider-specific files.

## Repository Knowledge Impact

This feature records the base template inventory and the placeholder
syntax decision for later rendering, planning, and installation features.

No durable architecture, convention, verification, checkpoint, or product
contract document needs to change unless implementation discovers an
existing durable document directly contradicts this spec. In that case,
the discrepancy must be reported instead of silently changing scope.

## Acceptance Criteria

Implementation is accepted when:

1. Base templates cover AGENTS, required `feature_list.json`, required
   `CHECKPOINTS.md`, durable docs, and progress files listed in this spec.
2. All templates use `{{variable_name}}` placeholder syntax consistently.
3. The placeholder contract is discoverable from the template content or
   adjacent package documentation created by the implementation.
4. Base templates contain no provider-specific paths or provider-specific
   agent definitions.
5. Base templates contain no DatosChile-specific assumptions, absolute
   developer-machine paths, secrets, or fixture-only assumptions.
6. Base templates remain structurally faithful to the proven
   `datoschile-api` harness pattern, while parameterizing or removing
   project-specific content.
7. Template instructions do not hardcode `TypeScript` or another single
   language for `code-nav` when the intent is configurable language
   support; they use `{{code_nav_supported_languages}}` where relevant.
8. Representative backend, frontend, and generic renders contain no
   unresolved required placeholders.
9. `feature_list.json.tmpl` renders to valid JSON for representative
   values.
10. No template wording makes `feature_list.json` or `CHECKPOINTS.md`
    optional for a newly generated harness.

## Verification

Required verification for this feature:

1. Refresh the skill registry:

   ```bash
   node .agents/scripts/refresh-skill-registry.mjs
   ```

2. Confirm changed JSON parses. For this feature, the relevant JSON is
   `feature_list.json` and representative rendered output from
   `templates/base/feature_list.json.tmpl`.
3. Confirm changed Markdown has no broken local paths introduced by this
   feature.
4. Confirm no absolute developer-machine paths, obvious secrets,
   DatosChile-only assumptions, or fixture-only assumptions were added to
   distributable artifacts.
5. Compare the created base templates against the proven `datoschile-api`
   harness structure and confirm they are faithful abstractions rather
   than a newly invented layout.
6. Render representative backend, frontend, and generic configurations by
   any deterministic local method available to the implementer until the
   formal renderer exists.
7. Confirm representative renders contain no unresolved required
   placeholders matching `{{variable_name}}`.
8. Confirm base templates contain no provider-specific output paths such
   as `.opencode/`.
9. Confirm `feature_list.json.tmpl` representative render is valid JSON.

Do not run product validation commands that do not exist yet.

## Risks And Unknowns

- Later rendering and planning features must preserve the
  `{{variable_name}}` syntax or explicitly create a compatibility
  decision.
- Additional placeholders may be useful later, but required placeholders
  are part of the observable render contract and should be added
  deliberately.
- The final package name remains undecided and must not be embedded as a
  fixed value in these templates.
