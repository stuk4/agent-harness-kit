# agent-harness-kit

This repository is the public GitHub and development container for the
`agent-harness-kit` skill.

The installable skill package lives under:

```text
skills/agent-harness-kit/
```

The package currently supports OpenCode. Its architecture keeps a boundary for
future provider adapters, but other providers are not implemented.

## Install with the verified skills CLI flow

Preferred multi-skill repository install form:

```bash
npx skills add https://github.com/stuk4/agent-harness-kit --skill agent-harness-kit
```

Verified optional direct-skill path form:

```bash
npx skills add https://github.com/stuk4/agent-harness-kit/tree/main/skills/agent-harness-kit
```

The public GitHub repository coordinate is `https://github.com/stuk4/agent-harness-kit`.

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

## Local development and validation

Refresh the local skill registry when needed:

```bash
node .agents/scripts/refresh-skill-registry.mjs
```

Validate the installable package from the repository root:

```bash
node skills/agent-harness-kit/scripts/validate-skill-package.mjs --root skills/agent-harness-kit
```

The skill's usage docs and local script flow live in:

- `skills/agent-harness-kit/README.md`
- `skills/agent-harness-kit/SKILL.md`

## Publication boundary

This feature prepares the repository for manual GitHub hosting only.

- No `publish`, `upload`, or release command is added.
- No remote install, push, release, or marketplace registration command is run.
- Public sharing means hosting the repository in Git and sharing its coordinate.

## Public development harness notes

- Root `.opencode/` stays development-harness material only.
- `progress/archive/` is placeholder-only in the publishable tree.
- `.agents/skill-registry.md` is generated locally and ignored so public source
  does not carry machine-specific paths.

## License

MIT. See `LICENSE`.
