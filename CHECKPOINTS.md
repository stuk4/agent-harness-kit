# Review Checkpoints

- [ ] C1 - Work is limited to one active feature.
- [ ] C2 - Behavior matches `SPEC.md`, the feature, and linked spec.
- [ ] C3 - Inspection/planning operations are read-only by default.
- [ ] C4 - Existing unmanaged files are never overwritten implicitly.
- [ ] C5 - User-modified managed files are preserved and reported.
- [ ] C6 - Manifest/checksum behavior is deterministic and accurate.
- [ ] C7 - Base logic is provider-independent.
- [ ] C8 - Missing repository evidence is not invented.
- [ ] C9 - Required tests use fixtures or disposable repositories.
- [ ] C10 - Verification commands relevant to changed artifacts pass.
- [ ] C11 - Documentation changes record only approved durable decisions.
- [ ] C12 - No absolute local paths, secrets, or DatosChile-specific
  assumptions leak into distributable artifacts.
- [ ] C13 - Base harness template changes preserve the approved
  `datoschile-api` structure while genericizing only project-specific
  content.
- [ ] C14 - Generated-harness contracts still require `feature_list.json`
  and `CHECKPOINTS.md`, and provider general-role templates remain under
  `templates/providers/<provider>/agents/` with an explicit steward gate.
- [ ] C15 - Semantic-navigation guidance changes stay provider-native and
  optional, require current official documentation before
  configuration/activation, preserve non-LSP fallbacks, and do not
  reintroduce a harness-local navigation tool or invented configuration.
- [ ] C16 - Repository publication boundary is preserved: the installable
  skill remains under `skills/agent-harness-kit/`, active docs use only
  verified install/publication guidance, and no publish/upload/release
  command is introduced.
- [ ] C17 - The public-ready root stays minimal and safe: CI runs local
  validation only, internal report history is placeholder-only or
  ignored, and root/public artifacts contain no secrets or absolute local
  paths.
- [ ] C18 - Render/apply/update work uses a fully approved configuration:
  project name, repo type, OpenCode provider, package manager, all five
  command states, an approved `architecture_context` when required, and
  an explicit model policy; detection remains advisory.
- [ ] C19 - Stack-specific output stays evidence-bounded: backend,
  frontend, fullstack, and generic outputs are appropriate, generic stays
  neutral, and no executable null/undefined/empty command or unresolved
  command placeholder is emitted.
- [ ] C20 - The standard orchestrated flow uses an owned system-temporary
  workspace, cleans it on every result path, and preserves user-owned
  config files and explicit standalone outputs.
- [ ] C21 - Manifest version 2 ownership and migration stay conservative:
  managed-static checksum conflicts are preserved, seeded-mutable drift is
  allowed, normal update never overwrites seeded-mutable files, and
  repair recreates only absent allowlisted seeded paths.
- [ ] C22 - Required actions, final status, exit behavior, install-report
  coherence, named-agent handoff, and OpenCode reload guidance all match
  the approved contract.
- [ ] C23 - Complete validation and verification cover the fixed required
  artifact set, provider/model/agent/report relationships, registry
  behavior, lifecycle-state coherence, and the deterministic named-agent
  fixture through approved closeout when relevant.
- [ ] C24 - New install and replacement architecture behavior stays
  approval-bounded: schema-version-1 `architecture_context` is required,
  explicit unknowns remain explicit, `docs/architecture.md` separates
  observed facts from approved decisions, no application-code action is
  authorized, and legacy context-less update reuse stays non-destructive.
