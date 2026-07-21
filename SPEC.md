# Especificacion General: Skill Para Crear Y Mantener Harness De Agentes

## Nombre Del Paquete

El nombre activo del paquete/skill distribuible es `agent-harness-kit`.

## Historia De Usuario

Como usuario que trabaja con repositorios asistidos por IA, quiero una skill reusable que pueda instalar, configurar, actualizar y evolucionar un harness de agentes en distintos proyectos, para que cualquier proveedor de IA con soporte de agentes y orquestacion pueda trabajar con un flujo estructurado, versionable y no destructivo.

## Objetivo

Crear una skill que permita:

- Instalar un harness base comun en un repositorio.
- Adaptar el harness al tipo de proyecto.
- Adaptar el harness al proveedor de IA usado.
- Crear agentes especializados segun stack, skills disponibles y necesidades del repo.
- Actualizar harnesses existentes cuando cambien templates, reglas o se instalen nuevas skills.
- Evitar overwrites destructivos usando manifest, versiones y checksums.
- Generar documentacion operativa siguiendo el patron de `datoschile-api`.
- Preparar la skill para publicacion manual e instalacion via `skills.sh`
  y el CLI `skills`.

## Alcance

La skill hace:

- Inspecciona el repositorio objetivo.
- Pregunta al usuario lo necesario antes de instalar o actualizar.
- Detecta stack, comandos, estructura y senales de arquitectura.
- Instala archivos base independientes del proveedor.
- Instala archivos dependientes del proveedor seleccionado o detectado.
- Genera agentes base y agentes especializados configurables.
- Genera docs operativos basados en evidencia del repo.
- Actualiza harness existente sin pisar cambios del usuario.
- Permite incorporar nuevas skills al harness despues de instalarlas.
- Incluye checks para validar que el paquete de skill esta listo para distribuirse.

La skill no hace:

- No implementa features del producto.
- No modifica codigo de aplicacion salvo que el usuario lo pida explicitamente.
- No sobrescribe prompts, docs o tracking modificados por el usuario.
- No asume que los repos objetivo ya tengan `feature_list.json` o
  `CHECKPOINTS.md`; si faltan, la instalacion o update debe proponerlos
  sin sobrescribir archivos no gestionados ni modificados por el usuario.
- No queda amarrada a un proveedor de IA especifico.
- No depende de `skills.sh` para funcionar localmente.

## Harness Base Comun

Estos archivos se instalan siempre:

```text
AGENTS.md
feature_list.json
CHECKPOINTS.md
docs/architecture.md
docs/conventions.md
docs/verification.md
progress/current.md
progress/history.md
progress/archive/.gitkeep
.agent-harness/manifest.json
.agent-harness/install-report.md
```

Archivos dependientes del proveedor:

```text
.opencode/agents/*.md        # OpenCode
<provider-specific-path>     # otros proveedores
```

## Configuracion Principal

La skill debe preguntar o detectar:

```json
{
  "project_name": "string",
  "repo_type": "backend | frontend | fullstack | generic",
  "ai_provider": "opencode | other",
  "use_feature_list": true,
  "package_manager": "pnpm | npm | yarn | bun | none",
  "lint_command": "string | null",
  "build_command": "string | null",
  "test_command": "string | null",
  "installed_skills": ["string"],
  "specialized_agents": ["string"]
}
```

`use_feature_list` puede mantenerse como campo interno o de compatibilidad
para manifests y migraciones, pero para harnesses nuevos el comportamiento
observable siempre es equivalente a `true`:

- `feature_list.json` es la fuente ejecutable de verdad.
- `CHECKPOINTS.md` forma parte obligatoria del flujo.
- `use_feature_list=false` no es una opcion expuesta al usuario para un
  harness nuevo.

## Agentes Base

La skill debe poder generar estos roles base:

```text
leader
spec-builder
implementer
reviewer
explorer
```

Rol general recomendado cuando el proveedor o el repo objetivo lo soporta:

```text
repository-steward
```

Responsabilidades:

- `leader`: orquesta, decide rutas de trabajo, cierra sesiones y no implementa codigo de aplicacion.
- `spec-builder`: transforma historias de usuario en specs y crea entradas en `feature_list.json`.
- `implementer`: ejecuta una unidad de trabajo.
- `reviewer`: revisa, valida y emite veredicto; no edita codigo.
- `explorer`: investiga en modo read-only o genera reportes acotados.
- `repository-steward`: actualiza solo docs durables allowlisted despues de una feature aprobada; si no existe como agente separado, el flujo generado debe conservar un steward gate equivalente.

## Flujo Del Spec Builder

Cuando el usuario entregue una historia de usuario:

1. La IA rellena espacios en blanco usando supuestos tecnicos, funcionales y no tecnicos.
2. Muestra todos los supuestos en una lista numerada.
3. El usuario responde con los numeros que no le gustan.
4. Para cada supuesto rechazado, la IA hace una pregunta a la vez.
5. En cada pregunta muestra:
   - barra de progreso `Pregunta X/N`,
   - supuesto actual,
   - 4 alternativas sugeridas,
   - `5. otra`.
6. Si el usuario elige `otra`, define manualmente la respuesta.
7. Cuando todas las preguntas quedan resueltas, la IA informa que ya esta lista para crear la especificacion.

El `spec-builder` escribe la feature final en `feature_list.json`. Si el repo
objetivo viene de una version previa sin este flujo, la skill debe migrar o
proponer el flujo requerido sin adoptar ni sobrescribir archivos existentes
de forma destructiva.

## Agentes Especializados

Los agentes especializados no deben ser fijos. La skill los decide segun stack, configuracion y skills disponibles.

Ejemplos backend:

```text
endpoint-creator
database-specialist
ingestion-worker
cron-worker
test-writer
```

Ejemplos frontend:

```text
api-integrator
ui-implementer
visual-reviewer
accessibility-reviewer
frontend-test-runner
```

Ademas, si el usuario instala una skill nueva despues, por ejemplo desde
un repo compartido con `npx skills add <owner/repo>` o desde una fuente
local compatible, esta skill debe poder actualizar el harness:

```bash
agent-harness update --repo . --add-skill resilient-processing
```

La actualizacion debe:

- detectar la skill nueva,
- decidir que agentes deben conocerla,
- actualizar prompts, docs o reglas de orquestacion,
- no pisar cambios del usuario,
- registrar el cambio en manifest,
- validar coherencia final.

## Flujo De Instalacion

1. Inspeccionar repo.
2. Detectar stack y proveedor IA.
3. Preguntar configuracion faltante.
4. Construir plan de instalacion.
5. Mostrar archivos a crear, actualizar, omitir o bloquear.
6. Renderizar templates.
7. Aplicar cambios en modo conservador.
8. Generar manifest con version y checksums.
9. Validar harness.
10. Reportar resultado.

## Flujo De Actualizacion

1. Leer `.agent-harness/manifest.json`.
2. Detectar version instalada.
3. Comparar templates nuevos contra archivos actuales.
4. Calcular checksums actuales.
5. Si checksum coincide, actualizar automaticamente.
6. Si checksum no coincide, marcar como modificado por usuario.
7. Para archivos modificados, no sobrescribir.
8. Crear conflicto o archivo `.new` para revision.
9. Actualizar manifest solo para archivos aplicados.
10. Ejecutar validacion final.

## Manifest

Ejemplo:

```json
{
  "harness_version": "0.1.0",
  "provider": "opencode",
  "repo_type": "backend",
  "use_feature_list": true,
  "files": {
    "AGENTS.md": {
      "template": "base/AGENTS.md.tmpl",
      "checksum": "sha256:abc123"
    },
    ".opencode/agents/leader.md": {
      "template": "providers/opencode/leader.md.tmpl",
      "checksum": "sha256:def456"
    }
  },
  "installed_skills": ["resilient-processing"]
}
```

