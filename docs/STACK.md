# Stack del proyecto y puntos clave de operación

Versiones reales fijadas en los manifiestos (sin `^` ni `~`). Este documento
resume cada capa y las reglas de operación que evitan los incidentes de
producción de noviembre de 2026. El detalle histórico vive en
[DECISIONES.md](DECISIONES.md) y [SINCRONIZACION.md](SINCRONIZACION.md).

## Monorepo y tooling

| Componente  | Versión                                                                                     | Puntos clave                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| pnpm        | 11.25.0 (`packageManager`, corepack)                                                        | Workspaces: `apps/app`, `apps/api`, `packages/shared`. `save-exact` en `.npmrc`. Build de Dokploy: `pnpm install --frozen-lockfile` |
| Node.js     | 22.23 en Docker (`engines >=22.20 <25`)                                                     | Los scripts de repositorio son `.mjs` portables (sin bash)                                                                          |
| TypeScript  | 5.9.3 (app), 6.0.3 (raíz)                                                                   | `strict`; el typecheck de la API es `tsc --noEmit`, el de la app `ngc`                                                              |
| Lint/format | ESLint 10 + prettier 3.9 + `simple-git-hooks`/`lint-staged`                                 | `pnpm lint`, `pnpm check:emoji` (detector de emojis) en cada commit                                                                 |
| Pruebas     | Vitest 5 (shared) / Vitest 4 + jsdom (app) / Jest + supertest (API) / Playwright 1.64 + axe | `pnpm test`, `test:db` (integraciones con PostgreSQL real), suites `e2e:*`                                                          |

## App (`apps/app`) — PWA y Android

| Librería       | Versión                                                                     | Puntos clave                                                                                             |
| -------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Angular        | 21.2.25 (CLI/build 21.2.27)                                                 | Componentes standalone, Signals, `provideIonicAngular({ mode: 'md' })`                                   |
| Ionic          | 9.0.8                                                                       | Temas claro/oscuro por clase, tokens CSS `--nu-*`                                                        |
| Capacitor      | 8.5.3                                                                       | Android; iPhone solo PWA; `X-Client: native` en autenticación                                            |
| Dexie          | 4.4.6                                                                       | Base local: la pantalla solo lee de IndexedDB; la escritura va a la outbox (`sync:envio`, `sync:cursor`) |
| Service worker | @angular/service-worker 21.2.25                                             | Solo precachea estructura; `/api` excluido de navegación y sin `dataGroups`                              |
| Tailwind       | 4.3.3                                                                       | Utilidades sin `preflight` (CSS plano, no Sass)                                                          |
| Otros          | Ionicons 8.1, @fontsource-variable/public-sans, Angular CDK, pdfmake 0.3.12 | Presupuesto de bundle en `angular.json`; envío de `X-App-Version` desde `apps/app/package.json`          |

## Dominio compartido (`packages/shared`)

| Librería          | Versión | Puntos clave                                                                                                  |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| Zod               | 4.6.7   | Única fuente de contratos: esquemas de DTO, sync push/pull, copias de documentos con recomputación de totales |
| decimal.js        | 10.6.0  | Dinero exacto; `calcularPartida`/`calcularTotales`/`calcularSaldoNota`                                        |
| libphonenumber-js | 1.13.15 | Normalización de teléfonos                                                                                    |
| uuid              | 14.0.3  | `op_id` UUID v7 en la outbox                                                                                  |

## API (`apps/api`) — NestJS

| Librería    | Versión                                                                                | Puntos clave                                                                                                                                |
| ----------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| NestJS      | 11.2.7 (platform-express, jwt, swagger, throttler 6.7)                                 | OpenAPI en `/api/docs`; `@Permisos` y `@RequiereCapacidad`; Problem Details RFC 9457                                                        |
| Prisma      | 7.10.1 con `@prisma/adapter-pg` y `pg` 8.23                                            | Sin sentencias preparadas nombradas (requisito de Supavisor); **nunca parámetros de arranque** (`options` derriba el pooler de transacción) |
| Zod         | 4.6.7 (`nestjs-zod` 5.5)                                                               | `createZodDto` con subclases nombradas                                                                                                      |
| CLS         | nestjs-cls 7.0.1                                                                       | Transacción por petición con `set_config('app.empresa_id')` + `SET LOCAL timezone='UTC'` (`fijarSesionUtc`)                                 |
| Logs        | pino 10 / nestjs-pino 5 / pino-http 11                                                 | Cada 500 registra `causa` sanitizada (sin datos personales) y `codigoBase` de PostgreSQL                                                    |
| Colas       | pg-boss 12.38 (esquema `nucleo_jobs`)                                                  | Recordatorios, verificaciones nocturnas, importaciones                                                                                      |
| Correo      | nodemailer 10.4 (`SMTP_URL`/`MAIL_FROM`)                                               | SmtpMailer en producción; LocalMailer solo desarrollo; envío dentro de la transacción (pendiente desacoplar)                                |
| Contraseñas | @node-rs/argon2 2.2.2                                                                  | Argon2id; verificación de correo con tokens opacos SHA-256                                                                                  |
| Archivos    | @aws-sdk/client-s3 3.1165 + sharp 0.35                                                 | `HibridoStorageService`: disco principal, R2 respaldo                                                                                       |
| Otros       | web-push 3.6.7, firebase-admin 14.5 (FCM), exceljs/papaparse, helmet 8.3, file-type 22 | Importaciones server-side; VAPID para PWA                                                                                                   |

