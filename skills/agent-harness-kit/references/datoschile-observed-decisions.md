# DatosChile Observed Decisions

This document records observed decisions from the DatosChile source repository.
Its operational structure is the canonical baseline for generated harnesses,
while target-repository-specific names, paths, architecture, commands, and
decisions must still be genericized from evidence instead of copied.

## Harness pattern

The source repository uses the following structure:

- `AGENTS.md` — Project map and hard rules for agent behavior
- `docs/architecture.md` — Durable architecture boundaries
- `docs/conventions.md` — Coding and template conventions
- `docs/verification.md` — Required verification by artifact type
- `progress/current.md` — Active session state
- `progress/history.md` — Closed session summaries
- `progress/archive/` — Archive for completed reports
- `feature_list.json` — Required executable feature backlog
- `CHECKPOINTS.md` — Required objective review checklist

## Agent roles

The source repository defines these base agents:

- `leader` — Orchestrates work, decides routes, closes sessions, does not implement application code.
- `spec-builder` — Transforms user stories into specs and creates feature entries in the executable backlog.
- `implementer` — Executes one unit of work.
- `reviewer` — Reviews, validates, and emits verdicts; does not edit code.
- `explorer` — Investigates in read-only mode or generates scoped reports.

## Feature tracking

For the generated harness flow:

- It serves as the source of truth for pending, in-progress, and done features.
- At most one feature may be `in_progress` at a time.
- Features are created by the spec-builder and implemented one at a time.

## Update safety

The source repository uses a manifest with checksums to avoid destructive overwrites:

- Managed files are tracked with their source template and installed checksum.
- An update may overwrite a managed file only when its current checksum matches the previously recorded checksum.
- If the checksum differs, the file is treated as user-modified and preserved as a conflict.

## Generalization notes

- A target repository may not already contain `feature_list.json` or
  `CHECKPOINTS.md`, but every newly generated harness from this skill must
  install them or report a safe conflict/skip instead of overwriting.
- Not every target repository uses the same agent roles or the same provider.
- The harness pattern should be adapted to the target repository's stack, provider, and user preferences.
- DatosChile-specific names, paths, or assumptions must not be embedded in base templates.