Los checksums los calcula la skill.

## Docs Operativos

Siempre se crean:

```text
docs/architecture.md
docs/conventions.md
docs/verification.md
```

Reglas:

- Deben seguir exactamente la estructura probada del harness de
  `datoschile-api` como base canonica.
- Esa base debe genericizarse: se conserva la estructura, secciones,
  roles, flujo e intencion operativa del harness probado, pero se eliminan
  o parametrizan nombres, arquitectura, comandos, paths y decisiones que
  pertenezcan al proyecto `datoschile-api` en particular.
- No se debe inventar una estructura alternativa si `datoschile-api` ya
  ofrece una equivalente probada. Si se generaliza algo, la generalizacion
  debe ser una abstraccion fiel del harness de `datoschile-api`, no un
  diseño nuevo.
- Si el repo tiene senales existentes, se usan como evidencia.
- Si falta informacion, la skill pregunta al usuario.
- Si aun queda incertidumbre, genera stubs estructurados con secciones pendientes.
- No debe inventar arquitectura sin base observable.

## Scripts Requeridos

```text
scripts/inspect-repo.mjs
scripts/plan-install.mjs
scripts/render-templates.mjs
scripts/apply-harness.mjs
scripts/update-harness.mjs
scripts/validate-harness.mjs
scripts/validate-skill-package.mjs
```

Ejemplos CLI:

```bash
node scripts/inspect-repo.mjs --repo .
node scripts/plan-install.mjs --repo . --provider opencode --variant auto
node scripts/apply-harness.mjs --repo . --plan .agent-harness/plan.json
node scripts/update-harness.mjs --repo . --add-skill resilient-processing
node scripts/validate-harness.mjs --repo .
node scripts/validate-skill-package.mjs
```

## Estructura Sugerida De La Skill

```text
repo-root/
├── README.md
├── LICENSE
├── AGENTS.md
├── CHECKPOINTS.md
├── feature_list.json
├── docs/
├── progress/
├── .opencode/
├── opencode.json
└── skills/
    └── agent-harness-kit/
        ├── SKILL.md
        ├── README.md
        ├── scripts/
        │   ├── inspect-repo.mjs
        │   ├── plan-install.mjs
        │   ├── render-templates.mjs
        │   ├── apply-harness.mjs
        │   ├── update-harness.mjs
        │   ├── validate-harness.mjs
        │   ├── validate-skill-package.mjs
        │   └── lib/
        │       ├── file-state.mjs
        │       ├── merge-json.mjs
        │       ├── template-engine.mjs
        │       └── stack-detection.mjs
        ├── templates/
        │   ├── base/
        │   └── providers/
        ├── schemas/
        ├── references/
        └── fixtures/
```

## Validacion Final Del Harness

La skill debe comprobar:

- Existe `AGENTS.md`.
- Existen `feature_list.json` y `CHECKPOINTS.md`.
- Existen docs operativos.
- Existen `progress/current.md` y `progress/history.md`.
- `feature_list.json` tiene JSON valido.
- Como maximo hay una feature `in_progress`.
- Los agentes tienen frontmatter valido.
- El `leader` no implementa codigo.
- El `reviewer` no edita codigo.
- Si `repository-steward` existe como agente, respeta su allowlist; si no
  existe, el flujo del harness deja explicito un steward gate equivalente.
- El manifest existe y tiene checksums validos.
- Los archivos dependientes del proveedor corresponden al proveedor configurado.
- Las nuevas skills instaladas estan referenciadas donde corresponde.

## Distribucion De Esta Skill En `skills.sh` Y El CLI `skills`

Esta seccion aplica a la publicacion de la skill que estamos creando:
la skill distribuible.

No describe archivos que el harness generado deba instalar en repositorios
objetivo. Describe como empaquetar, validar y compartir esta skill para
que otros usuarios o IAs puedan instalarla con el CLI `skills`.

