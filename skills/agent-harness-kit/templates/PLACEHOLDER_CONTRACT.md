# Placeholder Contract

Templates in this package use one documented placeholder syntax:

```text
{{variable_name}}
```

Placeholder names are lowercase snake_case. Required placeholders must be
fully resolved before a rendered file is installed.

## Required Placeholders

The minimum required placeholders for representative rendering are:

- `{{project_name}}`
- `{{repo_type}}`
- `{{ai_provider}}`
- `{{package_manager}}`
- `{{command_catalog}}`
- `{{configured_command_list}}`
- `{{architecture_variant_guidance}}`
- `{{conventions_variant_guidance}}`
- `{{verification_variant_guidance}}`

## Optional Placeholders

Templates may include additional non-required placeholders when
documented and resolved in representative renders.

- `{{leader_model_line}}`
- `{{spec_builder_model_line}}`
- `{{implementer_model_line}}`
- `{{reviewer_model_line}}`
- `{{explorer_model_line}}`
- `{{repository_steward_model_line}}`

## Rendering Rules

- Required unresolved placeholders are render failures.
- Missing repository evidence must be represented as explicit unknowns or questions, not invented facts.
- New-harness renders must always include `feature_list.json` and `CHECKPOINTS.md`; retained compatibility inputs must not disable that flow.
- Provider-specific content must be absent from base templates so future provider selection cannot accidentally install the wrong provider files.
- Command placeholders are derived only from the approved command-state objects. Not-configured commands render as prose, never shell code.
