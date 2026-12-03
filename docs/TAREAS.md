### 15. Lista de tareas

Orden autorizado el 21 oct 2026: el lote detallado en PROGRESO.md prioriza las
vistas y API de cotizaciones; h-l integran los componentes y T6.5m concentra las
nuevas pruebas integrales, capturas y accesibilidad. T6.1d se divide en d1
(enviar, aceptar y rechazar) y d2 (worker de vencimiento). Las fichas principales
conservan sus entregables pendientes: PDF, conversión y sincronización.

Cada ficha indica los entregables y el “Hecho cuando”. Si una tarea depende de algo que no existe todavía, haz primero lo que falte y anótalo en `docs/PROGRESO.md`. Esta lista se guarda tal cual en `docs/TAREAS.md`.

**Fase 0. Preparación y repositorio**

**T0.1 Crear el repositorio.** Entregables: `git init -b main`; `package.json` raíz privado con `packageManager` (versión de pnpm) y `engines`; `pnpm-workspace.yaml` (`apps/*`, `packages/*`); `.npmrc` con `save-exact=true`; `.gitignore` (node\_modules, dist, .env, .angular, www, builds de Android, tmp); `.gitattributes` (`* text=auto eol=lf`); `.editorconfig`; `tsconfig.base.json` estricto; carpetas de la sección 13 con `.gitkeep`; `README.md` inicial. Hecho cuando: `pnpm install` corre sin errores y el primer commit `chore(repo): estructura inicial [T0.1]` deja `git status` limpio.

**T0.2 Persistir este prompt.** Entregables: `AGENTS.md` con las secciones 0 a 8 y 10 a 14 copiadas literalmente; `CLAUDE.md` con una sola línea `@AGENTS.md`; `docs/MODELO_DATOS.md` (sección 9); `docs/TAREAS.md` (sección 15); `docs/PROGRESO.md` (sección 16, con T0.1 HECHA y T0.2 EN CURSO); `docs/DECISIONES.md` con encabezado y plantilla (fecha, decisión, motivo, alternativa). Si existe `docs/PROMPT_MAESTRO.md`, divídelo con un script de Node en lugar de reescribirlo. Hecho cuando: los seis archivos existen y `AGENTS.md` indica leer `docs/PROGRESO.md` al empezar.

**T0.3 Verificar el entorno.** Entregables: `scripts/check-env.mjs` que imprime versiones (Node, pnpm, Git, Ionic CLI), sistema operativo y, si hay `DATABASE_ADMIN_URL`, prueba la conexión a PostgreSQL mostrando solo la versión del servidor; registra el resultado en `docs/DECISIONES.md`. Hecho cuando: `pnpm check:env` funciona y sabes qué falta (por ejemplo la contraseña de `postgres`); si falta, T0.5 queda BLOQUEADA con instrucciones para el usuario y sigues con T0.4.

**T0.4 Calidad de código.** Entregables: ESLint (configuración plana) con `typescript-eslint` y reglas de Angular donde apliquen; Prettier; `lint-staged` en el pre-commit (solo archivos tocados); scripts raíz `lint`, `typecheck`, `test` y `build`; y `scripts/check-no-emoji.mjs` con el script `check:emoji`, que recorre `apps`, `packages`, `docs`, `scripts` e `infra` (menos `node_modules`, `dist` y `capturas`) y falla si encuentra emojis: caracteres con `\p{Emoji_Presentation}`, cualquier carácter seguido de U+FE0F o los rangos U+1F000 a U+1FAFF y U+2600 a U+27BF (se permiten flechas y símbolos tipográficos como ©, ®, ™ y →). Hecho cuando: `pnpm lint`, `pnpm typecheck` y `pnpm check:emoji` pasan, y una prueba del script falla si se le da un archivo con un emoji.

**T0.5 Base de datos local.** Entregables: `scripts/db-setup.mjs` (con la librería `pg` y `DATABASE_ADMIN_URL`) que crea los roles `nucleo_migrator` y `nucleo_app` (contraseñas aleatorias escritas en `.env`, nunca en consola), las bases `nucleo_dev` y `nucleo_test` (dueño `nucleo_migrator`), las extensiones `citext`, `pg_trgm` y `unaccent`, y los privilegios por omisión de `nucleo_app`; debe ser idempotente. `scripts/db-check.mjs` verifica conexión con ambos roles y que exista `uuidv7()`. `.env.example` completo (sección 13) y `.env` local generado a partir de él. Hecho cuando: `pnpm db:setup` dos veces seguidas no falla y `pnpm db:check` responde OK con PostgreSQL 18, o queda BLOQUEADA por falta de credenciales.

**T0.6 CI y plantillas de GitHub.** Entregables: `.github/workflows/ci.yml` (pnpm con caché, servicio `postgres:18`, pasos: instalar con `--frozen-lockfile`, `check:emoji`, lint, typecheck, pruebas y build); `deploy-staging.yml` y `deploy-prod.yml` como plantillas deshabilitadas (solo `workflow_dispatch`) y comentadas; `pull_request_template.md` con la lista de la sección 14; `dependabot.yml`; `CODEOWNERS` con instrucciones. Hecho cuando: los YAML son válidos (verifícalos con un validador de YAML o `actionlint` si está disponible).

**T0.7 Plantillas de infraestructura.** Entregables: `infra/docker-compose.yml` (caddy, api, worker y db con `postgres:18`, sin puertos de base expuestos), `infra/Caddyfile`, `apps/api/Dockerfile` (multietapa, usuario sin privilegios), `infra/.env.production.example`, `infra/backup/backup.sh` (pg\_dump y restic con variables de entorno; solo corre en el VPS), `infra/backup/RESTORE.md` e `infra/README.md` con los pasos para preparar un VPS (usuario sin root, llaves SSH, firewall, fail2ban, actualizaciones automáticas, Docker, dominio y HTTPS). No despliegues nada. Hecho cuando: `docker compose config` valida el archivo (si Docker no está instalado, revisa la sintaxis a mano y anótalo).

**Fase 1. Paquete compartido y base del API**

**T1.1 Paquete compartido.** Entregables: `packages/shared` (TypeScript, build con `tsup` o `tsc`) con constantes (permisos, capacidades, límites y enumeraciones del modelo), esquemas Zod de las entidades y de las entradas de la API, utilidades de dinero con `decimal.js`, **cálculo de partidas y totales** (sección 8), normalización de teléfonos a E.164 con `libphonenumber-js` (México, `+52`), validación de RFC, generación del enlace `wa.me`, formato de folios y generación de UUID v7 con `uuid`. Hecho cuando: `pnpm --filter shared test` pasa con casos de IVA 16 %, 8 %, 0 % y exento, descuentos, precio con y sin IVA incluido y redondeos de centavos.

**T1.2 Base del API.** Entregables: aplicación NestJS en `apps/api` con configuración validada con Zod (`@nestjs/config`), logs con `nestjs-pino` sin datos personales, filtro global de errores en formato Problem Details, prefijo `/api/v1`, `GET /health`, Swagger en `/api/docs` solo en desarrollo, `helmet`, CORS con lista de orígenes, `@nestjs/throttler` y un modo `worker` (`src/worker.ts`) sin servidor HTTP. Hecho cuando: `pnpm dev:api` arranca, `GET /api/v1/health` responde 200 y hay una prueba con supertest de ese endpoint.

**T1.3 Esquema y migración inicial.** Entregables: Prisma configurado (con `@prisma/adapter-pg`; `DATABASE_MIGRATION_URL` para migrar y `DATABASE_URL` en la app); esquema de los grupos A y B de la sección 9 más `archivo`; migración inicial con las extensiones, el trigger genérico de `actualizado_en` y `version`, y la función `f_unaccent`; y la siembra `pnpm db:seed` (roles, permisos, capacidades, planes y límites, unidades, impuestos y métodos de pago). Hecho cuando: `pnpm db:migrate` y `pnpm db:seed` corren en `nucleo_dev` y en `nucleo_test`, y una consulta muestra los 4 planes con sus límites. A partir de aquí, cada tarea crea la migración de las tablas que necesita (siempre con RLS, trigger e índices); no crees tablas por adelantado.

**T1.4 RLS y contexto de empresa.** Entregables: función SQL `habilitar_rls(tabla)` aplicada a las tablas (E) existentes; privilegios de `nucleo_app` sin `BYPASSRLS`; `TenantContext` con `nestjs-cls` y un interceptor que abre la transacción por petición y ejecuta `set_config('app.empresa_id', ..., true)`; utilidades de prueba para crear dos empresas. Hecho cuando: una prueba de integración demuestra que con la empresa A fijada no se ve ni se escribe una fila de la empresa B (SELECT, UPDATE, DELETE e INSERT con `empresa_id` ajeno), que sin empresa fijada no se ve ninguna fila y que `nucleo_app` no tiene `BYPASSRLS`.

**T1.5 Autenticación.** Entregables: lo descrito en 7.2: registro (empresa, usuario dueño, membresía, suscripción Gratis, almacén principal, series de folio, etapas de pipeline, plantillas de mensaje y aceptación de términos y aviso), inicio de sesión, _refresh_ rotatorio con detección de reuso, cerrar sesión (una o todas), verificación de correo, olvidé y restablecer contraseña, bloqueo por intentos, interfaz `Mailer` con adaptador de consola, `GET /me`, cookie `HttpOnly` para web y _refresh_ en el cuerpo para nativo. Hecho cuando: pruebas de integración cubren registro, inicio de sesión, refresh, reuso de un refresh viejo (revoca la familia), bloqueo por intentos y restablecimiento, y ninguna respuesta expone hashes ni tokens fuera de los previstos.

**T1.6 Autorización, capacidades y límites.** Entregables: guardias `JwtAuthGuard`, `TenantGuard` (membresía activa), `PermisosGuard` con `@Permisos` y `CapacidadGuard` con `@RequiereCapacidad`; servicio de límites con conteo transaccional (`@CuentaContra('clientes')`); servicio de derechos vigentes y `GET /empresa/suscripcion`. Hecho cuando: pruebas recorren la matriz de 7.3 para los 4 roles en endpoints de ejemplo y verifican `CAPACIDAD_NO_DISPONIBLE` y `LIMITE_DEL_PLAN` (plan Gratis con 30 clientes).

**T1.7 Usuarios e invitaciones.** Entregables: `GET /usuarios`, `PATCH /usuarios/{id}` (rol y estado), `POST /invitaciones`, aceptar invitación (crea o vincula al usuario), regla del rol Contador según la capacidad y límite de usuarios del plan, correos vía `Mailer`. Hecho cuando: pruebas cubren invitar, aceptar, cambiar rol, suspender y el límite de usuarios del plan Gratis.

**T1.8 Bitácora de auditoría.** Entregables: `REVOKE UPDATE, DELETE` sobre `bitacora_auditoria` para `nucleo_app`; interceptor que registra accesos y cambios relevantes (sin secretos; IP truncada); `GET /bitacora` con permisos. Hecho cuando: una prueba confirma que `nucleo_app` no puede actualizar ni borrar la bitácora y que un cambio de rol queda registrado.

**T1.8d Contratos OpenAPI únicos.** Corrección detectada al probar la app contra el API de desarrollo: los DTO locales de listas comparten nombre y colisionan en Swagger. Entregables: nombres únicos por dominio y comprobación del documento completo de desarrollo. Hecho cuando: usuarios y bitácora referencian esquemas distintos con sus campos correctos y el arranque no avisa DTO duplicados.

**Fase 2. App y sistema de diseño**

**T2.1 Crear la app.** Entregables: `apps/app` creada con `ionic start` (Angular, componentes standalone, Capacitor) dentro del monorepo, versiones fijas, `provideIonicAngular({ mode: 'md' })`, `proxy.conf.json` hacia el API, locale `es-MX` registrado, estructura `core/`, `data/`, `shared/` y `features/` con rutas de carga diferida y páginas vacías; Tailwind (sin `preflight`, CSS plano), Fontsource, Ionicons y Angular CDK instalados. Hecho cuando: `pnpm dev:app` abre en el navegador, `pnpm --filter app build` compila y `pnpm lint` pasa.

**T2.2 Tokens y paletas.** Entregables: `src/theme/tokens.css` con los tokens de 6.2 (claro y oscuro), el mapeo a variables de Ionic, la paleta oscura de Ionic por clase, tipografía y escalas de 6.3, la integración con Tailwind (valores tomados de los tokens) y una prueba unitaria que calcula los contrastes AA de los pares de tokens en ambos temas. Hecho cuando: la prueba de contraste pasa y no queda ningún color hexadecimal fuera de `tokens.css`.

**T2.3 Tema claro, oscuro y sistema.** Entregables: servicio de tema con tres modos (Sistema, Claro y Oscuro), preferencia persistente, script en línea que evita el parpadeo, actualización de `theme-color` y selector en Ajustes. Hecho cuando: una prueba de Playwright cambia el modo, recarga y confirma que se conserva y que `<html>` tiene o no la clase `ion-palette-dark`.

**T2.4 Navegación, layout e iconos.** Entregables: layout con barra inferior en móvil y `ion-split-pane` desde 992 px, guardias de ruta, registro de iconos con `addIcons` (solo outline de Ionicons), franja de sin conexión, la página `/dev/estilos` (solo desarrollo) y los componentes base `nu-importe`, `nu-estado-etiqueta`, `nu-avatar-iniciales`, `nu-vacio` y `nu-esqueleto-lista`. Hecho cuando: las capturas en claro y oscuro de los tres tamaños están en `docs/capturas/T2.4/` y cumplen la lista negra de 6.5.

**T2.5 Cliente HTTP y sesión.** Entregables: `ApiClient` con interceptores (token en memoria, renovación transparente, `X-App-Version`, traducción de Problem Details a mensajes), `SessionService` (cookie en web y almacén seguro en nativo mediante un plugin de Capacitor compatible con la versión instalada), estado de red, avisos (_toasts_) y manejo central de errores. Hecho cuando: pruebas unitarias cubren la renovación del token y el manejo de 401, 403, 409 y 426.