La skill debe incluir documentacion y scripts para prepararse como
paquete instalable desde un repositorio Git compartido.

Debe cubrir:

- Validar estructura estandar de skill:

```text
agent-harness-kit/
├── SKILL.md
├── scripts/
├── templates/
├── schemas/
└── references/
```

- Verificar que `SKILL.md` tenga frontmatter valido:

```yaml
---
name: agent-harness-kit
description: Instala, configura y actualiza harnesses de agentes multi-proveedor para repositorios con flujos orquestados por IA.
---
```

- Incluir instrucciones de instalacion con el CLI `skills`:

```bash
npx skills add https://github.com/<owner>/<repo> --skill agent-harness-kit
```

- Mantener fallback local o Git para que la skill siga siendo util aun si
  `skills.sh` no esta disponible.

- Incluir checklist previo a publicacion:

```text
- SKILL.md existe y explica cuando usar la skill.
- scripts/ son ejecutables y no dependen de rutas locales.
- templates/ no contienen datos especificos de datoschile salvo referencias documentadas.
- schemas/ valida manifest y feature_list.
- No hay paths absolutos.
- No hay secretos.
- Hay README o seccion de usage.
- Hay al menos un fixture de prueba.
- validate-skill-package.mjs pasa limpio.
```

- Incluir un script de empaquetado/validacion:

```bash
node scripts/validate-skill-package.mjs
```

- Aclarar que no hay un comando verificado de `publish` para `skills.sh`;
  la publicacion/listado depende de hostear el repo y compartir su
  coordenada Git para instalarlo con el flujo verificado del CLI `skills`.

`skills.sh` y el CLI `skills` son el canal documentado de instalacion y
descubrimiento, no la base de ejecucion del harness que esta skill
instala. La skill debe poder funcionar localmente desde `SKILL.md`,
`scripts/` y `templates/`.

La salida generada por la skill en un repo objetivo no debe
incluir instrucciones para publicar ese repo en `skills.sh`, salvo que el
usuario pida explicitamente crear una skill nueva como resultado.

## MVP Recomendado

Primera version:

1. Instalar harness base comun.
2. Soportar OpenCode como primer proveedor.
3. Requerir `feature_list.json` y `CHECKPOINTS.md` en el harness generado.
4. Generar agentes base.
5. Generar `repository-steward` cuando el proveedor o target lo soporte, o
   mantener un steward gate equivalente.
6. Crear manifest con checksums.
7. Validar estructura final.
8. Soportar update conservador sin overwrite.
9. Incluir `validate-skill-package.mjs` y checklist de publicacion manual
   para `skills.sh` / `skills`.

Segunda iteracion:

- Adaptadores para otros proveedores.
- Agentes especializados mas avanzados.
- Incorporacion automatica de nuevas skills.
- Migraciones versionadas.
- Merge semantico de prompts.
- Soporte fullstack/monorepo mas fino.
- Automatizacion adicional de preparacion previa a publicacion manual si
  el ecosistema incorpora un contrato oficial verificable.

## Riesgos Y Tradeoffs

- Multi-proveedor aumenta flexibilidad, pero obliga a mantener una capa canonica y adaptadores por proveedor.
- Checksums reducen overwrites destructivos, pero no resuelven merges semanticos complejos.
- Docs generados desde evidencia del repo son mas utiles, pero requieren preguntas cuando el repo tiene poca estructura.
- Requerir el flujo canonico con `feature_list.json` y `CHECKPOINTS.md`
  simplifica prompts y validaciones nuevas, pero obliga a migrar con
  cuidado harnesses previos sin ese flujo.
- Incorporar nuevas skills al harness es potente, pero requiere reglas claras para decidir que agentes deben conocer cada skill.
- Publicar en `skills.sh` mejora descubrimiento, pero la skill no debe
  depender de ese canal para ser testeable y usable localmente.
