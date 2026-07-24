# agent-harness-kit

`agent-harness-kit` is the installable skill package for inspecting,
planning, rendering, applying, updating, and validating conservative agent
harnesses in target repositories.

Currently supports OpenCode. The architecture preserves a boundary for future
provider adapters, but other providers are not implemented.

## Package contents

- `SKILL.md` — agent entrypoint metadata and activation guidance
- `scripts/` — local Node CLIs and focused tests
- `templates/` — base and provider-scoped harness templates
- `schemas/` — durable JSON contracts
- `references/` — supporting reference material
- `fixtures/` — disposable target repositories for tests

## Usage from the package root

Run these commands from `skills/agent-harness-kit/`.

### Inspect a repository

```bash
node scripts/inspect-repo.mjs --repo /path/to/repo
```

### Standard orchestrated install

First create an explicitly approved configuration matching
`schemas/installation-configuration.schema.json`. Detection is advisory and
does not approve values for the user.

Show the machine-readable dry-run result to the user, then invoke apply
separately only after approval:

```bash
node scripts/install-harness.mjs --repo /path/to/repo --config /path/to/approved-config.json --mode dry-run --json
node scripts/install-harness.mjs --repo /path/to/repo --config /path/to/approved-config.json --mode apply --json
```

The orchestrator independently repeats preflight for apply, uses and cleans an
owned system-temporary workspace, and persists only the coherent manifest and
`.agent-harness/install-report.md`. `--allow-partial` can authorize only
incomplete optional actions; it cannot bypass a required conflict, unresolved
decision, unsafe write, or invalid validation result.

### Optional assisted architecture guidance

The external maintenance actor normally collects the basic Feature 24
architecture context directly. It may offer assisted guidance only when the
user asks for architecture help or cannot provide that context directly. The
assisted exchange is conversational and transient; deterministic package
scripts do not generate architecture alternatives or recommendations.

Before offering exactly two or three named alternatives, the actor covers
product intent, expected scale, team ownership, deployment, integrations, and
material constraints, accepting explicit unknowns. Every alternative includes
structure, advantages, disadvantages, risks, and unresolved assumptions. One
may be identified as an advisory recommendation, but it is not selected or
approved automatically.

The user may choose the recommendation or another alternative, request a
revision, provide a custom outcome, or defer unresolved details. The actor then
shows the complete final normalized Feature 24 `architecture_context` and asks
for explicit approval before planning. Only that existing schema-version-1
context may persist. Alternatives, recommendations, rejected choices, raw
conversation, research, credentials, and internal reasoning remain out of
configurations, plans, rendered files, manifests, and reports. Unknown details
remain in `unknowns`, and the flow adds no target-application mutation authority.

### Post-install conversational guide

`SKILL.md` owns the mandatory literal quick-guide response template. The
external maintenance actor must show it after an initial
`install-harness --mode apply` result with `status: complete`, or with
`status: partial` only when `authorized_partial: true`. An authorized partial
must first identify the optional work that remains incomplete.

The guide is not success guidance for dry-run, blocked planning or apply,
`status: failed`, unauthorized partial, update, repair, or validation-only
operations. Those results receive diagnostics and safe next steps instead.
When `reload_required: true`, the instruction to quit and restart OpenCode or
begin a fresh session must appear before the exact guide. After the guide, the
external actor explicitly hands off and stops without invoking, impersonating,
or substituting for an installed named agent.

### Discover OpenCode models

Before configuration approval, present the two existing schema-version-1
policies: explicit `provider_default`, which omits `model:` entirely from every
generated OpenCode agent, or `per_agent`, which requires an approved exact map
for `leader`, `spec-builder`, `implementer`, `reviewer`, `explorer`, and
`repository-steward`. Per-agent uses only the existing `economy`, `balanced`,
`smart`, or `max_performance` profile and `opencode_models` or `manual_user`
source. Show the complete inventory and exact map before approval; do not
anticipate unsupported specialized agents.

Discovery is optional and read-only. If unavailable or unparseable, use
user-supplied IDs or request explicit provider default without target mutation
or installation blockage.

Optional guided recommendation is a separate conversational path and starts
only when the user asks for help choosing OpenCode models. The actor first asks
for quality, latency, and cost priorities, accepting `unknown` or `no
preference`. It may propose only an existing `economy`, `balanced`, `smart`, or
`max_performance` profile. Discovery proves current identifier availability
only, not relative quality, speed, cost, or role fit.