**T2.1c Corregir origen de desarrollo.** Incidencia priorizada por el usuario antes de T7.1q: `dev:app` anuncia 127.0.0.1 pero APP_ORIGIN espera localhost, lo que impide renovar y cerrar sesión. Entregables: arranque canónico coherente, regresión con el servidor Angular y proxy reales, instrucciones y retoma. Hecho cuando: login, recarga/renovación y cierre funcionan desde la dirección anunciada, los orígenes ajenos siguen rechazados, controles en verde y ambos servicios de desarrollo quedan ejecutándose para el usuario.

**T2.1d Corregir carga diferida de datos en desarrollo.** Completada en d1/d2 y confirmada por el usuario. Incidencia posterior a T2.1c: Vite conservaba una copia de shared sin exports recientes; el módulo DatosSesion fallaba con SyntaxError y bloqueaba login antes de revisar pendientes. Se dividió antes de ampliar la regresión y sus capturas:

- **T2.1d1:** excluir shared y sus dependencias de ejecución de prebundle, comprobar apertura antes de compartir la base, reabrir conexiones sin descartar cola y clasificar errores locales sin datos privados. Hecho cuando: carga de módulos y guardia funcionan con la caché previa, se conservan pendientes y pruebas unitarias/controles pasan.
- **T2.1d2:** ampliar E2E del servidor Angular con recuperación y seis capturas, verificar sesión y dejar procesos persistentes; después cerrar README, decisiones y retoma. Hecho cuando: login/recarga/cierre y reintento sin borrar datos están cubiertos con Angular/API reales, las capturas están revisadas y los controles pasan. El refresh sin cookie conserva 401.

**T2.6 Pantallas de acceso.** Entregables: registro (con aceptación de términos y aviso), inicio de sesión, verificar correo, olvidé y restablecer contraseña, con validación de los esquemas compartidos, accesibles y en ambos temas. Hecho cuando: una prueba E2E registra una empresa, inicia sesión y cierra sesión contra el API real en `nucleo_test`.

**T2.7 PWA.** Entregables: `manifest.webmanifest`, iconos generados del monograma con un script, `@angular/service-worker` con `ngsw-config.json` (solo estructura y recursos estáticos), registro solo en web, tarjeta de instalación (Android e iPhone), aviso de versión nueva, `apple-touch-icon` y el script `pnpm preview:pwa`. Hecho cuando: Lighthouse (o `lighthouse-ci`) reporta la app como instalable y abre sin conexión después de la primera visita.

**T2.8 Ajustes.** Entregables: pantalla de Ajustes con perfil, tema, tamaño de texto, modo ahorro de datos, uso de datos del mes (contador local), enlaces de privacidad y cerrar sesión. Hecho cuando: las preferencias persisten y el tamaño de texto cambia la escala en toda la app.

**T2.9 Vista de escritorio.** Agregada por solicitud del usuario; se ejecuta después de T2.8 y antes de la fase 3. Entregables: adaptar las pantallas existentes de Acceso, Más y Ajustes para aprovechar el espacio desde 992 px; reutilizar el menú lateral de T2.4; organizar títulos, acciones y formularios con anchos legibles y columnas cuando ayuden; definir y mostrar en `/dev/estilos` el patrón de tabla semántica para escritorio y lista para móvil, reutilizando la tabla existente. Las tablas llevan cabecera fija, orden por columna, filas de al menos 44 px e importes alineados a la derecha. La misma app conserva rutas, sesión, permisos y datos al cambiar de ancho. Las tareas posteriores de clientes, productos, CRM, ventas, cobranza, inventario y panel deben aplicar estos patrones al incorporar sus datos y funciones, sin adelantar módulos pendientes. Hecho cuando: Playwright comprueba navegación con teclado, foco visible, cambio entre menú lateral y barra móvil y ausencia de desbordamiento de página; se generan y revisan capturas en claro y oscuro a 375x812, 768x1024, 1280x800 y 1440x900 en `docs/capturas/T2.9/`, sin pérdida de contenido ni controles inaccesibles con texto Normal o Grande. T9.3 mantiene la revisión final de todas las pantallas.

**Fase 3. Datos locales y sincronización**

**T3.1 Dexie y repositorios.** Entregables: esquema Dexie con las tablas locales de las entidades sincronizables más `outbox` y `meta`; repositorios con lectura reactiva a signals y escritura que actualiza la base local y encola la operación; migraciones de versión del esquema local. Hecho cuando: pruebas unitarias (con `fake-indexeddb`) cubren crear, editar y borrar con su cola.

**T3.2 API de sincronización.** Entregables: `GET /sync/bootstrap`, `POST /sync/push` y `GET /sync/pull` según la sección 11, con un registro de manejadores por entidad (el de `cliente` como primer ejemplo; cada fase posterior agrega los suyos), idempotencia con `operacion_sync`, asignación de folios y versiones, rechazo por permiso, capacidad o límite, y el 426. Hecho cuando: pruebas de integración cubren una operación repetida (misma respuesta), un conflicto de versión, un límite de plan rechazado y la paginación del pull.

**T3.3 Motor de sincronización.** Entregables: servicio que ejecuta push y pull con los disparadores de la sección 11, lotes de 50, reintentos con espera creciente, estados visibles (pendiente, sincronizando y error), bandeja “Pendientes por revisar”, borrado de datos locales al revocar la sesión y contador de bytes. Hecho cuando: una prueba E2E crea un cliente sin conexión, reconecta y confirma que aparece en el servidor sin duplicados.

**T3.3e Continuidad de la sincronización web.** La descarga sigue mientras la pestaña oculta pueda ejecutar código. Hecho cuando Chromium conserva las páginas confirmadas al cerrar y reabrir, un error HTTP 500 reintenta la página pendiente y un cursor rechazado por la API sigue activando la renovación de las lecturas autorizadas.

**T3.3f Paginación eficiente de documentos.** Agrupar las lecturas de cotizaciones, pedidos, notas de venta y pagos para bootstrap y pull. Hecho cuando el costo en consultas por tipo de documento se mantiene por página, y pasan las pruebas de permisos, privacidad, concurrencia y cursores.

**T3.3g Capacidad de sincronización.** Medir latencia y errores con usuarios concurrentes y datos sintéticos. Hecho cuando se pueda repetir la prueba y se documenten la carga probada, sus resultados y el procedimiento para medir el entorno desplegado.

**T3.3h Avance de descarga.** Mostrar el porcentaje de la descarga y el conteo de paquetes confirmados y pendientes, indicando cuándo el total es un cálculo aproximado. Hecho cuando vuelve a mostrar el avance desde el cursor guardado, un reintento no duplica paquetes y el 100 % solo se muestra con la descarga confirmada.

**T3.4 Pruebas de caos de sincronización.** Entregables: pruebas automáticas de corte de red a mitad de un push, doble envío, reloj desfasado y dos dispositivos editando el mismo cliente. Hecho cuando: ninguna prueba produce duplicados ni pierde operaciones, y los resultados quedan descritos en `docs/DECISIONES.md`.

**Fase 4. Catálogo y clientes (la base única)**

**T4.1 API de catálogo e inventario base.** Entregables: migración de las tablas del grupo D; módulos `productos`, `categorias`, unidades, impuestos y `almacenes` (CRUD con permisos, `@CuentaContra('productos')`, búsqueda por parecido sin acentos, paginación por cursor y borrado lógico); imagen de producto comprimida en el servidor con `sharp` mediante `StorageService` de disco; `InventarioService` con `registrarMovimiento` idempotente que actualiza `existencia` (sin endpoints todavía); manejadores de sincronización de estas entidades. Hecho cuando: pruebas cubren CRUD, permisos por rol, límite de 30 productos del plan Gratis, RLS y que buscar “jose” encuentra “José”.

**T4.2 API de clientes.** Entregables: migración de `cliente`, `contacto`, `direccion`, `etiqueta` y `cliente_etiqueta`; módulo `clientes` con contactos, direcciones y etiquetas; búsqueda; filtros por responsable y ciclo; normalización del WhatsApp a E.164; `acepta_contacto`; alcance propios o todos para el vendedor; `DELETE` lógico; manejadores de sincronización. Hecho cuando: pruebas cubren CRUD, alcance por rol, límite de 30 clientes del plan Gratis y la sincronización de un cliente creado con `op_id`.

Nota de ejecución T3.2b: la tabla `cliente` se adelanta para el primer manejador de
sincronización, en la migración `202610170001_sync_persistencia`. T4.2 debe
reutilizarla y completar el resto de esta ficha. La justificación está en
`docs/DECISIONES.md`; no se marca T4.2 como terminada por este adelanto.

**T4.3 Importación de CSV y Excel.** Entregables: migración de `importacion` e `importacion_error`; `POST /importaciones` (subida con límite de tamaño y tipo real), procesamiento en el worker con `papaparse` y `exceljs`, mapeo de columnas, vista previa, validación por fila con los esquemas compartidos, errores por fila, aplicación en lotes respetando los límites del plan y plantillas CSV descargables de clientes y productos; la función `importar_excel` controla el acceso. Hecho cuando: una prueba importa 200 filas con 10 errores y verifica el reporte, la aplicación y el rechazo por límite del plan.

**T4.4 UI de clientes.** Entregables: lista (búsqueda, filtros, avatar de iniciales y saldo), detalle con pestañas (Resumen, Contactos, Notas, Documentos y Saldo), formulario de alta y edición con validación y teclado correcto, acciones rápidas (llamar con `tel:` y WhatsApp con `wa.me`), con lectura y escritura sin conexión y estados vacíos y de carga. Hecho cuando: una prueba E2E crea, edita y busca clientes con y sin conexión y hay capturas en `docs/capturas/T4.4/`.

**T4.5 UI de productos.** Entregables: lista, formulario (precio, IVA incluido, costo, unidad, impuesto, control de inventario, stock mínimo e imagen comprimida en el dispositivo), categorías y lectura sin conexión. Hecho cuando: una prueba E2E da de alta un producto con imagen y hay capturas.

**T4.6 UI de importación.** Entregables: asistente de 3 pasos (elegir archivo, revisar mapeo y vista previa con errores, aplicar), descarga de plantilla y resultado con conteos. Hecho cuando: una prueba E2E importa un CSV y hay capturas.

**Fase 5. CRM**

**T5.1 API del CRM.** Entregables: migración de `nota`, `tarea`, `actividad`, `pipeline_etapa`, `oportunidad` y `plantilla_mensaje`; endpoints de notas, tareas (`?mias=true&vence=hoy`), línea de tiempo (con eventos automáticos de cambio de etapa y de documentos), etapas, oportunidades (`mover`) y plantillas con `render`; manejadores de sincronización; la función `crm_avanzado` controla oportunidades, tareas con recordatorio y plantillas. Hecho cuando: pruebas cubren permisos por rol, capacidad (el plan Gratis no tiene oportunidades), alcance de propios y sincronización.

**T5.2 UI del CRM.** Entregables: notas y línea de tiempo en el cliente; tareas (Hoy, Vencidas y Mías) con recordatorio; oportunidades (lista agrupada por etapa y, si hay tiempo, tablero); botón de WhatsApp con selector de plantilla que registra una actividad; bloqueo amable por plan. Hecho cuando: una prueba E2E crea nota, tarea y oportunidad y mueve la etapa, y hay capturas.

**T5.3 CRM sin conexión.** Entregables: operaciones de la app para notas, tareas, oportunidades y etiquetas, con pruebas sin conexión y reconexión. Hecho cuando: una prueba E2E crea una nota y una tarea sin conexión, reconecta y las ve sin duplicados.

**Fase 6. Ventas**

**T6.1 API de cotizaciones y folios.** Entregables: migración de `serie_folio`, `cotizacion` y `cotizacion_partida`; asignación transaccional de folios; módulo `cotizaciones` (borradores con partidas, cálculo en el servidor con `packages/shared`, `enviar`, `aceptar`, `rechazar` y `convertir`); trabajo diario que marca `vencida`; manejador de sincronización (el folio local se reemplaza por el oficial). Hecho cuando: pruebas cubren que el cálculo coincide con `shared`, folios consecutivos con 20 peticiones simultáneas (sin saltos ni duplicados), estados válidos y límites del plan.

**T6.2 PDF de cotización.** Entregables: plantilla de pdfmake en `packages/shared` (logo o monograma, datos de la empresa y del cliente, partidas, impuestos, totales, condiciones, vigencia y folio; fondo blanco y sin emojis), `GET /cotizaciones/{id}/pdf` generado en el servidor y generación local en la app para borradores sin conexión; la función `cotizacion_pdf` controla el acceso. Hecho cuando: se genera un PDF de ejemplo, hay una captura de su primera página en `docs/capturas/T6.2/` y las cifras coinciden con el cálculo.

**T6.3 API de pedidos.** Entregables: migración de `pedido` y `pedido_partida`; módulo `pedidos` (crear desde una cotización o directo, confirmar, surtir parcial con `cantidad_surtida`, cancelar y convertir a nota); sincronización. Hecho cuando: pruebas cubren las conversiones sin recaptura, el surtido parcial y los estados.

**T6.4 API de notas de venta.** Entregables: migración de `nota_venta` y `nota_venta_partida`; módulo `notas-venta` (borrador, emitir y cancelar); al emitir, salidas de inventario con `InventarioService` (clave de idempotencia `nv:<partida_id>`); condición contado o crédito con vencimiento; copia del costo; PDF; sincronización; `Idempotency-Key` al emitir. Hecho cuando: pruebas cubren emitir una sola vez aunque se repita la petición, cancelar con reversos de inventario y el vencimiento calculado.

**T6.5 UI de cotizaciones.** Entregables: lista y detalle; editor de partidas (buscar producto, cantidad, precio, descuento e IVA con totales en vivo usando `shared`); vista previa del PDF; compartir (Web Share con archivo en celular y descarga en escritorio) y botón de WhatsApp; conversión a pedido o a nota en un toque; borradores sin conexión con folio local. Hecho cuando: una prueba E2E cubre cotizar, generar el PDF y convertir, con y sin conexión, y hay capturas.

**T6.6 UI de pedidos y notas de venta.** Entregables: listas y detalle, surtir parcial, emitir nota con confirmación, cancelar con motivo, condiciones de pago, saldo visible y PDF. Hecho cuando: una prueba E2E cubre de pedido a nota y la cancelación, y hay capturas.

**Fase 7. Cobranza e inventario**

