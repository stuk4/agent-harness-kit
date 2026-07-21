# agent-harness-kit

`agent-harness-kit` is the installable skill package for inspecting,
planning, rendering, applying, updating, and validating conservative agent
harnesses in target repositories.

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

### Plan an install

```bash
node scripts/plan-install.mjs --repo /path/to/repo --provider opencode --variant auto --out /path/to/repo/.agent-harness/plan.json
```

### Discover OpenCode models

```bash
node scripts/discover-models.mjs --repo /path/to/repo --provider opencode --json
```

### Render planned files

```bash
node scripts/render-templates.mjs --repo /path/to/repo --plan /path/to/repo/.agent-harness/plan.json --out /path/to/repo/.agent-harness/rendered
```

### Dry-run then apply

```bash
node scripts/apply-harness.mjs --repo /path/to/repo --plan /path/to/repo/.agent-harness/plan.json --rendered /path/to/repo/.agent-harness/rendered --mode dry-run
node scripts/apply-harness.mjs --repo /path/to/repo --plan /path/to/repo/.agent-harness/plan.json --rendered /path/to/repo/.agent-harness/rendered --mode apply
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
- Use `--mode dry-run` before `--mode apply`.
- Preserve unmanaged target files.
- Preserve user-modified managed files when checksums drift.
- Keep provider-native behavior opt-in and manifest-owned.
- Do not require `skills.sh` availability for local use.

## References

- `references/datoschile-observed-decisions.md`
- `https://vercel.com/kb/guide/agent-skills-creating-installing-and-sharing-reusable-agent-context`
- `https://skills.sh/docs/cli`
- `https://skills.sh/docs/faq`
- `https://vercel.com/changelog/introducing-skills-the-open-agent-skills-ecosystem`
- `https://agentskills.io/specification`

## License

MIT. See the repository root `LICENSE` file.
