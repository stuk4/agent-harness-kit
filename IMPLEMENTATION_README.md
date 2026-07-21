# Plan De Implementacion Por Sesiones

Este documento traduce `SPEC.md` en un plan de trabajo incremental para crear
la skill distribuible sin intentar construir todo en una sola
sesion.

Nota: se conserva como roadmap historico de implementacion. Los contratos
activos de instalacion/publicacion viven en `README.md`,
`skills/agent-harness-kit/README.md`, `SKILL.md`, y `SPEC.md`.

La regla principal: cada sesion debe dejar un resultado verificable y pequeno.
Si una sesion no puede cerrarse con una validacion clara, esta demasiado grande.

## Orden General

1. Crear esqueleto de la skill.
2. Crear templates base minimos.
3. Implementar inspeccion del repositorio.
4. Implementar plan de instalacion.
5. Implementar renderizado y apply conservador.
6. Implementar manifest con checksums.
7. Implementar validacion del harness.
8. Agregar adaptador OpenCode.
9. Agregar update conservador.
10. Agregar soporte para incorporar nuevas skills.
11. Agregar validacion del paquete para `skills.sh` / el CLI `skills`.
12. Preparar fixtures y pruebas manuales.

## Sesion 1: Esqueleto De La Skill

Objetivo:

Crear la estructura inicial versionable del paquete de skill. El nombre
final del paquete permanece pendiente.

Crear:

```text
skills/agent-harness-kit/
├── SKILL.md
├── README.md
├── scripts/
├── templates/
├── schemas/
├── references/
└── fixtures/
```

Contenido minimo:

- `SKILL.md` con frontmatter `name` y `description`.
- `README.md` con uso basico.
- `references/datoschile-observed-decisions.md` con las decisiones tomadas desde `datoschile-api`.

Criterio de cierre:

- La carpeta existe.
- `SKILL.md` explica cuando usar la skill.
- No hay scripts todavia salvo placeholders si son necesarios.

## Sesion 2: Templates Base Del Harness

Objetivo:

Crear los templates independientes del proveedor.

Crear:

```text
templates/base/AGENTS.md.tmpl
templates/base/feature_list.json.tmpl
templates/base/CHECKPOINTS.md.tmpl
templates/base/progress/current.md.tmpl
templates/base/progress/history.md.tmpl
templates/base/docs/architecture.md.tmpl
templates/base/docs/conventions.md.tmpl
templates/base/docs/verification.md.tmpl
```

Reglas:

- Seguir el patron estructural de `datoschile-api`.
- Incluir `feature_list.json` y `CHECKPOINTS.md` como templates base
  obligatorios del flujo canonico.
- No incluir paths absolutos ni referencias especificas a DatosChile salvo en `references/`.

Criterio de cierre:

- Todos los templates base existen.
- Las variables necesarias estan marcadas con sintaxis consistente, por ejemplo `{{project_name}}`.

## Sesion 3: Inspect Repo

Objetivo:

Crear el primer script real: `inspect-repo.mjs`.

Crear:

```text
scripts/inspect-repo.mjs
scripts/lib/stack-detection.mjs
```

Debe detectar:

- Nombre del proyecto.
- Tipo de repo: `backend`, `frontend`, `fullstack`, `generic`.
- Package manager.
- Comandos disponibles: lint, build, test.
- Presencia de harness previo.
- Presencia de `AGENTS.md`, `feature_list.json`, `CHECKPOINTS.md`,
  `progress/`, `.opencode/agents/`.

CLI esperada:

```bash
node scripts/inspect-repo.mjs --repo . --json
```

Criterio de cierre:

- El script imprime JSON valido.
- Funciona contra fixtures simples o contra el workspace actual.

## Sesion 4: Plan De Instalacion

Objetivo:

Crear un script que no escriba archivos, solo calcule que haria.

Crear:

```text
scripts/plan-install.mjs
scripts/lib/file-state.mjs
```

Debe producir:

```json
{
  "mode": "install",
  "provider": "opencode",
  "repo_type": "backend",
  "use_feature_list": true,
  "actions": [
    { "type": "create", "path": "AGENTS.md" },
    { "type": "create", "path": "feature_list.json" },
    { "type": "create", "path": "CHECKPOINTS.md" },
    { "type": "skip", "path": "docs/architecture.md" },
    { "type": "conflict", "path": "AGENTS.md", "reason": "exists_unmanaged" }
  ]
}
```

CLI esperada:

```bash
node scripts/plan-install.mjs --repo . --provider opencode --variant auto --out .agent-harness/plan.json
```

Criterio de cierre:

- El plan distingue `create`, `skip`, `update` y `conflict`.
- No escribe archivos del harness objetivo salvo el plan si se indica `--out`.

## Sesion 5: Renderizado De Templates

Objetivo:

Implementar interpolacion simple y deterministica.

Crear:

```text
scripts/render-templates.mjs
scripts/lib/template-engine.mjs
```

Debe soportar variables:

```text
{{project_name}}
{{repo_type}}
{{ai_provider}}
{{package_manager}}
{{lint_command}}
{{build_command}}
{{test_command}}
```

CLI esperada:

```bash
node scripts/render-templates.mjs --repo . --plan .agent-harness/plan.json --out .agent-harness/rendered
```

Criterio de cierre:

- Renderiza templates en una carpeta temporal.
- Falla si queda una variable requerida sin resolver.

## Sesion 6: Apply Conservador

Objetivo:

Aplicar el plan sin overwrite destructivo.

Crear:

```text
scripts/apply-harness.mjs
```

Debe soportar:

```bash
node scripts/apply-harness.mjs --repo . --plan .agent-harness/plan.json --mode dry-run
node scripts/apply-harness.mjs --repo . --plan .agent-harness/plan.json --mode apply
```

Reglas:

- `create`: escribe si el archivo no existe.
- `update`: escribe solo si el manifest indica que es seguro.
- `conflict`: no escribe.
- `skip`: no escribe.

Criterio de cierre:

- `dry-run` no modifica el repo.
- `apply` crea solo archivos permitidos.
- No pisa archivos existentes no gestionados.

## Sesion 7: Manifest Y Checksums

Objetivo:

Registrar archivos generados por la skill.

Crear:

```text
schemas/harness-manifest.schema.json
scripts/lib/checksum.mjs
```

Manifest esperado:

```json
{
  "harness_version": "0.1.0",
  "provider": "opencode",
  "repo_type": "backend",
  "use_feature_list": true,
  "files": {
    "AGENTS.md": {
      "template": "base/AGENTS.md.tmpl",
      "checksum": "sha256:..."
    }
  },
  "installed_skills": []
}
```

Criterio de cierre:

- La skill calcula checksums al instalar.
- El manifest se actualiza solo con archivos realmente escritos.

## Sesion 8: Validacion Del Harness

Objetivo:

Crear validacion objetiva del harness instalado.

Crear:

```text
scripts/validate-harness.mjs
schemas/feature-list.schema.json
```

Checks minimos:

- Existe `AGENTS.md`.
- Existen `feature_list.json` y `CHECKPOINTS.md`.
- Existen docs operativos.
- Existen `progress/current.md` y `progress/history.md`.
- `feature_list.json` es JSON valido.
- Como maximo una feature esta `in_progress`.
- Existe manifest con checksums.

CLI esperada:

```bash
node scripts/validate-harness.mjs --repo .
```

Criterio de cierre:

- Exit code `0` para ok.
- Exit code `1` para warnings.
- Exit code `2` para blockers.

## Sesion 9: Adaptador OpenCode

Objetivo:

Agregar primer proveedor real.

Crear:

```text
templates/providers/opencode/agents/leader.md.tmpl
templates/providers/opencode/agents/spec-builder.md.tmpl
templates/providers/opencode/agents/implementer.md.tmpl
templates/providers/opencode/agents/reviewer.md.tmpl
templates/providers/opencode/agents/explorer.md.tmpl
```

Reglas:

- Cada agente debe tener frontmatter compatible con OpenCode.
- Los templates viven bajo `templates/providers/opencode/agents/`.
- `leader` no implementa codigo.
- `reviewer` no edita codigo.
- `spec-builder` usa `feature_list.json` como backlog ejecutable.
- `repository-steward` es un rol general recomendado cuando OpenCode o el
  target lo soporta; si no se instala como agente separado, el flujo
  generado conserva un steward gate equivalente.

Criterio de cierre:

- `validate-harness.mjs` valida frontmatter basico.
- El plan instala `.opencode/agents/*.md` solo cuando provider es `opencode`.

## Sesion 10: Update Conservador

Objetivo:

Permitir actualizar harness existente.

Crear:

```text
scripts/update-harness.mjs
```

Debe hacer:

- Leer manifest.
- Recalcular checksums actuales.
- Actualizar archivos no modificados.
- Marcar conflictos en archivos modificados por usuario.
- Crear `.new` solo si se decide usar ese fallback.

CLI esperada:

```bash
node scripts/update-harness.mjs --repo .
```

Criterio de cierre:

- Si checksum coincide, actualiza.
- Si checksum no coincide, no pisa.
- Reporta conflictos claramente.

## Sesion 11: Incorporar Nuevas Skills Al Harness

Objetivo:

Permitir que el harness existente aprenda a usar skills nuevas.

CLI esperada:

```bash
node scripts/update-harness.mjs --repo . --add-skill resilient-processing
```

Debe decidir:

- Que agentes deben conocer la skill.
- Que docs deben mencionar la skill.
- Que reglas de uso se agregan.

Regla importante:

- Si los agentes fueron editados por el usuario, no se pisan. Se reporta conflicto o se genera propuesta `.new`.

Criterio de cierre:

- `installed_skills` se actualiza en manifest.
- El harness referencia la skill nueva donde corresponde.
- `validate-harness.mjs` pasa.

## Sesion 12: Validacion Del Paquete Para `skills.sh` / el CLI `skills`

Objetivo:

Preparar la skill para publicarse.

Crear:

```text
scripts/validate-skill-package.mjs
```

Debe verificar:

- Existe `SKILL.md`.
- `SKILL.md` tiene frontmatter con `name` y `description`.
- Existen `scripts/`, `templates/`, `schemas/`, `references/`.
- No hay paths absolutos locales.
- No hay secretos obvios.
- Hay README.
- Hay fixtures.

CLI esperada:

```bash
node scripts/validate-skill-package.mjs
```

Criterio de cierre:

- La skill queda lista para empaquetado/publicacion manual por Git hosting y
  uso del CLI `skills`.

## Sesion 13: Fixtures Y Pruebas Manuales

Objetivo:

Crear repos pequenos para probar la skill.

Crear:

```text
fixtures/backend-nest/
fixtures/frontend-next/
fixtures/generic/
```

Pruebas:

```bash
node scripts/inspect-repo.mjs --repo fixtures/backend-nest --json
node scripts/plan-install.mjs --repo fixtures/backend-nest --provider opencode --variant auto
node scripts/apply-harness.mjs --repo fixtures/backend-nest --plan fixtures/backend-nest/.agent-harness/plan.json --mode dry-run
node scripts/validate-harness.mjs --repo fixtures/backend-nest
```

Criterio de cierre:

- Hay al menos un fixture que cubre instalacion inicial.
- Hay al menos un fixture que cubre update con archivo modificado por usuario.

## Fuera Del MVP

No construir en la primera pasada:

- Adaptadores para proveedores adicionales.
- Merge semantico avanzado.
- Publicacion automatica en `skills.sh`.
- Soporte monorepo complejo.
- UI interactiva.
- Generacion automatica de agentes altamente especializados sin confirmacion.

## Definicion De Done Del MVP

El MVP esta listo cuando:

- La skill puede instalar un harness base en un repo vacio o simple.
- Puede instalar adaptador OpenCode.
- Instala el flujo canonico con `feature_list.json` y `CHECKPOINTS.md`.
- Puede generar manifest con checksums.
- Puede validar el harness instalado.
- Puede hacer update sin pisar cambios del usuario.
- Puede validar el paquete de la propia skill antes de publicarlo.