**T7.1q Consulta sincronizada de pagos, cinco entregas.** Desglose registrado antes de ampliar el trabajo, con prioridad de vistas: q1 contrato estricto de copia; q2 bootstrap autorizado y ventana de recibos; q3 pull, cancelaciones y retiros por privacidad/fecha; q4 descarga atómica y lectura reactiva local; q5 lista y detalle conectados al dispositivo, regresión E2E y seis capturas. Hecho cuando: las aplicaciones históricas e importes se conservan sin claves internas, se respetan empresa/rol/cliente/plan, los retiros prevalecen sobre páginas antiguas y las vistas se consultan sin red. Las pruebas preceden al cierre documental. La continuación q6a-f terminó el registro y la cancelación mediante push y cerró T7.1q; T7.6 conserva su captura sin conexión.

**T7.1 API de pagos y saldos.** Entregables: migración de `pago` y `pago_aplicacion`; módulo `pagos` (registrar con aplicaciones, abonos parciales, un pago para varias notas, saldo a favor y cancelación); recálculo transaccional de `total_pagado`, `saldo`, `estatus_cobro` y `cliente.saldo_cache`; `GET /clientes/{id}/estado-de-cuenta` (JSON y PDF); `cobranza/resumen` y `cobranza/vencidas`; `Idempotency-Key`; sincronización de pagos; trabajo nocturno que verifica saldos. Hecho cuando: pruebas cubren un abono parcial, un pago para 3 notas, un pago mayor (saldo a favor), la cancelación de un pago y que el trabajo nocturno detecta una diferencia forzada.

**T7.2 Recordatorios de cobro.** Entregables: migración de `recordatorio_cobro` y `config_cobranza`; `GET` y `PUT /cobranza/configuracion`; trabajo diario con pg-boss por empresa y zona horaria que genera recordatorios y una `notificacion` interna con `mensaje_sugerido` desde la plantilla; `marcar-enviado`; respeto de `acepta_contacto`. Hecho cuando: pruebas con reloj simulado crean los recordatorios esperados para -3, 0, 3, 7 y 15 días, omiten clientes con oposición y no duplican al correr dos veces. Estado: HECHA mediante T7.2a-n; contratos, worker y regresión documentados en docs/COBRANZA.md.

**T7.3 UI de cobranza.** Entregables: Por cobrar (por cliente, con saldo y antigüedad), Vencidas, “Cobros de hoy” con botón de WhatsApp (mensaje sugerido), registrar pago (monto, método, referencia, comprobante opcional y aplicación sugerida a las notas más antiguas), estado de cuenta del cliente con PDF y compartir, y pagos sin conexión. Hecho cuando: una prueba E2E registra un abono y ve el saldo actualizado con y sin conexión, y hay capturas.

**T7.4 API de inventario.** Entregables: endpoints de `inventario` (existencias, alertas bajo el mínimo, movimientos con kardex por producto; entradas, salidas, ajustes y mermas con motivo; reversos); existencias negativas según la configuración; trabajo nocturno que compara `existencia` con la suma de movimientos. Hecho cuando: pruebas cubren movimientos idempotentes, ajuste, reverso, stock negativo permitido y bloqueado, y la alerta de mínimo. Estado: HECHA mediante T7.4a-o; alcance y regresión en docs/INVENTARIO.md y docs/REGRESION_INVENTARIO.md.

**T7.5 UI de inventario.** Entregables: existencias con búsqueda, alertas, kardex por producto, registrar entrada, salida y ajuste (con motivo) y estados vacíos; la sección se oculta si el plan no incluye el módulo. Hecho cuando: una prueba E2E cubre una entrada, una venta que descuenta y un ajuste, y hay capturas.

**T7.6 Notas de venta y pagos sin conexión.** Entregables: operaciones de la app y pruebas sin conexión de emitir nota y registrar pago, con los rechazos del servidor mostrados en “Pendientes por revisar”. Hecho cuando: una prueba E2E hace una venta y un cobro sin conexión, reconecta sin duplicados y con los saldos correctos.

**Fase 8. Panel, notificaciones y apps**

**T8.1 Panel.** Entregables: `GET /panel/resumen` (5 indicadores con definiciones documentadas, caché de 1 a 5 minutos por empresa y alcance por rol); UI con tarjetas de indicador (valor tabular, variación y una línea de contexto), una gráfica ligera (Chart.js con carga diferida o SVG propio) y estado sin datos; la función `panel` controla el acceso. Hecho cuando: hay pruebas de los cálculos con datos de siembra conocidos y capturas en ambos temas.

**T8.1a Inicio operativo.** Prioridad de vistas solicitada por el usuario: reemplazar el Inicio vacío por accesos a funciones existentes según permisos y plan, acciones de captura y estado real de sincronización. Hecho cuando: roles, Gratis y consulta local respetan sus accesos, enlaces funcionales, seis capturas revisadas y pruebas/controles verdes. Los cinco indicadores financieros y su API permanecen en T8.1.

**T8.5a Vista Plan y uso.** Prioridad de vistas: mostrar suscripción vigente, modo, periodos, uso y límites reales, capacidades disponibles y avisos de consulta/exportación. Hecho cuando: dueño consulta la API existente, se manejan carga/error/sin conexión y cambio de contexto, permisos y seis capturas aprobados. La administración de planes del sistema y exportación completa permanecen en T8.5.

**T1.7d Vistas de equipo e invitaciones.** Extensión de interfaz sobre la API terminada: lista y búsqueda de miembros, invitación y edición con versión de rol/estado/alcance. Hecho cuando: dueño puede administrar desde las vistas, roles ajenos se bloquean, contador respeta capacidad, límite/409 se explican, confirmaciones específicas y seis capturas/pruebas aprobadas.

**T1.7e Rol y permisos de mi cuenta.** Mostrar en Ajustes el rol y alcance de los permisos de la membresía del negocio activo. Hecho cuando un Dueño y un Vendedor invitado ven sus propios permisos y el alcance configurado para ese negocio.

**T1.7f Aceptar invitaciones desde el correo.** Conectar el enlace enviado por Núcleo a la pantalla pública de aceptación y reutilizar las reglas y documentos de la API. Hecho cuando un Vendedor abre el enlace, acepta, inicia sesión y verifica sus permisos en Ajustes en la PWA.

**T1.7g1 Entrada al negocio invitador.** Conservar el destino confirmado al aceptar y validarlo al iniciar sesión. Hecho cuando una persona con negocio propio entra como Vendedor al negocio que la invitó y ve sus permisos en Ajustes.

**T1.7g2 Cambio de negocio desde Ajustes.** Mostrar las membresías vigentes, rotar la sesión al elegir un negocio y renovar su contexto. Hecho cuando la misma persona alterna entre Dueño y Vendedor, conserva los cambios pendientes y se comprueba el aislamiento en la PWA.

**T8.2 Notificaciones.** Entregables: migración de `notificacion` y uso de `push_suscripcion`; endpoints (lista y marcar leída) y bandeja en la app; Web Push con `web-push` (claves con `pnpm vapid:generate`, suscripción desde Ajustes tras un toque del usuario y limpieza de suscripciones 404 y 410); adaptador de FCM desactivado sin credenciales; textos genéricos sin datos sensibles. Hecho cuando: una prueba de integración con un servicio de push simulado pasa y la bandeja funciona.

**T8.3 Android con Capacitor.** Entregables: `capacitor.config.ts` (`appId`, nombre y `androidScheme` en `https`), `npx cap add android`, plugins (push, share, network, preferences, almacenamiento seguro, app, status bar y splash), tema de la barra de estado, scripts `android:sync` y `android:debug`, y `apps/app/ANDROID.md` con los pasos para firmar y publicar (la llave de firma se respalda aparte). No agregues iOS. Hecho cuando: `npx cap sync android` corre sin errores y el proyecto abre en Android Studio (si no está instalado, documenta la verificación pendiente).

**T8.4 Privacidad.** Entregables: lo de la sección 12 (aviso y términos como borradores, aceptación, generador y página pública de aviso por empresa, consentimientos por cliente, bandeja y acciones ARCO, exportación de datos del cliente, bloquear y anonimizar, registro de incidentes) con la migración de sus tablas y los documentos `docs/PRIVACIDAD.md` e `docs/INCIDENTES.md`. Hecho cuando: pruebas cubren ARCO de extremo a extremo (solicitud, exportación, bloqueo y una oposición que detiene los recordatorios) y la anonimización conserva los documentos fiscales con datos mínimos.

**T8.5 Plan, uso y administración.** Entregables: pantalla Plan y uso (barras de uso, módulos disponibles y avisos amables); manejo de los estados de suscripción (gracia y vencida en solo lectura); endpoints `/admin/*` protegidos por un rol de sistema y el comando `pnpm admin:cambiar-plan <empresa> <plan>` para el MVP; migración de `exportacion` y exportación completa. Hecho cuando: pruebas de un cambio de plan que activa o desactiva módulos al instante y de bajar de plan sin borrar datos.

**T-SUS.0 Autorización del cambio manual de plan.** Separar a los operadores de Núcleo de los roles de negocio. Hecho cuando un Dueño recibe 403 al intentar cambiar el plan propio y ajeno, ambos negocios conservan su estado y un operador autorizado puede cambiar el plan con auditoría. Esta fase cubre únicamente la autorización del cambio manual.

**T-SUS.1a Regreso a Gratis e historial por API.** Aplicar los derechos de Gratis al terminar la cobertura registrada de un plan de pago. Hecho cuando el Dueño conserva consulta paginada y exportación del historial, los datos se mantienen, el cupo de Gratis se aplica y los módulos de pago rechazan escrituras.

**T-SUS.1b Historial en Plan y uso.** Mostrar el regreso a Gratis y dar al Dueño acceso a la consulta y descarga del historial. Hecho cuando pasa el recorrido con API real, descarga verificable y seis vistas con axe.

**T-SUS.2 Cupo de usuarios al volver a Gratis.** Conservar al Dueño que puede administrar el negocio, suspender a las membresías excedentes y revocar sus sesiones de esa empresa. Hecho cuando la suspensión se conserva al subir de plan y el Dueño puede reactivar las membresías desde Equipo dentro del cupo.

**T-SUS.3a Conciliación en cambios manuales.** Aplicar el mismo cupo en la API y la consola local. Hecho cuando un cambio a Gratis conserva el contrato anterior y suspende excedentes, y una subida de plan concilia primero cualquier vencimiento pendiente.

**T-SUS.3b Vigencia manual de suscripciones.** Permitir al operador registrar y renovar la cobertura y la gracia desde los puntos de entrada administrativos. Hecho cuando se validan las fechas y el regreso automático funciona con la vigencia registrada.

**T-SUS.3c Recorrido de suscripción en la PWA.** Verificar historial, exportación, suspensión y reactivación consecutivos desde la app. Cubrir los regresos a Gratis por fecha y por cambio administrativo.

**T-SUS.4 Actualizar el plan de suscripciones.** Registrar el flujo manual ya entregado, sus pruebas y las decisiones y preparativos para una futura pasarela. Hecho cuando el plan distingue el alcance verificado del propuesto y describe dónde consultar el rol en el negocio activo.

**T-SUS.5a Integrar Stripe en modo de prueba.** Verificar titular, sesión, oferta, notificaciones firmadas y eventos duplicados. Hecho cuando el alta, la renovación, la cancelación de la renovación y el regreso a Gratis pasan con PostgreSQL y un transporte de Stripe simulado.

**T-SUS.5b Integrar el checkout en Plan y uso.** Mostrar el importe, la confirmación de contraseña, el retorno y la cancelación. Hecho cuando pasan el recorrido PWA y la revisión en seis tamaños y temas.

**T-SUS.5c Verificar Checkout con Stripe.** Con un sandbox, confirmar una compra de Inicio mensual con una tarjeta de prueba y comprobar el webhook, la vigencia y la cancelación de la renovación.

**T-SUS.6a Pausar altas de Stripe.** Añadir un interruptor de servidor para detener la autorización y apertura de Checkout. Hecho cuando un intento previamente autorizado no obtiene un enlace con las altas pausadas, el webhook confirma un pago en curso y el titular puede cancelar la renovación.

**T-SUS.6b Bandeja de eventos de Stripe.** Verificar firmas y persistir identificadores mínimos de eventos admitidos. Hecho cuando los duplicados tienen una sola entrada, no se almacena el cuerpo y no hay acceso para roles ajenos.

**T-SUS.6c Procesamiento y recuperación.** Procesar la bandeja con un worker y reintentos acotados. Hecho cuando se recuperan entregas pendientes y trabajos interrumpidos y el mismo cobro se aplica una vez.

**T-SUS.6d Operación y conciliación.** Detectar intentos inciertos y eventos demorados, registrar resultados sin secretos y probar webhook, redacción y rollback. Hecho cuando hay un procedimiento verificable en sandbox para recuperar eventos y resolver un intento sin abrir otro cobro.

**T-SUS.6e Renovación fallida y recuperación.** Conservar la cobertura confirmada, fijar la gracia solo al identificar una factura vencida de la suscripción y aplicar la recuperación o el regreso a Gratis. Hecho cuando pasan reintentos, cobro tardío, avisos y pérdida de derechos.

**T-SUS.6fa Vigencia de la captura sin conexión.** Limitar nuevas capturas a 72 horas desde la última verificación o al fin conocido de la escritura, lo que ocurra primero. Hecho cuando se conserva la lectura autorizada y la cola al cruzar el límite, incluso en instalaciones anteriores.

**T-SUS.6fa2 Reanudar la cola al reconectar.** El recorrido de dos pestañas reproduce en `aa07f22` una pérdida del disparador durante la pausa de sincronización. Hecho cuando las operaciones ya capturadas salen al reconectar, sin duplicar el envío ni cancelar la espera del servidor.

**T-SUS.6fb1 Vínculo del reintento en la API.** Validar un identificador nuevo ligado a un rechazo definitivo del plan de la misma membresía, operación y empresa. Hecho cuando PostgreSQL conserva ambos resultados y la API rechaza duplicar el reemplazo o cambiar una captura monetaria.

**T-SUS.6fb2 Reintento desde la bandeja.** Revalidar los permisos y el documento, enviar el identificador nuevo para rechazos definitivos y conservar la clave de los envíos inciertos. Hecho cuando la app conserva la propuesta, muestra qué puede reenviar y pasan el recorrido y las capturas.