When current public documentation is used, the transient exchange distinguishes
verified facts, evidence limitations, and advisory judgement. A complete
proposal shows every current generated agent, its exact suggested model, and a
concise fit explanation. The user may request revisions; each revision is shown
completely before explicit approval of the existing schema-version-1 profile,
source, and `per_agent` map. If evidence is insufficient, the actor states that
a reliable recommendation is unavailable and offers manual assignment or
explicit `provider_default` instead.

Priorities, research, URLs, dates, comparisons, explanations, rejected
proposals, and reasoning remain transient. Deterministic scripts do no research,
classification, recommendation, benchmarking, or new network calls. No schema,
manifest, report, generated-agent, profile, temperature, ownership, checksum,
update, conflict, dry-run, status, exit-code, reload, or handoff contract changes.

```bash
node scripts/discover-models.mjs --repo /path/to/repo --provider opencode --json
```

### Advanced low-level plan and render

```bash
node scripts/plan-install.mjs --repo /path/to/repo --config /path/to/approved-config.json --out /temporary/user-owned/plan.json
node scripts/render-templates.mjs --repo /path/to/repo --plan /temporary/user-owned/plan.json --out /temporary/user-owned/rendered
```

These `--out` examples are advanced low-level standalone outputs. They are
user-owned, are not installed-harness evidence, and are not automatically
deleted. Keep them outside the target repository and remove them when no
longer needed. The standard lifecycle contract uses an owned system-temporary
workspace and retains only the manifest, install report, and optional captured
CLI output. These low-level commands do not provide the cleanup themselves.

### Dry-run then apply

```bash
node scripts/apply-harness.mjs --repo /path/to/repo --plan /temporary/user-owned/plan.json --rendered /temporary/user-owned/rendered --mode dry-run
node scripts/apply-harness.mjs --repo /path/to/repo --plan /temporary/user-owned/plan.json --rendered /temporary/user-owned/rendered --mode apply
```

### Update an installed harness

```bash
node scripts/update-harness.mjs --repo /path/to/repo --mode dry-run --add-skill resilient-processing
node scripts/update-harness.mjs --repo /path/to/repo --mode apply --add-skill resilient-processing
```

### Validate the installed harness

```bash
node scripts/validate-harness.mjs --repo /path/to/repo
```

### Validate this package

```bash
node scripts/validate-skill-package.mjs
```

From the repository root, the equivalent package-validation command is:

```bash
node skills/agent-harness-kit/scripts/validate-skill-package.mjs --root skills/agent-harness-kit
```

## Installation

Preferred verified multi-skill repository form:

```bash
npx skills add https://github.com/stuk4/agent-harness-kit --skill agent-harness-kit
```

Verified direct-skill path form:

```bash
npx skills add https://github.com/stuk4/agent-harness-kit/tree/main/skills/agent-harness-kit
```

Local fallback remains supported from a clone or local path.

## Safety boundary

- Inspect and plan before writing.
- Use a separate orchestrated `--mode dry-run` before `--mode apply`.
- Preserve unmanaged target files.
- Preserve user-modified managed files when checksums drift.
- Keep provider-native behavior opt-in and manifest-owned.
- Do not require `skills.sh` availability for local use.

## Ownership, restart, and handoff

The assistant invoking this skill is an external maintenance actor. It may
inspect, collect approved decisions, discover OpenCode models, plan, render,
dry-run, apply, update, explicitly repair missing seeds, and validate harness
infrastructure. Initial installation may seed only approved lifecycle files.

After maintenance, stop before changing `feature_list.json`, `docs/specs/*`,
`progress/*`, feature status, implementation/stewardship/review reports, or
closeout state. Reading generated project instructions does not transfer that
ownership. Direct new feature definition to `spec-builder`, or an existing
pending feature to `leader`; never invoke or impersonate those roles as part of
maintenance. Installed named agents must not maintain harness infrastructure.

When `.opencode/agents/*.md`, `.opencode/agent/*.md`, or OpenCode config-time
files change, quit and restart OpenCode or begin a fresh session. Do not
continue project lifecycle work in the external maintenance session, and do
not use a generic assistant as fallback when named agents are unavailable.

## References

- `references/datoschile-observed-decisions.md`
- `https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context`
- `https://skills.sh/docs/cli`
- `https://skills.sh/docs/faq`
- `https://vercel.com/changelog/introducing-skills-the-open-agent-skills-ecosystem`
- `https://agentskills.io/specification`

## License

MIT. See the repository root `LICENSE` file.