## Base de datos

| Entorno            | Motor                                                                  | Puntos clave                                                                                                                          |
| ------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Producción         | PostgreSQL 17.11 (Supabase, base `nucleo_prod`)                        | `uuidv7()` no existe en PG 17: `reiniciar-base-remota.mjs` crea la función de compatibilidad en `public`                              |
| Desarrollo/pruebas | PostgreSQL 18.6 local (`nucleo_dev`/`nucleo_test`)                     | `uuidv7()` nativa                                                                                                                     |
| Extensiones        | `citext`, `pg_trgm`, `unaccent` (esquema `public`)                     | Recreadas por la migración inicial; en un reinicio remoto el SQL previo debe crearlas (solo postgres puede)                           |
| Aislamiento        | RLS `ENABLE` + `FORCE` con política `aislamiento` por `app.empresa_id` | El dueño de la tabla NO escapa del RLS forzado; los scripts fijan el contexto con `set_config`                                        |
| Fechas             | Sesiones `TimeZone=UTC`                                                | El adaptador envía fechas UTC sin zona; el CHECK `auth_token_fechas_check` se rompe si la sesión hereda la zona del sistema operativo |

## Infraestructura de producción

| Componente                     | Puntos clave                                                                                                                                                                                                                                                            |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dokploy (servidor Ubuntu)      | Deploy por Dockerfile multi-etapa (raíz): corepack, cachés BuildKit de pnpm, `pnpm deploy --legacy --prod`, tini, healthcheck a `/api/v1/health`; `ARG NU_REVISION` reporta la revisión en health y arranque                                                            |
| Cloudflare                     | Pages para la app + Worker/proxy que atiende `/api/v1/*` en el mismo origen; `api.y-labs.site` vía Tunnel/Zero Trust                                                                                                                                                    |
| Supavisor (pooler de Supabase) | **Transacción (6543)**: uso diario de la API; rechaza parámetros de arranque; statement único por transacción. **Sesión (5432)**: migraciones (`prisma migrate deploy`) y scripts DDL. Directo (`db.<ref>`:5432) requiere IPv6                                          |
| Roles de Supabase              | `nucleo_app` (API, solo su esquema y tablas concedidas) y `nucleo_migrator` (dueño de tablas y de `public`). Creación obligatoria antes de desplegar; `ALTER ROLE ... SET timezone TO 'UTC'` incluido; el reinicio remoto los crea con `--clave-app`/`--clave-migrador` |
| Correo/notificaciones          | SMTP externo (`SMTP_URL`), FCM opcional, VAPID                                                                                                                                                                                                                          |

## Invariantes de operación (no negociables)

1. **Nunca `options` (ni parámetros de arranque) en la conexión**: Supavisor en modo transacción los rechaza y derriba todas las consultas (P2039).
2. **UTC por transacción**: `fijarSesionUtc(db)` como primera instrucción; el adaptador envía fechas UTC sin zona.
3. **Roles antes de desplegar**: sin `nucleo_app`/`nucleo_migrator` no hay autenticación posible (ver SQL en `infra/README.md`).
4. **Migraciones por el pooler de sesión (5432)**, nunca por el de transacción (el CLI de Prisma se cuelga).
5. **Migrador con `GRANT CREATE ON DATABASE`**: `CREATE SCHEMA IF NOT EXISTS` lo exige incluso en PG 17.
6. **`DOCUMENTOS_BORRADOR=1`** solo para la demo; los documentos legales siguen marcados como borrador y exigen revisión de un abogado para operar.
7. **Idempotencia y RLS no se debilitan**: `operacion_sync`, copias históricas, políticas `aislamiento`.
8. **El health reporta la revisión**: `GET /api/v1/health` → `{"estado":"ok","revision":"<commit>",...}`; cualquier 500 registra `causa.codigoBase` (código PostgreSQL original).
