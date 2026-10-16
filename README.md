# Núcleo

CRM, ventas, cobranza e inventario para micro y pequeñas empresas de México.
El proyecto está en construcción. La API básica ya arranca; la interfaz sigue pendiente.

## Requisitos

- Node.js 22.20 o posterior compatible (22 LTS o 24 LTS).
- pnpm 11.25.0, Git e Ionic CLI.
- PostgreSQL 18 local para desarrollo, sin Docker.

## Preparación

Ejecuta `pnpm install`. Consulta `docs/promp.md` y `docs/PROGRESO.md`
para conocer el alcance, el estado real y el punto de retoma.

## Base de datos local

1. Copia `.env.example` a `.env` si todavía no existe.
2. Configura `DATABASE_ADMIN_URL` con el usuario administrador del PostgreSQL local
   en el puerto 5432. La URL administrativa se usa únicamente para preparación.
3. Ejecuta `pnpm db:setup`. Crea `nucleo_dev` y `nucleo_test`, los roles
   `nucleo_migrator` y `nucleo_app`, las extensiones y sus permisos.
   Las contraseñas de los roles se generan y guardan en `.env` sin mostrarse.
4. Ejecuta `pnpm db:check` y `pnpm check:env`.

Puedes repetir la preparación sin borrar datos ni cambiar las contraseñas existentes.
Conserva `.env` mientras existan esos roles. Una configuración incompatible se rechaza;
no se recupera mediante cambios automáticos de contraseña o de dueño de bases existentes.
La API usará `DATABASE_URL` (rol sin privilegios administrativos); las migraciones
usarán `DATABASE_MIGRATION_URL`. Las pruebas usan las mismas credenciales en `nucleo_test`.

## API en desarrollo

- `pnpm dev:api`: compila el paquete compartido y arranca la API con recompilación de TypeScript.
- `GET http://127.0.0.1:3000/api/v1/health`: devuelve el estado del proceso, sin consultar la base.
- `pnpm --filter api test`: ejecuta Jest y las pruebas HTTP con Supertest.
- `pnpm worker:api`: compila e inicializa el contexto de trabajos sin servidor HTTP.

La configuración se valida con Zod. En desarrollo se lee el `.env` de la raíz;
en pruebas y producción solo se usan variables del proceso. `PORT` vale `3000` por
omisión, `HOST` usa `127.0.0.1` en desarrollo y `0.0.0.0` en producción. `APP_ORIGIN`
debe ser un origen HTTP o HTTPS, sin ruta ni credenciales. Los errores de configuración
no incluyen valores recibidos. Esta etapa todavía no requiere secretos de autenticación.

El worker aún no tiene consumidores de colas (T7.2); inicializa sus proveedores y termina
al no haber trabajos o conexiones activos. El endpoint health comprueba que el proceso
HTTP responde; la disponibilidad de PostgreSQL se incorporará al integrar el acceso a datos.
La seguridad HTTP, Swagger, registros y Problem Details se completan en T1.2b.

## Estructura

- `apps/app`: Ionic y Angular, PWA y Android.
- `apps/api`: API NestJS y worker.
- `packages/shared`: esquemas y reglas de negocio compartidas.
- `infra`: plantillas de despliegue, sin despliegue automático.
- `scripts`: herramientas portables escritas en Node.js.
- `e2e`: pruebas de extremo a extremo.
- `docs`: instrucciones, decisiones y progreso por tarea.

## Control de versiones

Solo se crean commits locales en `main`. El usuario publica el repositorio.
Nunca agregues `.env`, respaldos, llaves de firma ni datos reales a Git.

## Calidad

- `pnpm lint`: ESLint y comprobación de formato con Prettier.
- `pnpm typecheck`: tipado estricto de scripts y paquetes.
- `pnpm test`: pruebas de herramientas y paquetes disponibles.
- `pnpm check:emoji`: verifica que el repositorio no contenga emojis.
- `pnpm format`: aplica formato; conserva las copias literales del prompt.
- `pnpm check:env`: versiones y conexión a PostgreSQL, sin imprimir credenciales.
- `pnpm build`: compila los paquetes disponibles (a partir de T1.1).

El pre-commit ejecuta `lint-staged` sobre los archivos preparados para el commit.
`pnpm install` instala ese hook. No sustituye las comprobaciones completas anteriores.

## Integración continua

GitHub Actions comprueba instalación reproducible, PostgreSQL 18, ausencia de emojis,
lint, tipos, pruebas y compilación. Usa datos sintéticos y una base de servicio efímera.
Las migraciones y pruebas de producto se incorporan conforme se implementan sus tareas.
Las plantillas de despliegue permanecen deshabilitadas y no publican este repositorio.
Configura los responsables reales en `.github/CODEOWNERS` cuando lo subas a GitHub.