**T-SUS.6g Titularidad y seguridad del cobro.** Designar o transferir el titular con reautenticación, revocar autorizaciones previas y cubrir cuentas con Google. Hecho cuando cada transición queda auditada y una sesión anterior pierde acceso de cobro.

**T-SUS.6g1 Designación y transferencia en API.** Registrar la membresía titular y la aceptación del receptor, serializar con cobros y cambios de equipo, y comprobar autorización y auditoría en PostgreSQL.

**T-SUS.6g2 Confirmación para cuentas de Google.** Permitir la confirmación reciente para la identidad vinculada y probar expiración, aislamiento y repetición.

**T-SUS.6g3 Gestión de titularidad en Ajustes.** Exponer la designación y transferencia para dueños, verificar el recorrido en navegador y revisar seis capturas.

**T-SUS.6g4 Continuidad del titular y recuperación.** Priorizar al titular vigente al regresar a Gratis y preparar la recuperación auditada si pierde su membresía o queda un intento que requiere conciliación.

**T-SUS.6g4a Asiento del titular en Gratis.** Aplicar el mismo criterio de prioridad en la API y la consola. Comprobar que las sesiones del nuevo titular siguen vigentes.

**T-SUS.6g4b Recuperación asistida del titular.** Permitir a un operador autorizado recuperar la titularidad si el titular dejó de ser elegible y auditar el motivo y los actores.

**T-SUS.6g4c Conciliar intentos abandonados.** Añadir un procedimiento comprobable para cerrar intentos de prueba sin cobro y conservar los que puedan haber generado un pago.

**T-SUS.6h Reembolsos, disputas y salida comercial.** Registrar hechos por cobro, aplicar una política aprobada de revisión y cobertura, y verificar consentimiento, privacidad, facturación fiscal, operación y distribución Android antes de habilitar cobros reales.

**T-SUS.6ha Registrar reversiones confirmadas.** Asociar el reembolso total o contracargo perdido al cobro conciliado y avisar al titular. Hecho cuando los duplicados conservan un solo hecho y la vigencia del negocio se mantiene.

**T-SUS.6hb Revisar reversiones y documentar operación.** Permitir la consulta y el cierre auditado por un operador autorizado y verificar la política de cobertura manual.

**T-SUS.6hc Aprobaciones para cobros reales.** Verificar consentimiento, privacidad, facturación fiscal, operación y distribución Android con las personas responsables.

**T-SUS.8a Stripe real.** La API y el worker usan claves, eventos y ofertas de su modo. Las altas reales empiezan pausadas. Hecho cuando el modo cruzado se rechaza y un pago verificado en el simulador del modo real confirma una oferta real sin una configuración del piloto.

**T-SUS.8b Precios y oferta anual.** Actualizar el catálogo y verificar versiones, montos, compra y ahorro anual en las seis vistas requeridas.

**T-SUS.8d Stripe de prueba en el sitio de demostración.** Permitir seleccionar el sandbox de forma explícita en un servidor de producción. Hecho cuando el modo se valida en el arranque, la app muestra que el pago es simulado y la compra actualiza el plan únicamente con un evento firmado del sandbox.

**T-SUS.8e Activar la demostración en Dokploy.** Habilitar el catálogo y el webhook de prueba en el servidor. Hecho cuando el túnel devuelve 200 en salud y un pago de prueba confirmado desde la PWA pública activa el plan del negocio sintético.

**T-SUS.8f Confirmación automática tras Checkout.** Consultar el pago al regresar de Stripe y renovar la sesión al confirmarlo. Hecho cuando un webhook tardío actualiza el plan y sus módulos en la PWA sin pulsar un botón.

**T-SUS.8c Configuración de Stripe real.** Verificar cuenta, secretos, catálogo, webhook y portal en el entorno final con quien opera la facturación.

**T-SUS.7a Catálogo de ofertas.** Versionar precio, moneda, periodicidad y referencia del proveedor por entorno. Hecho cuando se conserva la oferta contratada y el alta captura la selección que el servidor validó.

**T-SUS.7a1 Versionar las ofertas en PostgreSQL.** Proteger precios y vigencias históricas y agregar el vínculo opcional en intentos, suscripciones y cobros.

**T-SUS.7a2 Consultar y contratar una oferta publicada.** Seleccionar oferta del catálogo con verificación en Stripe, preservar el piloto anterior y guardar la oferta en la suscripción y sus cobros.

**T-SUS.7b Ofertas mensuales y anuales.** Ampliar el piloto por oferta. Hecho cuando cada oferta habilitada se confirma en sandbox y pasar a un precio nuevo conserva el historial.

**T-SUS.7b1 Publicar y verificar en el sandbox.** Preparar los precios a partir del catálogo de Núcleo y verificar en Stripe los planes Inicio, Negocio y Crece en ambas periodicidades.

**T-SUS.7b2 Elegir plan y periodicidad en la PWA.** Mostrar el precio total y la frecuencia de cada oferta al titular, pasar la selección al backend y revisar el recorrido con Playwright y capturas.

**T-SUS.7c Cambios de plan y modalidades adicionales.** Programar cambios para el siguiente periodo. Incorporar prorrateo o cobro diferido si la modalidad se aprueba. Hecho cuando las carreras, pagos tardíos, reversión y duplicados tienen pruebas por modalidad.

**T-SUS.7c1 Preparar la solicitud de cambio.** Persistir la autorización del titular vinculada a su sesión, la oferta y el fin de la cobertura actual.

**T-SUS.7c2 Programar el cambio en Stripe.** Verificar la suscripción y las fases del sandbox, programar sin prorrateo y preservar la cancelación de la renovación.

**T-SUS.7c3 Conciliar la renovación programada.** Activar la oferta siguiente al comprobar la factura pagada y conservar la vigencia y el historial ante duplicados o eventos tardíos.

**T-SUS.7c4 Gestionar el cambio desde Plan y uso.** Mostrar la fecha, el total y el plan programados, con prueba en navegador y capturas.

**T-SUS.7c5 Modalidades adicionales aprobadas.** Habilitar las modalidades que se acuerden y verificar su conciliación y distribución.

**T-SUS.7d1 Sesiones y conciliación del portal de Stripe.** Abrir una sesión de actualización de tarjeta después de confirmar al titular. Verificar que el método nuevo se use al renovar y preservar la oferta, el contrato y su cobertura.

**T-SUS.7d2 Recuperar el método de pago desde Plan y uso.** Integrar el acceso al portal en la PWA, con prueba en navegador y capturas.

**T8.6 Autenticación con Google (OAuth2).** Entregables: autenticación con Google (OAuth2 / OpenID Connect) en el inicio de sesión; esquemas de intercambio y respuesta en `shared`; migración en `usuario` para `google_id` único; endpoints `/auth/google` (verificación de token/código) que resuelve o asocia el usuario global y emite sesión con refresh token rotatorio y JWT multiempresa; botón e integración en la pantalla de inicio de sesión de la PWA (Ionic) respetando el sistema de diseño y sin emojis; configuración en Capacitor/Android; variables de entorno opcionales (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) con degradación segura sin credenciales. Hecho cuando: pruebas cubren el flujo de autenticación (usuario nuevo con empresa/membresía, usuario existente vinculado por correo verificado, rechazo de tokens inválidos o no verificados y emisión correcta de sesión multiempresa).

**T8.7 Experiencia de bienvenida, ayuda contextual y navegación.** Entregables: guía de bienvenida para usuarios nuevos al primer inicio de sesión con lista corta de 4 pasos clave con iconos outline de Ionicons y opción de omitir, reabrible desde Ajustes; ayuda contextual en pantallas clave reforzando los estados vacíos con instrucciones claras y agregando icono de ayuda outline en formularios con lógica no obvia (cálculo de IVA, condiciones de pago) con popover explicativo; navegación más clara con etiquetas visibles siempre en barra inferior y menú lateral, título o migaja de pan en cabeceras de pantallas internas y marcado visual destacado de sección activa. Hecho cuando: hay capturas en claro y oscuro del recorrido de bienvenida y la navegación en docs/capturas/T8.7/, una prueba de Playwright que completa el recorrido de bienvenida, y la revisión contra la lista negra de 6.5 no encuentra elementos prohibidos.

**Fase 9. Endurecimiento y entrega**

**T9.1 Pruebas transversales.** Entregables: una suite que recorre todos los endpoints con dos empresas (fugas), la matriz de permisos y los límites, y se ejecuta en CI; verificación de que todas las tablas de `docs/MODELO_DATOS.md` existen o están documentadas como diferidas. Hecho cuando: la suite pasa y falla si se desactiva `habilitar_rls` en una tabla (prueba de la prueba).

**T9.2 Rendimiento y datos.** Entregables: presupuestos de tamaño en `angular.json`, análisis del paquete, carga diferida verificada, listas virtuales, `ETag` y 304 en catálogos, compresión en el servidor y mediciones con Lighthouse móvil y con red limitada, con los resultados en `docs/DECISIONES.md`. Hecho cuando: las metas de la sección 14 se cumplen o la desviación queda documentada con su causa.

**T9.3 Accesibilidad y revisión visual.** Entregables: `axe-core` en las pantallas principales en ambos temas, navegación por teclado, contraste, revisión final contra la lista negra de 6.5 con capturas de todas las pantallas en `docs/capturas/final/` y corrección de textos genéricos. Hecho cuando: no hay violaciones graves de accesibilidad y las capturas están listas para que el usuario las revise.

**T9.4 Seguridad.** Entregables: revisión de cabeceras (CSP y HSTS), límites de peticiones, subida de archivos, dependencias (`pnpm audit`), secretos (confirma con `git grep` y revisando el historial que no hay ninguno), logs sin datos personales y la lista de verificación del servidor en `infra/README.md`. Hecho cuando: la revisión queda en `docs/DECISIONES.md` con los hallazgos corregidos o aceptados.

**T9.5 Respaldos y restauración.** Entregables: `infra/backup/backup.sh` probado contra una base local (volcado y restauración en una base temporal; si no hay restic, prueba el volcado) y el procedimiento en `infra/backup/RESTORE.md` con tiempos medidos. Hecho cuando: se restaura un respaldo en una base temporal y los conteos coinciden.

**T9.6 Documentación final.** Entregables: `README.md` (qué es, requisitos, instalación, comandos, estructura, cómo probar, cómo subir a GitHub y cómo desplegar en un VPS), un manual de usuario corto en español en `docs/MANUAL_USUARIO.md` (alta, clientes, cotizar, vender, cobrar, inventario, uso sin conexión e instalación de la PWA en Android y en iPhone) y la actualización de `docs/DECISIONES.md`. Hecho cuando: una persona nueva puede levantar el proyecto con solo el README.

**T9.7 Datos de demostración.** Entregables: `pnpm db:seed:demo` (solo en `nucleo_dev`) que crea una empresa ficticia con 50 clientes, 80 productos, cotizaciones, ventas, pagos y movimientos sintéticos y coherentes (nombres genéricos y teléfonos inventados), y un guion de demostración de 5 minutos en `docs/DEMO.md`. Hecho cuando: la demostración corre de punta a punta sin errores y el panel muestra datos creíbles.

**T9.7b Demostración en Dokploy y datos recientes.** Entregables: un comando incluido en la imagen de producción que usa el correo de una cuenta activa y verificada, y una ampliación de al menos 40 registros con fechas relativas a la ejecución. Hecho cuando: el comando conserva una empresa existente ajena a la demo, dos ejecuciones concurrentes producen una sola demo y una demo anterior recibe la ampliación una sola vez.

**T9.7d Actualización de demos existentes.** Entregables: el comando de Dokploy completa los vínculos de cotizaciones de la carga original y reporta las fotos y los vínculos que agregó. Hecho cuando: una repetición conserva el negocio, sus folios, sus importes y las relaciones ya registradas, sin duplicar filas.

**T9.7e Diagnóstico y límites de espera de la carga en Dokploy.** Entregables: comprobación de solo lectura, mensajes por etapa, límites de espera de PostgreSQL y del comando, e instrucciones para usar el contenedor de API. Hecho cuando: una conexión que deja de responder produce un error acotado, se conserva la protección de la base destino y pasan las integraciones de la carga.

**T9.7f Tiempo de carga de la demo en Supabase.** Entregables: límite suficiente para una carga inicial con base remota y tiempo transcurrido visible durante el comando. Hecho cuando: el CLI informa la etapa mientras espera, conserva los límites de la consulta y el diagnóstico, y pasan las integraciones de la demo.

**T9.7g Porcentaje de avance de la carga demo.** Entregables: avance estimado y conteos medidos por etapa en la terminal. Hecho cuando: el porcentaje avanza con el trabajo de una carga inicial y una actualización, y solo llega al 100 % al confirmarse la transacción.

**T9.8 Identificación de versiones en producción.** Entregables: versiones de paquete, revisión y fecha de compilación en la salud de la API y en Ajustes de la app, con instrucciones de publicación. Hecho cuando: los artefactos construidos muestran su versión y revisión y la vista de Ajustes se revisa en tres tamaños y ambos temas.

**T9.8c Avance de construcción de la imagen.** Entregables: porcentajes estimados por etapa en los registros de Docker para Dokploy y Compose, y un comando local que confirma el 100 % cuando BuildKit exporta la imagen correctamente. Hecho cuando: la imagen pasa una construcción, la caché se conserva y un build fallido devuelve error sin mostrar éxito.

**T-UX.12a Galería de Productos.** Entregables: tarjetas con miniaturas privadas, fondo para artículos sin foto, carga desde la tarjeta y vista de lista o tabla. Hecho cuando: la foto recién guardada aparece en ambas vistas y se revisan claro y oscuro en los tres tamaños.

**T-UX.12b Galería de Inventario.** Entregables: tarjetas con cantidad, mínimo, alertas y foto, vista de lista o tabla y acceso al historial. Hecho cuando: ambas vistas conservan los filtros, las cantidades sin conexión y las acciones según permisos.

## Desglose de T6.1d2: vencimiento diario

La sesión 48 divide este trabajo en cinco entregas verificables, registradas
con sus commits en PROGRESO.md:

- T6.1d2a: proyección técnica mínima, trigger, cola persistente y privilegios.
- T6.1d2b: vencimiento por fecha local en lotes RLS con auditoría/actividad atómicas.
- T6.1d2c: publicación transaccional y programación para la próxima medianoche local.
- T6.1d2d: consumo pg-boss, continuidad de lotes y ciclo/cierre del worker sin HTTP.
- T6.1d2e: tarea específica de pruebas: aislamiento, versiones, estados, zonas,
  23/25 horas, concurrencia, fallos, interrupciones y regresión del módulo.

Verificación: `pnpm test:cotizaciones:vencimiento`, además de lint, tipos,
pruebas generales, detector de emojis y compilación. Este desglose no cierra
T6.1: el manejador de sincronización y los borradores persistentes quedan en T6.1e.

## Ampliación de cotizaciones sin conexión

Las veinte entregas autorizadas se registran con sus commits en PROGRESO.md:
e1-e8 cubren contratos, API y regresión; n1-n9, cola, persistencia y vistas;
T6.2d4 conecta el PDF persistente; n10 revisa rechazos/dependencias y n11 concentra
la regresión de PWA y el cierre. n10 y n11 se dividen en partes a/b para conservar
commits verificables. Se mantienen los entregables originales pendientes.

**T6.3i Sincronización de pedidos.** HECHA. Desglosada antes de implementar:
contratos de captura/copia atómica, API y lectores por alcance, cola y persistencia
local, vistas e integración. Estados y surtidos conservan sus reglas transaccionales.
Hecho cuando las regresiones prueban persistencia, reconexión, permisos, versiones
y ausencia de duplicados sin alterar surtidos ni precios históricos.

**T6.5o WhatsApp desde la cotización.** HECHA. Acción directa integrada al
detalle con cliente autorizado, teléfono válido y acepta_contacto; abrir el enlace
wa.me con texto claro, sin API oficial ni envío automático. Hecho cuando el E2E
verifica permisos y consentimiento sin contactar personas reales, con seis capturas.

## Desglose de T6.3i: pedidos sin conexión

Se conservan API, estados, surtidos, conversiones y PDF terminados. Primero se
definen contratos y API; después cola, persistencia y vistas; i8 e i20 verifican
la integración completa. Confirmar, surtir, cancelar y convertir requieren red
y una copia oficial sin pendientes. No se agregan movimientos de inventario al pedido.

| ID | Entregables | Hecho cuando |
| --- | --- | --- |
| T6.3i1 | Esquemas y tipos compartidos para pedido.crear y pedido.actualizar con captura completa. | Pruebas de identidad, versiones, campos internos prohibidos, fechas, partidas, precisión y bytes UTF-8; lint, tipos y detector verdes. |
| T6.3i2 | Copia atómica con cabecera, nombre autorizado, partidas, cantidades surtidas y nota vinculada. | Pruebas de referencias, duplicados, importes, surtidos y rechazo de datos internos; no se entregan partidas sueltas. |
| T6.3i3 | Guardado interno con UUID local estable sin cambiar el contrato REST. | Alta REST conserva ids del servidor y la vía interna valida el UUID; folios y regresiones de pedidos verdes. |
| T6.3i4 | Manejador de alta en sync con permisos/capacidad y resultado reautorizado. | Alta y repetición reales producen un pedido y un folio; rechazo revierte el lote de la operación. |
| T6.3i5 | Manejador de edición completa de borrador propio por base_version. | Conflicto devuelve la copia oficial autorizada; pedido confirmado o de otro autor no cambia. |
| T6.3i6 | Bootstrap atómico y reconocimiento de la copia en el cliente local. | Descarga respeta alcance y ventana histórica; consumidor acepta la copia completa sin activar aún formularios locales. |
| T6.3i7 | Pull por marcas agregadas y retiro al perder autorización. | Cambios de partidas/surtidos/cliente/nota llegan completos; retiros no revelan información y el cursor detecta pérdida de alcance. |
| T6.3i8 | Suite específica PostgreSQL/HTTP para sync de pedidos. | Dos empresas, roles, plan, autoría, versiones, duplicados, concurrencia, rollback, snapshots y conversiones aprobados. |
| T6.3i9 | Adaptador de confirmación y proyección decimal del pedido en outbox. | Confirmaciones atrasadas conservan propuestas y dependencias sin modificar una operación en vuelo. |
| T6.3i10 | Alta local atómica de borrador y operación con referencias autorizadas. | Reapertura de IndexedDB conserva la captura; fallo de almacenamiento revierte documento y cola. |
| T6.3i11 | Edición por revisión local, autor y estado borrador. | Ediciones concurrentes no se sobrescriben y las operaciones encadenadas mantienen la versión oficial. |
| T6.3i12 | Aplicación de descargas, retiros y adopción de respuestas REST. | Una página antigua no revive un retiro; un estado oficial no editable se muestra conservando la propuesta. |
| T6.3i13 | Consultas reactivas locales paginadas y detalle. | Identidad, derechos, cliente, propiedad, filtros y pendientes se revalidan y limpian al cambiar sesión. |
| T6.3i14 | Presentación de folio local y estado pendiente en lista/detalle. | Textos explícitos y seis capturas revisadas en ambos temas; accesibilidad sin incidencias graves. |
| T6.3i15 | Lista de pedidos conectada al lector local. | Filtros y navegación siguen funcionando al cortar la red; capturas y permisos verificados. |
| T6.3i16 | Detalle local y adopción de estados/surtidos/conversiones REST. | Acciones exigen red y copia oficial limpia; sus respuestas actualizan la vista sin duplicaciones ni cambios históricos. |
| T6.3i17 | Formulario y selectores locales con guardado transaccional. | Crear/editar sin red sobrevive a recarga; derechos restaurados se revalidan y un fallo conserva campos. |
| T6.3i18 | PDF desde el pedido persistido con recursos diferidos. | Reinicio PWA sin red permite imprimir el borrador con aviso y sin folio oficial inventado, costos ni notas internas. |
| T6.3i19 | Revisión y reintentos con dependencias y acceso vigente; enlaces CRM. | Conflictos/rechazos conservan captura; reintento revalida autor, estado y referencias; integración cliente/pedido coherente. |
| T6.3i20 | Regresión integral con API real, PWA, capturas y documentación de cierre. | Persistencia, reconexión, duplicados, acciones en línea, PDF y error de espacio aprobados; seis capturas/axe y controles generales verdes. |

## Ampliación autorizada: veinte tareas con prioridad en vistas y API

El usuario solicita veinte tareas adicionales después de T6.3i17. Se mantiene
una entrega por commit y los controles obligatorios. Las regresiones nuevas se
concentran en tareas específicas antes de documentar el bloque terminado; el
punto de retoma se actualiza en cada entrega. No se rehacen las vistas ni los
servicios REST de pedidos y notas de venta ya terminados.

| Orden | ID | Entregables | Hecho cuando |
| --- | --- | --- | --- |
| 1 | T6.3i18 | PDF del pedido persistido e integración en su detalle. | La PWA reinicia sin red e imprime partidas e importes, con aviso local y sin costos, notas ni folio oficial inventado. |
| 2 | T6.3i19a | Reintentos de pedidos con derechos y dependencias vigentes. | Solo se reintentan fallos transitorios; autor, borrador, cliente y dirección se revalidan antes de enviar. |
| 3 | T6.3i19b | Vista de revisión y enlaces del pedido en CRM. | El conflicto conserva la propuesta y permite revisar su copia oficial; las actividades automáticas respetan el alcance por documento. |
| 4 | T6.3i20a | Tarea de pruebas integrales de pedidos persistentes. | API, PWA, reconexión, duplicados, acciones, PDF, errores de almacenamiento, seis capturas y axe aprobados. |
| 5 | T6.3i20b | Documentación y cierre de pedidos sin conexión. | Solo tras i20a: comandos y límites actualizados, padres cerrados según sus entregables y punto de retoma verificable. |
| 6 | T6.5o1 | Preparar contacto autorizado de la cotización. | Identidad, alcance, cliente, teléfono y consentimiento se comprueban sin ampliar la información descargada. |
| 7 | T6.5o2 | Acción de WhatsApp en el detalle de cotización. | Un toque abre wa.me con texto claro; no hay API oficial ni envío automático y el estado inválido explica qué falta. |
| 8 | T6.5o3 | Tarea de pruebas de WhatsApp desde cotización. | Permisos, consentimiento, teléfono, cambio de sesión y seis capturas/axe comprobados sin contactar personas reales. |
| 9 | T6.5o4 | Documentación y cierre de la acción de WhatsApp. | Solo tras o3: flujo, alcance y comprobación documentados; se cierran los pendientes de cotizaciones que correspondan. |
| 10 | T6.4i1 | Contrato de operaciones de borrador de nota de venta. | Captura completa estricta con identidad, versión, fechas y decimales; emisión y costos no son elegibles por el cliente. |
| 11 | T6.4i2 | Contrato de copia atómica de nota de venta. | Cabecera y partidas históricas coherentes, saldos exactos, referencias únicas y costos omitidos de sync. |
| 12 | T6.4i3 | Identidad local estable en el servicio de notas. | Guardado interno acepta UUID validado y REST conserva su contrato; folios y documentos de origen no se duplican. |
| 13 | T6.4i4 | Alta de borrador de nota mediante sync. | La API reautoriza rol/capacidad, produce un folio y devuelve copia autorizada también al repetir. |
| 14 | T6.4i5 | Edición de borrador de nota mediante sync. | Versión y autor se validan; estado emitido/cancelado no cambia y el conflicto devuelve copia autorizada sin costos. |
| 15 | T6.4i6 | Descarga inicial atómica de notas. | Bootstrap por alcance y ventana histórica, con copia coherente y compatibilidad del consumidor local. |
| 16 | T6.4i7 | Descarga incremental y retiros de notas. | Marcas agregadas incluyen partidas y saldo; retiro sin datos personales y cursor sensible a cambios de alcance. |
| 17 | T6.4i8 | Tarea de pruebas de la API sync de notas. | Dos empresas, roles, autoría, versiones, folios, concurrencia, rollback, costos y repetición verificados con PostgreSQL real. |
| 18 | T6.6s1 | Proyección y confirmación de notas en la cola local. | Cálculo decimal, identidad y propuestas encadenadas conservados; la copia oficial emitida prevalece. |
| 19 | T6.6s2 | Crear borrador persistente de nota. | Captura y outbox atómicos con referencias autorizadas; reapertura y fallo de almacenamiento comprobados. |
| 20 | T6.6s3 | Editar borrador persistente de nota. | Autor, estado y revisión local impiden sobrescrituras; la captura histórica de origen conserva sus restricciones. |

La emisión sin conexión y los pagos conservan su ficha T7.6. Este lote no los
declara terminados ni adelanta cambios de inventario, saldos o documentos emitidos.

## Continuación de T6.6: vistas de notas persistentes

Pendientes posteriores al lote de veinte; no cuentan como entregas terminadas.
Se conservan las vistas REST, emisión, cancelación y conversiones existentes.
Primero se conecta la consulta y después la captura; la tarea de pruebas precede
al cierre documental.

| ID | Entregables | Hecho cuando |
| --- | --- | --- |
| T6.6s4 | Lector local reactivo y adopción de respuestas REST de notas. | Revalida identidad, derechos y cliente, admite la ficha mínima de Caja, pagina y filtra; una descarga anterior no revive retiros ni oculta un estado oficial. |
| T6.6s5 | Lista de notas conectada a datos locales, folio y pendientes visibles. | Filtros y navegación funcionan al cortar la red; seis capturas en ambos temas y axe sin incidencias graves. |
| T6.6s6 | Detalle local con adopción de emisión, cancelación y conversiones en línea. | Las acciones exigen conexión y copia oficial limpia; una respuesta incierta se recupera sin repetir efectos y las seis capturas pasan revisión. |
| T6.6s7 | Formulario y selectores locales con revisión y guardado atómico. | Crear y editar sobreviven a recarga sin red; la conversión conserva sus partidas y un fallo de almacenamiento conserva los campos; capturas y accesibilidad verificadas. |
| T6.6s8 | PDF de la nota persistida con recursos diferidos. | Reinicio PWA sin red permite imprimir un borrador con aviso local, sin costos ni folio oficial inventado; seis capturas revisadas. |
| T6.6s9 | Revisión, reintentos y enlaces CRM de notas con alcance vigente. | Se conservan propuestas rechazadas y dependencias; solo se reintentan errores transitorios y se revalidan autor, estado y referencias. |
| T6.6s10 | Tarea específica de pruebas integrales de notas persistentes. | API real, PWA sin red, reconexión, duplicados, respuestas inciertas, PDF, rollback, roles, seis capturas y axe aprobados. |
| T6.6s11 | Documentación y cierre de vistas persistentes. | Solo después de s10: comandos, límites y evidencia actualizados; T6.6 se cierra según sus entregables y T7.6 conserva lo pendiente. |

## Lote autorizado de quince: vistas persistentes de notas

Continuación autorizada el 24 oct 2026. Se divide el trabajo de s4-s10 en partes
para mantener las vistas, integración y verificaciones dentro de unas quince
rutas por entrega. Cada parte tiene un commit propio. Las tareas s10a y s10b
preceden a la documentación s11. No se rehacen contratos ni API terminados;
emitir y cobrar sin conexión conserva T7.6.

