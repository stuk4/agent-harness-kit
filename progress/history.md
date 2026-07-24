# Session History

Append new public-safe closeout summaries below this line.

## 2026-07-24 - Feature 27 closed

- Feature: `27 / optional_guided_model_recommendation`
- Outcome: added optional, request-only conversational OpenCode model-selection
  guidance that collects quality, latency, and cost priorities, keeps research
  transient, requires approval of the existing exact per-agent map, and safely
  falls back to manual assignment or provider default.
- Validation: focused guidance tests, 118 package tests, both package
  validators, registry refresh, JSON parsing, and whitespace checks passed.
- Review: `APPROVED`
- Steward: `NO_DOCUMENTATION_CHANGES`

## 2026-07-23 - Feature 26 closed

- Feature: `26 / clarify_opencode_model_policy_choices`
- Outcome: clarified the existing schema-version-1 OpenCode provider-default
  and per-agent model-policy choices, current agent inventory/map approval,
  and safe read-only discovery fallback without changing runtime or durable
  contracts.
- Validation: focused guidance tests, 115 package tests, both package
  validators, registry refresh, JSON parsing, and whitespace checks passed.
- Review: `APPROVED`
- Steward: skipped (no durable documentation impact)

## 2026-07-23 - Feature 25 closed

- Feature: `25 / optional_assisted_architecture_guidance`
- Outcome: added optional conversational architecture guidance that compares
  two or three alternatives, requires final explicit approval, and normalizes
  only to Feature 24's existing `architecture_context`.
- Validation: focused guidance tests, both package validators, registry
  refresh, and whitespace checks passed.
- Review: `APPROVED`
- Steward: skipped (no durable documentation impact)

## 2026-07-23 - Feature 24 closed

- Feature: `24 / basic_architecture_questionnaire`
- Outcome: added an explicit, bounded approved `architecture_context` to
  schema-version-1 installation configuration, safe neutral architecture-doc
  seeding, truthful manifest/report persistence, and legacy update reuse.
- Validation: 109 package tests, both package validators, registry refresh,
  syntax checks, JSON parsing, and whitespace checks passed.
- Review: `APPROVED`
- Steward: `UPDATED`

## 2026-07-23 - Feature 23 closed

- Feature: `23 / document_post_install_usage_diagrams`
- Outcome: added the approved literal post-install lifecycle diagram to the
  root README, the mandatory eligible-initial-apply quick guide to the skill,
  matching package guidance, and literal-comparison coverage.
- Validation: focused diagram tests, both package validators, registry refresh,
  syntax checks, JSON status checks, and whitespace checks passed.
- Review: `APPROVED`
- Steward: skipped (no durable documentation impact)

## 2026-07-22 - Feature 22 closed

- Feature: `22 / harden_harness_installation_lifecycle`
- Outcome: hardened the OpenCode-only harness installation and lifecycle with
  explicit configuration/model approval, named-agent handoff, stack-neutral
  rendering, temporary-workspace cleanup, manifest-v2 ownership/migration,
  persistent reports, registry infrastructure, strict operation outcomes, and
  complete lifecycle validation.
- Validation: 98 package tests passed; package validators, registry refresh,
  JSON parsing, syntax checks, and whitespace checks passed.
- Review: `APPROVED`
- Steward: `UPDATED`

## 2026-07-21 - Feature 21 closed

- Feature: `21 / update_public_install_coordinate`
- Outcome: updated public installation guidance to use
  `https://github.com/stuk4/agent-harness-kit`; branch
  `docs/update-public-install-coordinate` was pushed and PR #1 opened to
  `dev` without merging.
- Validation: package validators, exact install-command checks, and safety
  scans passed.
- Review: `APPROVED`
- Steward: skipped (no durable documentation impact)

## 2026-07-21 - Feature 20 closed

- Feature: `20 / clean_public_git_history`
- Outcome: rewrote the repository to one clean `Initial public release`
  commit; local and origin `main`/`dev` point to it; no tags or additional
  origin branches remain.
- Validation: independent Git ref, branch, tag, and reachable-log checks passed.
- Review: `APPROVED`
- Steward: skipped (no durable documentation impact)

## 2026-07-08 - Feature 19 closed

- Feature: `19 / guided_provider_model_assignment`
- Outcome: added read-only OpenCode model discovery, approved per-agent
  model assignment for generated base agents, optional `model:` frontmatter
  rendering, manifest persistence for selected assignments, and update-time
  reuse with existing checksum conflict protection.
- Validation: package validation passed from repo root and package root;
  focused feature tests passed (`51` passed, `0` failed).
- Review: `APPROVED`
- Steward: `UPDATED`

## 2026-07-07 - Feature 18 closed

- Feature: `18 / prepare_github_skill_repository`
- Outcome: moved the installable package to `skills/agent-harness-kit/`,
  prepared the repository root for safe manual GitHub publication, and
  removed leftover empty root directories after review.
- Validation: package validation passed from repo root and package root;
  package tests passed (`59` passed, `0` failed).
- Review: `APPROVED`
- Steward: `UPDATED`

Earlier internal closeout history is intentionally omitted from the
publishable source tree.
