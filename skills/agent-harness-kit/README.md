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