| Orden | ID | Entregables | Hecho cuando |
| --- | --- | --- | --- |
| 1 | T6.6s4a | Adoptar copias REST y descargas de notas | Una descarga anterior no revive retiros; estados oficiales prevalecen y las propuestas siguen en la cola. |
| 2 | T6.6s4b | Consulta reactiva local de notas | Identidad, permisos, cliente mínimo de Caja, filtros, cursor y saldos se comprueban sin REST. |
| 3 | T6.6s5a | Folio local y pendientes en vistas de notas | Lista y detalle distinguen borrador local, folio oficial y pendientes; seis capturas y axe aprobados. |
| 4 | T6.6s5b | Conectar lista a datos locales | Paginación, filtros y consulta sobreviven al corte de red; seis capturas y API real verificadas. |
| 5 | T6.6s6a | Conectar detalle y acciones a la copia local | Emitir y cancelar exigen conexión y copia limpia; adoptan la respuesta oficial y conservan la propuesta. |
| 6 | T6.6s6b | Recuperar respuestas inciertas y conversiones | Una respuesta perdida no duplica efectos; conversiones adoptan notas y permiten consultar su origen con permisos. |
| 7 | T6.6s7a | Conectar formulario y selectores locales | Crear y editar usan revisión local y cola atómica; se conservan campos y restricciones de origen. |
| 8 | T6.6s7b | Captura tras reinicio PWA y errores de almacenamiento | Reabrir sin red permite capturar con derechos vigentes; un fallo revierte la escritura y conserva el formulario. |
| 9 | T6.6s8a | Generar PDF desde nota persistida | Plantilla usa datos autorizados, sin costos ni notas internas y con aviso de copia local. |
| 10 | T6.6s8b | Integrar PDF local en PWA | Recursos diferidos y visor funcionan tras reiniciar sin red; seis capturas y axe aprobados. |
| 11 | T6.6s9a | Revalidar reintentos de notas | Solo errores transitorios con autor, estado, captura, derechos y referencias vigentes son reintentables. |
| 12 | T6.6s9b | Integrar revisión de notas y vínculos CRM | Conflictos conservan propuesta; CRM y enlaces respetan alcance y la copia completa sin costos. |
| 13 | T6.6s10a | Pruebas integrales de notas persistentes | API real, reinicio PWA, captura, edición, reconexión, duplicados, roles, PDF y fallos cubiertos. |
| 14 | T6.6s10b | Regresión general y controles de entrega | Suites generales, integraciones, E2E de ventas, capturas y accesibilidad verdes; CI y comandos preparados. |
| 15 | T6.6s11 | Documentar y cerrar vistas persistentes | Solo después de s10a/s10b: README, decisiones y retoma actualizados; T7.6 conserva emisión y pagos sin red. |

## Lote autorizado de quince: pagos y vistas de cobranza

Autorizado el 24 oct 2026 después de cerrar T6.6s4a-T6.6s11. Se retoma la
primera ficha pendiente, T7.1, en partes pequeñas con un commit por entrega.
Las partes j-l integran las primeras vistas dependientes de T7.3, conforme
a la prioridad de vistas y API solicitada. Las pruebas m/n preceden a o.

El verificador nocturno de saldos se conserva en T7.1p y la API sync de pagos
en T7.1q, fuera de estas quince entregas. T7.1 y T7.3 solo serán HECHAS al
cumplir sus fichas completas. Emisión y registro de pagos sin red conserva T7.6.

| ID | Entregables | Hecho cuando |
| --- | --- | --- |
| T7.1a | Reglas exactas de aplicación y saldos | Aplicaciones parciales, varias notas, saldo a favor y sugerencia por antigüedad usan decimal.js y casos de centavos. |
| T7.1b | Contratos REST de pagos y cobranza | DTO estrictos de consulta, captura, cancelación y estado de cuenta; sin empresa, autor ni importes calculados elegidos por cliente. |
| T7.1c | Persistencia de pagos y aplicaciones | Prisma, migración repetible, RLS, relaciones compuestas, restricciones e idempotencia comprobadas en nucleo_dev y nucleo_test. |
| T7.1d | Consulta autorizada de pagos | Lista, detalle y opciones de cliente con cursor, plan, roles y alcance; Caja recibe datos operativos mínimos. |
| T7.1e | Registrar pago transaccional | POST con clave estable recalcula notas y saldo de cliente, admite abonos y saldo a favor y no duplica efectos. |
| T7.1f | Cancelar pago y revertir saldos | Permiso, versión y motivo obligatorios; cancelación conserva aplicaciones históricas y restaura saldos una sola vez. |
| T7.1g | Estado de cuenta JSON | Cliente, notas, pagos y saldo autorizado se consultan sin costos y con filtros y límites explícitos. |
| T7.1h | Resumen de cobranza y vencidas | Consultas por cliente y notas vencidas con importes exactos, fecha de empresa y alcance por rol. |
| T7.1i | PDF privado de estado de cuenta | Documento con saldo vigente y partidas públicas; revalidación de acceso y caché privada, sin costos ni referencias internas. |
| T7.1j | Vistas de lista y detalle de pagos | Navegación desde Cobranza, estados legibles, filtros, permisos y seis capturas con axe aprobado. |
| T7.1k | Vista para registrar pago | Captura en línea, cliente, monto, método, referencia y aplicaciones sugeridas; conserva captura y clave ante respuesta incierta. |
| T7.1l | Vistas de cobranza y estado de cuenta | Resumen, vencidas, consulta del cliente y PDF conectados a API; seis capturas y roles comprobados. |
| T7.1m | Pruebas integrales de pagos en API | Abono, tres notas, saldo a favor, cancelación, concurrencia, repetición y aislamiento cubiertos con PostgreSQL real. |
| T7.1n | Pruebas de vistas y regresión general | E2E reales de pago y saldos, respuesta perdida, roles, capturas y accesibilidad; lint, tipos, pruebas y build verdes. |
| T7.1o | Documentar pagos y punto de retoma | Después de m/n: README, decisiones, contratos y progreso precisos; verificador nocturno, sync y cobros sin red mantienen pendientes propios. |

**T7.1p Verificador nocturno de saldos.** Completada mediante T7.1p1-p5: programación y consumo con el patrón limitado y auditado ya registrado, contexto RLS por empresa y diferencias forzadas en notas, pagos y cliente sin duplicar evidencia. Pruebas integrales antes del cierre documental; detalle y commits en docs/PROGRESO.md.

Se divide antes de implementar el lote de cinco solicitado el 24 oct 2026:

| ID | Entregables | Hecho cuando |
| --- | --- | --- |
| T7.1p1 | Migración de programación y evidencia técnica | Ambas bases migradas dos veces; proyección mínima, evidencia RLS e inmutable y permisos mínimos probados. |
| T7.1p2 | Servicio de verificación por empresa y lotes | Recalcula desde aplicaciones vigentes, detecta notas, pagos y clientes sin modificar dinero y sin duplicar evidencias; aislamiento y rollback probados. |
| T7.1p3 | Despacho nocturno y worker pg-boss | Contexto por empresa, publicación y auditoría atómicas, calendario local, reintentos y continuación por lotes comprobados. |
| T7.1p4 | Pruebas integrales del verificador | Diferencias forzadas, concurrencia, interrupciones, reloj y regresión de pagos en verde; comandos de CI listos. |
| T7.1p5 | Documentar verificador y retoma | Después de p4: README, modelo, decisiones y progreso precisos; T7.1q y los cobros sin red conservan pendientes. |

**T7.1q API sync de pagos.** HECHA mediante q1-q5 y q6a-f: consulta, registro y cancelación idempotentes, reautorización de repeticiones y descargas seguras. La captura y emisión de dinero sin red en la app conservan T7.6.

## Lote de veinte entregas de la sesión 57

Desglose registrado en PROGRESO antes de implementar. Una entrega por commit,
en el orden siguiente. La captura de dinero sin red mantiene T7.6; no adelanta
las vistas restantes de T7.3. Los cierres documentales siguen a las pruebas.

| ID | Entregable y verificación |
| --- | --- |
| T7.1q6a | Contratos estrictos de registrar/cancelar y casos válidos e inválidos. |
| T7.1q6b | Identidad interna estable; repetición y colisiones comprobadas sin cambiar REST. |
| T7.1q6c | Registro por push, folio y saldos sin duplicados por operación o recibo. |
| T7.1q6d | Cancelación por push; permiso, versión e historia comprobados. |
| T7.1q6e | Huella privada, concurrencia, aislamiento, reautorización y rollback. |
| T7.1q6f | Regresión de pagos/descarga y documentación de la API sync. |
| T7.2a | Contratos de configuración, consulta y recordatorios. |
| T7.2b | Persistencia de configuración, recordatorios y notificación interna. |
| T7.2c | RLS, relaciones compuestas y restricciones comprobadas. |
| T7.2d | GET/PUT de configuración con autorización, versión y auditoría. |
| T7.2e | Calendario por fecha local y desplazamientos, con reloj simulado. |
| T7.2f | Mensaje desde plantilla, importes exactos y oposición al contacto. |
| T7.2g | Generador transaccional por empresa y lotes con destinatario vigente. |
| T7.2h | Repetición y privacidad del generador, sin duplicar notificaciones. |
| T7.2i | Consulta de recordatorios con alcance, cursor y datos actuales. |
| T7.2j | Confirmación manual con permiso, versión y consentimiento vigentes. |
| T7.2k | Publicación diaria atómica en pg-boss y zona horaria. |
| T7.2l | Worker, recuperación y continuación durable de lotes. |
| T7.2m | Regresión integral con API, reloj y PostgreSQL reales. |
| T7.2n | Documentación de operación y cierre del lote después de pruebas. |

### T7.1l2 Refuerzo de correcciones de cobros

Parte separada antes de escribir código, al revisar el cierre de l. Un rechazo
posterior a una respuesta perdida no prueba que el primer cobro haya fallado.
La corrección conserva siempre la misma clave; una consulta privada permite
recuperar el recibo existente, sin registrar dinero. Hecho cuando: pérdida de
respuesta, bloqueo temporal de cliente, corrección y concurrencia no duplican
cobros; aislamiento, permisos, almacenamiento y E2E verdes. Sigue T7.1m.

### Cierre del lote T7.1a-o

Las quince entregas y el refuerzo T7.1l2 quedaron verificadas, con pruebas m/n
antes de la documentación o. La regresión consta en docs/PROGRESO.md y
docs/DECISIONES.md. Se retoma en T7.1p; después sigue T7.1q. La ficha principal
T7.1 conserva esos pendientes y T7.3 conserva sus entregables restantes; ninguna
se declara completa por haber terminado este lote de partes.

## Dos entregas de Cobros de hoy (sesión 58)

Desglose previo de T7.3; una entrega a la vez, sin rehacer vistas terminadas.

| ID | Entregables | Hecho cuando |
| --- | --- | --- |
| T7.3a | Preparar WhatsApp con versión y autorización vigentes en la API. | Revalida saldo, contacto, cliente, permiso y plan; no cambia estado ni dinero ni contacta servicios externos. Integraciones y controles aprobados. |
| T7.3b | Cobros de hoy con búsqueda, cursor, detalle de mensaje, apertura solicitada y confirmación manual separada. | Enlaces desde Cobranza, permisos y cambios de contexto controlados, E2E con API real, seis capturas revisadas y axe aprobado. |

Sigue T7.3c: configuración de cobranza en la app. Comprobantes y compartir
conservan T7.3; emisión y pagos sin red conservan T7.6.

## Veinte entregas adicionales: cobranza e inventario (sesión 59)

Desglose previo autorizado al terminar T7.3a-b. Se conservan el stack, el libro
inmutable, RLS, permisos, cantidades decimales e idempotencia. Un commit por parte.

| ID | Entregable verificable |
| --- | --- |
| T7.3c | Configuración de cobranza en la app; pruebas del alcance y controles verdes. |
| T7.3d | API de subida de comprobantes; pruebas del alcance y controles verdes. |
| T7.3e | Descarga privada de comprobantes; pruebas del alcance y controles verdes. |
| T7.3f | Adjuntar comprobante al registrar pago; pruebas del alcance y controles verdes. |
| T7.3g | Consulta de comprobantes y regresión de cobranza; pruebas del alcance y controles verdes. |
| T7.4a | Contratos de inventario; pruebas del alcance y controles verdes. |
| T7.4b | Idempotencia de movimientos manuales; pruebas del alcance y controles verdes. |
| T7.4c | Consulta de existencias por almacén; pruebas del alcance y controles verdes. |
| T7.4d | Alertas de existencias mínimas; pruebas del alcance y controles verdes. |
| T7.4e | Kardex y proyección de costos; pruebas del alcance y controles verdes. |
| T7.4f | Entradas manuales de inventario; pruebas del alcance y controles verdes. |
| T7.4g | Salidas manuales de inventario; pruebas del alcance y controles verdes. |
| T7.4h | Ajustes con motivo; pruebas del alcance y controles verdes. |
| T7.4i | Mermas de inventario; pruebas del alcance y controles verdes. |
| T7.4j | Reversos manuales autorizados; pruebas del alcance y controles verdes. |
| T7.4k | Persistencia del verificador de inventario; pruebas del alcance y controles verdes. |
| T7.4l | Verificar existencias contra el libro; pruebas del alcance y controles verdes. |
| T7.4m | Programación y worker de inventario; pruebas del alcance y controles verdes. |
| T7.4n | Regresión integral de inventario; pruebas del alcance y controles verdes. |
| T7.4o | Documentación y cierre del lote; pruebas del alcance y controles verdes. |

Cada vista requiere seis capturas, revisión y E2E accesible en ambos temas. Los
comprobantes verifican tipo real, límites, autor y autorización de descarga. Las
entradas, salidas, ajustes, mermas y reversos exigen motivo y clave estable, sin
alterar ventas ni repetir efectos. El verificador detecta diferencias sin reparar
existencias automáticamente, con rol limitado y auditoría por empresa. n precede
a o. T7.5 conserva las vistas de inventario y T7.6 la emisión y cobro sin conexión.

## Vistas de inventario: continuación autorizada (sesión 60)

Después del cierre de T7.4o, el usuario solicita continuar. Desglose previo de
T7.5; d1 prepara el detalle antes de d2. Una entrega y un commit por parte.

| ID | Entregable y hecho cuando |
| --- | --- |
| T7.5a | Formato decimal sin number, unión autorizada de producto, almacén y existencia; cero solo tras descarga comprobada, cursor de 50 y pruebas de contexto y datos incompletos. |
| T7.5b | Lista móvil y tabla con búsqueda, orden, cursor, carga, vacío, error y actualización; seis capturas revisadas y E2E accesible. |
| T7.5c | Filtro de mínimo y negativos con texto y cantidades exactas; datos incompletos explícitos, seis capturas y E2E. |
| T7.5d1 | Contrato y lectura individual de kardex sin claves ni huellas; RLS, costos por permiso, historia y pruebas API. |
| T7.5d2 | Historia por producto/almacén con búsqueda, cursor y costos autorizados; seis capturas y E2E. |
| T7.5e | Comando estricto, confirmación de solo lectura por clave y captura, actor vigente y almacenamiento local por contexto; recuperación sin repetir efectos, pruebas API y app. |
| T7.5f | Formulario con producto, almacén, cantidad, motivo y costo autorizado; clave estable e intento recuperable, seis capturas y E2E. |
| T7.5g | Conteo final, incluido cero, con cálculo exclusivo del servidor y recuperación de intención; seis capturas y E2E. |
| T7.5h | Motivo y confirmación explícita, vínculo al original y recuperación; ventas remiten a su cancelación, seis capturas y E2E. |
| T7.5i | Recarga PWA sin red, intento incierto, permisos y cambio de contexto; E2E sin fabricar cantidades ni enviar movimientos sin conexión. |
| T7.5j | E2E de entrada, venta que descuenta y ajuste; regresión, documentación y retoma tras pruebas. T7.6 conserva emisión y cobro sin red. |

