# Decisiones de Núcleo

## Plantilla

- Fecha:
- Decisión:
- Motivo:
- Alternativa considerada:
- Verificación:

## 2026-10-15: preparación sobre el repositorio existente

- Decisión: conservar `main` y el commit inicial del usuario. No agregar remotos ni publicar.
- Motivo: el repositorio ya estaba inicializado; no es necesario recrearlo.
- Alternativa: reiniciar Git; descartada porque perdería historial.
- Verificación: T0.1 en `d14c8c4`, instalación correcta y árbol limpio tras el commit.

## 2026-10-15: orden de preparación y referencias de commits

- Decisión: crear seguimiento mínimo en T0.1 y completar la tabla en T0.2.
  Hasta T0.4, lint/typecheck/test son delegadores a paquetes todavía inexistentes;
  no se presentan como análisis estático o pruebas de producto.
- Motivo: el prompt exige estas verificaciones antes de crear sus herramientas.
  Se validan instalación, JSON y estructura durante la preparación.
- Alternativa: implementar T0.4 antes de tiempo; descartada para respetar el orden.
- Decisión: el cierre de una tarea referencia su etiqueta única `[Tn.n]`;
  la siguiente actualización añade el hash definitivo. Un commit no puede contener su propio hash.
- Motivo: conservar un commit por tarea y referencias verificables mediante `git log --grep`.
- Verificación: historial local y `docs/PROGRESO.md`.

## 2026-10-15: extracción literal del prompt

- Decisión: `scripts/split-prompt.mjs` extrae las secciones sin reescribirlas.
  Las copias literales se excluyen del formateador desde T0.4.
- Motivo: T0.2 pide conservar literalmente las instrucciones y el modelo.
- Alternativa: resumir o reformatear; descartada por pérdida de fidelidad.

## 2026-10-15: entorno confirmado (T0.3)

- Windows x64; Node 22.20.0; pnpm 11.25.0; Git 2.55.0.windows.5; Ionic CLI 7.2.1.
- PostgreSQL 18.6 accesible en localhost:5432; consulta de versión de solo lectura.
- La credencial proporcionada se guardó únicamente en .env, ignorado por Git.
- pg 8.23.1 fijado tras consultar el registro; conexión según https://node-postgres.com/features/connecting.
- No fue necesario instalar ni actualizar herramientas globales.
- Verificación: pnpm check:env termina con código 0. No faltan credenciales para T0.5.

## 2026-10-15: herramientas de calidad compatibles (T0.4)

- TypeScript 6.0.3 es la última estable compatible con typescript-eslint 8.71.2 (requiere <6.1); se descartó 7.0.2 por incompatibilidad declarada.
- Tipos de Node fijados a la rama 22 del runtime instalado. ESLint 10.12.0, Prettier 3.9.10 y lint-staged 17.6.0 con versiones exactas.
- pnpm 11 lee saveExact y engineStrict desde pnpm-workspace.yaml; .npmrc se conserva según el prompt. Se corrigieron los rangos iniciales y el lockfile. Documentación: https://pnpm.io/settings.
- simple-git-hooks instala el pre-commit portable. Solo se aprobó su script de instalación.
- Las reglas Angular se incorporan al crear la app en T2.1: aún no hay archivos Angular.
- ESLint: https://typescript-eslint.io/getting-started/. Formato: https://prettier.io/docs/install.

- El hook invoca lint-staged mediante Node directamente: el pnpm.cmd del entorno no está disponible como comando pnpm en el intérprete de Git para Windows. Se conserva el hook activo y se verifica al crear el commit.