Todas las partes requieren lint, typecheck, detector y pruebas del alcance. Las
vistas requieren revisión de 375x812, 768x1024 y 1280x800 en ambos temas, axe y
consulta con roles y planes actuales. Los movimientos manuales requieren conexión
y conservan intención REST; no se agregan al outbox. La emisión y el cobro sin red
siguen en T7.6. Se reutilizan las descargas existentes de producto, almacén y existencia.

Cierre de sesión 60: las once entregas T7.5a-j, incluida d1-d2, están terminadas.
La regresión y sus comandos quedan en `docs/REGRESION_INVENTARIO.md`; los commits
y el estado de retoma están en `docs/PROGRESO.md`. T7.6 permanece pendiente por
cierre solicitado del usuario.

## Quince entregas T7.6: venta y cobro sin conexión (sesión 61)

Se mantiene la arquitectura y la autoridad financiera del servidor. Una tarea a
la vez, controles y pruebas antes de cada commit. Las interfaces requieren tres
tamaños, ambos temas y axe. Toda integración usa datos sintéticos en nucleo_test.

| ID | Entregable y hecho cuando |
| --- | --- |
| T7.6a | Comando estricto con versión; conserva contratos de borrador y copia, pruebas shared. |
| T7.6b | Reutilizar emisión transaccional, identidad estable y copia pública; integración real. |
| T7.6c | Huella privada, permisos vigentes, concurrencia y rechazo sin efectos; integración. |
| T7.6d | Outbox atómico tras borrador/edición, revisión y bloqueo de edición; pruebas app. |
| T7.6e | Recibo local con importes exactos, sin folio oficial ni cambios de saldos; pruebas app. |
| T7.6f | Captura y outbox atómicos, alcance y dependencias de cliente/nota; pruebas app. |
| T7.6g | Adaptador de copia oficial y reconciliación sin duplicar; pruebas app. |
| T7.6h | Clientes, notas y métodos descargados, reservas pendientes y consulta autorizada; pruebas app. |
| T7.6i | Confirmación explícita y etiqueta de emisión pendiente, sin adelantar stock; E2E y seis capturas. |
| T7.6j | Lista/detalle locales con estado pendiente y revisión, cancelación oficial bloqueada; E2E y seis capturas. |
| T7.6k | Guardar en dispositivo, referencias locales y compatibilidad con intención REST incierta; E2E y seis capturas. |
| T7.6l | Rechazos visibles y dependencias bloqueadas, sin reenviar comandos definitivos; pruebas y seis capturas. |
| T7.6m | E2E real con recarga, reconexión, pérdida de respuesta, saldos y ausencia de duplicados. |
| T7.6n | Build, suites generales, PostgreSQL pertinente y E2E; comandos y CI. |
| T7.6o | Después de regresión: guías, decisiones, modelo, README y retoma; main limpio sin push. |

**T7.6p Primera apertura de Cobros sin conexión.** Preparar las vistas locales de Cobros, historial y detalle para sesiones autorizadas, y distinguir la captura local de la consulta oficial. Hecho cuando una PWA sincronizada puede abrir Cobros por primera vez sin red, elegir un cliente, guardar el abono y confirmarlo al reconectar.

**T7.6q Resumen de Cobros y estados de cuenta sin conexión.** Consultar saldos, vencimientos y el historial sincronizado por cliente. Hecho cuando se pueden abrir ambas pantallas por primera vez sin red, conservan el corte ante una descarga incompleta y se actualizan al recuperar la conexión.

Antes de iniciar j se ajustó la dependencia: j preparó la consulta de recibos
pendientes y k conectó su formulario. Así una captura nueva abre un recibo que ya
puede distinguir el estado provisional del confirmado. Se conservan quince entregas.

Cierre de sesión 61: T7.6a-o completa la emisión y captura de pagos sin conexión
y el entregable restante de T7.3. La regresión aprobó 77 E2E, 283 integraciones
seleccionadas y 2447 pruebas generales verificadas; los detalles y comandos están
en `docs/REGRESION_DINERO_SIN_CONEXION.md`. No se rehicieron las API terminadas.
Continúa T8.1, panel financiero y sus cinco indicadores. T8.1a, Inicio operativo,
ya terminó en a9a671f y no se repite. El estado y commits están en `docs/PROGRESO.md`.

## Diecinueve entregas T8.1b-t: panel (sesión 62)

Desglose previo autorizado. T8.1a ya terminó en a9a671f. Se reutilizan las
reglas, permisos y datos del servidor. Cada parte requiere pruebas y controles
verdes, actualización de progreso y commit local. Las interfaces exigen tres
tamaños y ambos temas con capturas revisadas y axe.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.1b | Esquemas estrictos de cinco indicadores, fechas, agregados y porcentajes; casos shared. |
| T8.1c | Meses documentales y día local reutilizando el calendario existente; límites y zonas probados. |
| T8.1d | Consulta exacta de notas emitidas, comparación mensual y días sin ventas; integración real. |
| T8.1e | Saldo pendiente y vencido sin descontar anticipos ni duplicar aplicaciones; integración. |
| T8.1f | Abiertas y porcentaje definido del mes, excluyendo borradores y bajas; integración. |
| T8.1g | Conteo distinto de productos activos por almacenes activos, ceros y negativos; integración. |
| T8.1h | Pendientes por día y zona, asignación y privacidad del cliente; integración. |
| T8.1i | GET /panel/resumen, cinco lectores, RLS, capacidad y OpenAPI; integración HTTP. |
| T8.1j | TTL de dos minutos, límite de memoria, alcance y derechos actuales antes de devolver; pruebas. |
| T8.1k | Dos empresas, vendedor, contador, reasignaciones y revocación con caché; integración. |
| T8.1l | Snapshot Dexie por contexto y derechos, retiro e impedimento de respuestas tardías; pruebas app. |
| T8.1m | Ruta diferida autorizada, estructura de indicadores y acceso desde Inicio; seis capturas y E2E. |
| T8.1n | Importes tabulares, variación definida y serie SVG accesible con tabla alternativa; seis capturas. |
| T8.1o | Cobranza, cotizaciones, mínimos y tareas con definiciones y enlaces autorizados; seis capturas. |
| T8.1p | Última copia fechada, carga/error/vacío, reintento y protección de contexto; PWA y seis capturas. |
| T8.1q | Roles, plan, revocación, navegación de teclado y axe en ambos temas; E2E y capturas. |
| T8.1r | Escenario integral de centavos, cancelaciones, cambios de fecha y comparaciones; integración. |
| T8.1s | Build, pruebas generales, integraciones y E2E pertinentes; comandos, CI y evidencia. |
| T8.1t | Tras pruebas verdes: documentación, decisiones y retoma; main limpio, sin push. |

Cierre de sesión 62: las diecinueve entregas T8.1b-t completan T8.1. Se conserva
Inicio operativo de T8.1a y se incorpora /panel con sus cinco indicadores, API
autorizada, caché, copia local y tabla diaria. La regresión local aprobó build,
2485 pruebas generales, 69 integraciones seleccionadas y 22 E2E; evidencia,
capturas, comandos y límites en docs/REGRESION_PANEL.md. La guía vive en
docs/PANEL.md. Los estados y commits están en docs/PROGRESO.md.

Continúa T8.2, notificaciones. Antes de implementarla, registrar su desglose y
revisar las tablas, permisos y productores de notificaciones existentes; no
rehacer los recordatorios ni las funciones terminadas. FCM sigue desactivado
sin credenciales. T9.2 y T9.3 mantienen sus revisiones transversales pendientes.

## Diez entregas T8.2a-j: notificaciones (sesión 63)

Desglose previo autorizado. Reutilizar las tablas y productores existentes. Cada
parte requiere pruebas, lint, tipos y detector verdes, progreso y commit local.
Las tareas de interfaz requieren capturas en tres tamaños y ambos temas, axe
y revisión visual. Solo pruebas simuladas de entrega, sin mensajes externos.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.2a | Contratos públicos estrictos de bandeja, lectura, dispositivos y push; contenido genérico, validación de endpoints y casos shared. |
| T8.2b | Reutilizar notificacion y push_suscripcion; migración de agenda y entregas por destinatario con RLS, índices, restricciones y pruebas reales. |
| T8.2c | Lista por cursor y filtro, marcar leída con versión, aislamiento por empresa y destinatario, OpenAPI y pruebas HTTP. |
| T8.2d | Dispositivos propios, alta y baja de suscripciones sin exponer claves, cierre seguro y pruebas de propiedad. |
| T8.2e | Web Push con VAPID, generador local sin imprimir secretos, adaptador FCM desactivado sin credenciales y pruebas simuladas. |
| T8.2f | Worker pg-boss por empresa, avisos genéricos, derechos actuales, reintentos acotados y limpieza 404/410; integración con transporte simulado. |
| T8.2g | Lectura reactiva por contexto y destinatario, retiro por acceso, respuestas tardías y recarga sin red; pruebas app. |
| T8.2h | Bandeja diferida desde Más, filtros, lectura y destinos autorizados; seis capturas, teclado y axe. |
| T8.2i | Suscripción solo tras un toque, estado y retiro, PWA y casos sin soporte o credenciales; seis capturas y E2E simulado. |
| T8.2j | Build, pruebas generales, integraciones, E2E pertinentes, comandos y CI; guía, decisiones y retoma tras verde. |

La ampliación solicitada durante este lote autoriza otras diecinueve tareas
después de T8.2j, continuando desde T8.3. Su desglose se registra antes del código,
tras revisar qué entregables nativos y de privacidad existen. No se repiten
Inicio, panel, recordatorios, notificaciones ni administración ya terminados.

## Diecinueve entregas T8.3a-s: Android (sesión 64)

Ampliación autorizada tras las diez entregas de notificaciones. Desglose previo,
una tarea por commit local. Cada parte exige lint, tipos, detector y pruebas
del alcance verdes. Las vistas exigen seis capturas revisadas y axe. No se
reinstalan herramientas, publican paquetes ni envían avisos externos.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.3a | Configurar identidad estable, origen local HTTPS y política de empaquetado; inventariar SDK/JDK/Studio sin reinstalar herramientas y documentar requisitos. |
| T8.3b | Instalar la plataforma compatible exacta y generar android con cap add; revisar plantilla y sincronización, ignorar salidas y secretos. La plantilla generada constituye una sola unidad aunque incluya más de quince archivos. |
| T8.3c | Scripts Node de sync y debug con rutas portables, build previo, fallos claros y sin instalar en dispositivos; pruebas de ejecución y argumentos. |
| T8.3d | Configuración explícita por build, validación estricta, PWA de mismo origen y cabeceras existentes; rechazar orígenes inseguros y no capturar credenciales. |
| T8.3e | Integrar Network con RedService y política de ahorro, conservar web y retirar listeners; probar desconexión y respuestas tardías. |
| T8.3f | Integrar App con primer plano y sincronización existente, sin duplicar motores ni el botón Atrás de Ionic; pruebas de lifecycle y limpieza. |
| T8.3g | Usar Preferences solo para tema, tamaño y ahorro, con espejo de primer pintado; no guardar tokens ni datos de negocio y probar carreras/fallos. |
| T8.3h | Sincronizar StatusBar con claro, oscuro y Sistema; carga solo nativa, fallos controlados y pruebas con plugin sustituido. |
| T8.3i | Configurar SplashScreen sobria y retirarla al abrir la app, con salida acotada ante fallos; comprobar que web no carga el plugin. |
| T8.3j | Integrar Share y caché privada Filesystem en el flujo PDF existente, nombre seguro y limpieza; pruebas sin compartir externamente. |
| T8.3k | Validar google-services local y appId, ignorarlo en Git y generar solo una bandera pública; sin archivo válido el transporte permanece apagado. |
| T8.3l | Integrar PushNotifications con permiso explícito, timeout, token solo en memoria y retiro; pruebas de denegación, fallo y llamadas tardías. |
| T8.3m | Reutilizar registro de dispositivos y preferencias push para FCM, comprobar cuenta y sesión; seis capturas, teclado y pruebas de permisos sin proveedor real. |
| T8.3n | Aceptar únicamente el destino fijo de bandeja, revalidar sesión y permisos actuales, retirar listeners y no mostrar datos privados; pruebas simuladas. |
| T8.3o | Excluir sesiones, IndexedDB y archivos privados de respaldo/transferencia Android, revisar permisos y tráfico HTTPS; conservar el almacén seguro existente. |
| T8.3p1 | Recursos nativos desde tokens y trazo N, referencias y pruebas del generador; controles y commit. |
| T8.3p2 | Vista de recursos en tres tamaños y dos temas, seis capturas revisadas; controles y commit. |
| T8.3q | Sincronizar y compilar APK debug local con SDK instalado; ejecutar comprobaciones Gradle posibles y documentar verificaciones de Studio/dispositivo pendientes. Sin firma de publicación ni instalación. |
| T8.3r | Build, pruebas generales, suites de notificaciones/sesión/compartir y E2E pertinentes; capturas y revisión visual de cambios de interfaz, sin servicios externos. |
| T8.3s | Documentar sync, debug, servidor HTTPS, FCM opcional, firma y respaldo aparte de llaves; resultados y límites reales, README/decisiones/retoma tras controles verdes. |

T8.3p se divide antes de implementarla por el volumen conjunto de recursos y
capturas. Las diecinueve entregas autorizadas conservan su alcance; marca tiene
dos partes y dos commits, conforme a la regla de tareas grandes.

El 27 oct 2026 el usuario autorizó terminar Android y continuar con otras
quince tareas. Registrar ese desglose desde T8.4 después de T8.3s.

**T8.3t Túnel temporal para Android en desarrollo.** Entregables: script Node
que inicia un Quick Tunnel HTTPS de Cloudflare hacia la API local, detecta su
origen temporal, lo entrega solo al proceso de compilación Android y conserva
el túnel activo hasta que la persona lo detenga. Agregar un comando de pnpm,
documentar el requisito de `cloudflared` y cubrir el análisis de la URL sin
contactar servicios externos. Hecho cuando: el comando rechaza una URL inválida
o la ausencia de `cloudflared` con un diagnóstico claro, usa el origen HTTPS
detectado para `android:debug` y no escribe URLs temporales en archivos
versionados.

## Quince entregas T8.4a-o: privacidad (sesión 65)

Desglose autorizado después del cierre Android. Una tarea a la vez; dividir
antes de implementar si rebasa unos quince archivos. Datos y pruebas sintéticos;
textos jurídicos como borradores. Las pruebas n preceden a la documentación o.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.4a | Reutilizar contratos existentes, validar configuración pública mínima y generar borrador legible sin HTML. Pruebas de campos, límites y texto; registrar fuentes jurídicas vigentes sin afirmar cumplimiento. |
| T8.4b | Persistir configuración y versiones con RLS, permiso y conflicto; consulta privada y publicación explícita de una copia mínima, revocable. Integraciones de dos empresas y acceso público sin datos privados. |
| T8.4c | Formulario de configuración, vista previa y aviso público, copia de texto y estado de publicación con confirmación. Seis capturas por vista, axe, permisos, errores y E2E. |
| T8.4d | Ampliar consentimiento existente a cliente o usuario con FK compuesta, finalidad, versión de aviso y retiro trazable; registrar entrega del aviso sin inferir consentimiento. Pruebas RLS y oposición. |
| T8.4e | Mostrar entrega, finalidades y revocación desde su ficha con autorización actual; oposición inmediata sin reenviar mensajes. Confirmaciones, seis capturas, teclado y E2E. |
| T8.4f | Solicitud privada por cliente o usuario con estados, plazo operativo revisable, versión y resolución. Reutilizar esquemas; creación/listado/detalle con RLS, auditoría e integraciones. |
| T8.4g | Vista de solicitudes con filtros, fechas, creación y detalle, sin datos personales en URLs salvo identificadores. Estados, errores, permisos y seis capturas/E2E. |
| T8.4h | JSON y PDF legible de datos del cliente autorizado, relacionados dentro de su empresa y sin datos de terceros ni secretos; alcance, límites, auditoría e integraciones. |
| T8.4i | Descargar exportación desde solicitud, rectificar con formulario existente y registrar respuesta/resolución con versión. Teclado, errores, captura conservada y seis capturas/E2E. |
| T8.4j | Bloqueo, oposición y revocación transaccionales autorizados, sin alterar documentos monetarios; cortar recordatorios y descargas operativas, conservar evidencia. Integraciones y rollback. |
| T8.4k | Confirmaciones específicas de bloqueo/oposición/revocación y resultado en cliente/solicitud, sin acciones destructivas automáticas al cerrar una solicitud. Seis capturas, roles y E2E. |
| T8.4l | Programación explícita con fecha/motivo, proceso acotado por empresa y anonimización tras conservación revisada. Mantener documentos mínimos y saldos, retirar texto/adjuntos personales operativos y probar idempotencia/aislamiento. |
| T8.4m | Reutilizar GET /bitacora con vista autorizada y paginada; persistir incidentes privados con RLS y control de versión. Vistas y pruebas sin avisar a terceros ni inventar incidentes reales. |
| T8.4n | ARCO de extremo a extremo, exportación, bloqueo, oposición que detiene avisos y anonimización con historia monetaria conservada. Regresión general, E2E y controles antes de documentación. |
| T8.4o | Tras n, completar PRIVACIDAD.md e INCIDENTES.md, roles, retención, proveedores, respaldos y procedimientos marcados como borrador jurídico. README, modelo, decisiones y punto de retoma coherentes. |

T8.4c se divide antes del código por el volumen de dos vistas y sus capturas.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.4c1 | Formulario privado con vista previa, copia, guardado y publicación/retiro confirmados; contexto y captura protegidos ante error, seis capturas revisadas, axe y E2E. |
| T8.4c2 | Página pública diferida y enlace del aviso, sin sesión; muestra solo publicación, retiro impide consulta y borrador no se filtra. Seis capturas revisadas, axe y E2E. |

## Veinte entregas desde T8.4f (sesión 67)

Ampliación autorizada por el usuario. Se dividen las tareas pendientes f-o sin
repetir a-e. Pruebas n antes de documentación o; una entrega por commit local.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.4f1 | Contratos estrictos reutilizados y fecha orientativa de veinte días hábiles, con calendario revisable y pruebas de borde. |
| T8.4f2 | Tabla y relaciones compuestas con RLS; alta idempotente por identificador y lista/detalle privados, auditoría e integraciones. |
| T8.4f3 | Transiciones, identidad verificada, revisión de fecha y ampliación única con motivo; historial inmutable, versión y rollback probados. |
| T8.4g1 | Lista con filtros y creación por cliente o usuario; captura protegida, seis capturas, teclado y E2E. |
| T8.4g2 | Ficha con titular, descripción, plazo e historial, enlace desde cliente; seis capturas y E2E de contexto/acceso. |
| T8.4h1 | Datos mínimos del cliente y relacionados propios, identidad verificada y auditoría; límites, RLS y pruebas de terceros. |
| T8.4h2 | PDF legible en claro de la misma proyección autorizada, sin metadatos internos; validación del documento e integración. |
| T8.4i1 | Descargar JSON/PDF desde solicitud y abrir edición existente; errores, autorización, seis capturas y E2E. |
| T8.4i2 | Identidad, fecha, ampliación y resolución confirmadas desde la ficha, captura conservada; seis capturas y E2E. |
| T8.4j1 | Bloqueo y revocación por finalidad transaccionales con versión y auditoría, sin tocar dinero; integraciones. |
| T8.4j2 | Comprobar y reforzar protección en CRM, ventas, sync y recordatorios ante bloqueo, con regresión y rollback. |
| T8.4k | Bloquear, retirar contacto y revocar explícitamente desde solicitud/ficha, sin ejecutar acciones al cerrar; seis capturas y E2E. |
| T8.4l1 | Fecha y motivo explícitos, revisión humana declarada y cancelación versionada, RLS y pruebas; sin plazo legal inventado. |
| T8.4l2 | Proceso acotado por empresa tras fecha revisada, conserva evidencia monetaria y retira datos operativos; idempotencia e integración. |
| T8.4l3 | Programar, consultar y retirar programación con confirmaciones y límites visibles; seis capturas y E2E. |
| T8.4m1 | Reutilizar GET /bitacora con filtros y cursor; dueño/contador, seis capturas, teclado y E2E. |
| T8.4m2 | Persistir incidentes con RLS, fechas y versión; roles, auditoría, integraciones y sin envío de avisos. |
| T8.4m3 | Lista, captura y seguimiento privados con errores y confirmación; seis capturas y E2E sin avisar a terceros. |
| T8.4n | Flujo ARCO completo y regresión general/API/E2E, capturas pertinentes y CI en verde antes del cierre documental. |
| T8.4o | Tras n: PRIVACIDAD.md, INCIDENTES.md, modelo, README, decisiones y punto de retoma; main limpio sin push. |

## Seis entregas de autenticación con Google (T8.6)

Ampliación solicitada por el usuario para inicio de sesión mediante OAuth2 de Google.
Se divide en seis entregas verificables con una tarea y un commit por entrega.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.6a | Contratos estrictos de intercambio y respuesta Google OAuth2 en shared; validación de entorno opcional con variables GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET sin bloquear entornos locales sin credenciales. Pruebas shared y de entorno verdes. |
| T8.6b | Migración PostgreSQL y modelo Prisma para vincular google_id opcional y único en la tabla global usuario; pruebas de unicidad y RLS en base de datos. |
| T8.6c | Servicio y controlador API (POST /auth/google) que verifica la firma criptográfica del ID Token o intercambio de código, valida correo verificado, vincula o crea el usuario, emite sesión multiempresa con refresh token rotatorio y audita en bitácora. Pruebas unitarias e integrales. |
| T8.6d | Botón e integración en la vista de login de la PWA (Ionic) respetando el sistema de diseño (SVG sobrio, sin emojis, tokens de color de Núcleo), integración con Google Identity Services (GIS) y manejo de errores de red y cuentas no vinculadas. Pruebas de vista y E2E. |
| T8.6e | Adaptador para Capacitor / Android para inicio de sesión con Google (mediante Custom Tabs o plugin nativo), captura segura del token y almacenamiento del refresh token en SecureStorage. |
| T8.6f | Pruebas integrales de flujo completo (registro nuevo, vinculación de usuario existente, token inválido/expirado, rechazo sin email_verified) y cierre documental de T8.6. |

## Experiencia de bienvenida, ayuda contextual y navegación (T8.7)

Ampliación solicitada por el usuario antes de la Fase 9 para mejorar la usabilidad inicial de la interfaz.

| ID | Entregable y hecho cuando |
| --- | --- |
| T8.7 | Guía de bienvenida para usuarios nuevos con 4 pasos clave y opción de omitir, reabrible desde Ajustes; ayuda contextual con icono outline en formularios no obvios y refuerzo de estados vacíos; navegación más clara con etiquetas visibles, migajas de pan en cabeceras y sección activa destacada. Capturas en claro y oscuro en docs/capturas/T8.7/, prueba E2E de Playwright y revisión contra lista negra 6.5 limpia. |

## Guía visual y señalización de la interfaz (T-gv1 a T-gv3)

Ampliación aprobada por el usuario en noviembre de 2026 basada en `docs/guia-visual.md`. Introduce señalización visual sobria para la orientación diaria, estados críticos de documentos y cobranza, indicadores de sincronización y jerarquía de información, sin dependencias externas ni librerías pesadas.

| ID | Entregable y hecho cuando |
| --- | --- |
| T-gv1 | Primer lote (alto impacto, bajo esfuerzo): iconos únicos por destino en `destinos.ts` e `iconos.ts`; insignias numéricas de cambios pendientes en navegación móvil ("Más") y menú lateral ("Sincronización"); agrupación de destinos en "Más" por grupo (Operación, Catálogo, Sistema); paleta semántica completa de 14 estados en `nu-estado-etiqueta`; importes y conteos vencidos en `--nu-danger` en Cobranza y `nu-estado-etiqueta` en estado de cuenta; tareas vencidas con aviso relativo e icono de paloma en botón completar; tendencia de ventas con flecha de dirección e importe destacado; unificación de componentes duplicados en `nu-estado-local`. Hecho cuando: lint, typecheck, check:emoji y pruebas unitarias pasan sin errores, build dentro de presupuesto de 800 kB, 28 capturas en claro y oscuro generadas en `docs/capturas/guia-visual-lote1/` y revisión limpia contra la lista negra de 6.5. |
| T-gv2 | Segundo lote (media prioridad): tarjetas de indicadores en el Panel en sustitución del `<dl>` de seguimiento; guía horizontal punteada y relleno en gráfica SVG de ventas sin librerías; línea de tiempo del cliente con icono por tipo de actividad (nota, WhatsApp, llamada, pago) y conector de 1 px; prioridad de tareas como chip de color + texto; etapa del cliente como chip; stepper visual de importaciones de 3 pasos; barra horizontal de existencias contra mínimo en inventario; ampliación de `nu-vacio` en listas; alternador de visibilidad de contraseña (UX-016) y formato legible de zona horaria en cobranza. Hecho cuando: controles, pruebas de interfaz y capturas en `docs/capturas/guia-visual-lote2/` en verde. |
| T-gv3 | Tercer lote (media/baja prioridad): puntos de alerta en navegación (cobranza e inventario bajo mínimo con validación estricta de permisos); suma de montos y contador en encabezados de etapa en Oportunidades; e insignia activo/inactivo en Productos. Hecho cuando: controles, pruebas y capturas en `docs/capturas/guia-visual-lote3/` en verde. |

## Negocio activo e identidad

**T-NEG.1 Perfil y logo.** Editar los datos comerciales y el logo desde Ajustes. Hecho cuando el dueño puede guardar en su negocio activo y otro negocio conserva su propio perfil.

**T-NEG.2 Moneda predeterminada.** Asignar la moneda del negocio a las operaciones nuevas y conservar la de sus documentos existentes. Hecho cuando el cambio se refleja en nuevas ventas y los saldos se consultan en su moneda.

- **T-NEG.2a.** Moneda de documentos y conversiones. Ajustar contratos y persistencia sin habilitar el selector hasta separar los pagos y saldos.
- **T-NEG.2b.** Pagos y agregados en la API. Conservar los pagos históricos y verificar la consulta y aplicación de pagos por moneda.
- **T-NEG.2c.** Consulta de Cobros por moneda y copia sin conexión.
- **T-NEG.2d.** Captura y presentación en Ventas. Conservar la moneda de la captura, reflejar la moneda propia de cada documento en las vistas y PDF.
  - **T-NEG.2d1.** Captura local, formularios y totales.
  - **T-NEG.2d2.** Listas, detalle y exportación de documentos.
- **T-NEG.2e.** Selección por dueño. Verificar el flujo completo desde Ajustes y conservar el historial.
- **T-NEG.2f.** Indicadores, corte y totales locales. Mostrar el importe en la moneda que usa el cálculo y separar los movimientos históricos.
- **T-NEG.2g.** Avisos de cobro y navegación. Mostrar el importe de cada nota en su moneda y mantener la selección al abrir el estado de cuenta o registrar el cobro.
- **T-NEG.2h.** Catálogo y ficha del cliente. Mostrar la moneda vigente en precios y saldos y conservar la moneda de cada documento en la ficha.

**T-NEG.3 Foto de Google.** Mostrar en la cuenta la foto obtenida durante el inicio de sesión con Google. Hecho cuando se refleja al entrar y las personas sin foto conservan sus iniciales.

**T-NEG.4 Interfaz de negocio y documentos.** Alinear Ajustes, captura y acciones de documentos con los controles táctiles y superficies del sistema de diseño.

- **T-NEG.4a.** Campos tonales, perfil del negocio y carga de logo. Revisar en claro y oscuro.
- **T-NEG.4b.** Iconos de PDF, descarga, compartir y WhatsApp. Verificar el significado visual y los flujos en Ventas y Cobros.
