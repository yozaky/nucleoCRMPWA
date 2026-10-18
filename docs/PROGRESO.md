# Progreso de Núcleo

Última actualización: 2026-10-18 · Sesión n.º 21

## Estado actual

- Tarea en curso: ninguna; T4.1c3b1 cerrada.
- Siguiente tarea: T4.1c3b2, detalle, edición y retirada de impuestos propios.
- Bloqueos: ninguno.

## Punto de retoma

Sesión 21: T4.1c3b EN CURSO. Inicio limpio en main y c3a cerrada en 9c82cef.
T4.1c3b1 HECHA: duodécima migración aplicada y repetida en ambas bases, metadatos
y autoría compuesta, DELETE retirado de nucleo_app, lecturas compatibles de siete
campos, versión real y retiradas por sync. 41 pruebas de estructura y 352 integraciones
generales aprobadas; también lint, tipos, detector, compilación y 1047 pruebas generales.
Verificar: pnpm db:validate; pnpm lint; pnpm typecheck; pnpm test; pnpm test:db;
pnpm check:emoji. Sigue b2 con detalle versionado y mutaciones propias. No modificar
el contrato histórico de lista/alta ni la unicidad de claves, incluidas retiradas.
Archivos sin commit: ninguno después del commit con [T4.1c3b1]; sin bloqueos.
Se divide antes de implementar por alcance: b1 persistencia, privilegios, compatibilidad
de lecturas y tombstones; b2 contratos de detalle y mutación, endpoints y pruebas HTTP.
Se añadirá una migración de metadatos, detalle con versión y mutaciones propias,
conservando las proyecciones de siete campos de GET/lista, POST y sync.
Falta b2: implementar detalle, PATCH/DELETE con versión, permisos y auditoría, probar y cerrar.

T4.1c3 EN CURSO, dividida antes de implementar porque Impuesto aún es un catálogo
mixto sin versión ni borrado lógico. c3a incorpora alta propia con contrato estricto,
permisos, auditoría y protección de las filas del sistema; c3b completará persistencia
de versión/borrado lógico, edición y retirada propias con sus lecturas y contratos.
T4.1c3a HECHA: POST /impuestos con contrato estricto, validación decimal, permisos,
empresa de sesión y auditoría atómica. Una clave propia duplicada devuelve 409 sin
sobrescribir; las filas globales permanecen intactas. Bootstrap/pull existentes
ya incorporan altas propias. Cincuenta pruebas de contrato y 18 HTTP/SQL nuevas.
Verificación: pnpm lint, pnpm typecheck, pnpm test (1047: 366 shared, 272 API,
387 Angular y 22 herramientas), pnpm check:emoji y compilación de API en verde.
Node --test --test-concurrency=1 scripts/impuestos.integration.mjs
scripts/catalogos.integration.mjs scripts/categorias.integration.mjs
scripts/sync-lectura.integration.mjs scripts/openapi.integration.mjs: 76 aprobadas.
Sigue T4.1c3b: decidir y añadir columnas de versión/borrado lógico a Impuesto,
revisar contratos y consumidores de sus siete campos, políticas/siembra y lectores
de sincronización; luego endpoints de edición/retirada con concurrencia e aislamiento.
Dividir c3b antes de implementar si supera quince archivos. No modificar migraciones
históricas ni abrir escrituras sobre filas globales. Sin bloqueos ni decisiones externas.
No anunciar el CRUD de impuestos completo hasta terminar c3b.

Sesión 20: T4.1c2 HECHA. CRUD con contratos/OpenAPI, permisos, versión, auditoría
y borrado lógico. Bloqueo transaccional por empresa y CTE impiden ciclos profundos
y concurrentes; el borrado exige reasignar hijas/productos activos. Sin interfaz nueva.
Veintiocho pruebas compartidas nuevas y 24 HTTP/PostgreSQL de categorías aprobadas.
T4.1c3a continúa el alta de impuestos y c3b conserva la mutación propia pendiente.
T4.1d debe compartir el bloqueo nucleo:categorias:<empresa_id> al asignar productos;
T4.1f conserva lectores de categorías. No reimplementar RLS ni sincronización existente.

T4.1 EN CURSO, dividida antes de implementar por alcance: a persistencia del grupo D;
b InventarioService; c catálogos auxiliares; d productos/consulta/límites;
e almacenamiento/imágenes; f descarga por sync y cierre de la ficha.
T4.1c EN CURSO, dividida antes de implementar: c1 consultas de unidades/impuestos,
c2 categorías, c3 impuestos propios y c4 almacenes. Globales solo de consulta.
T4.1c1 HECHA: GET /unidades y /impuestos con permisos, búsqueda literal/sin acentos
y por parecido, cursor por UUID, contratos públicos y aislamiento de impuestos.
Diez pruebas nuevas de contrato y quince HTTP/SQL de roles, acceso y OpenAPI.
T4.1b HECHA (065706f): InventarioService, contrato compartido y existencia en una transacción.
Normaliza decimales/fechas, bloquea por empresa, conserva el resultado al reintentar,
rechaza claves reutilizadas y controla negativos, reversas y overflow. Sin endpoints.
Pruebas: 29 nuevas del contrato y 16 de PostgreSQL; 11 regresiones de contexto/OpenAPI.
T4.1a HECHA (ddcadc0): undécima migración aplicada dos veces en ambas bases; cuatro tablas
nuevas, modelos Prisma y siete pruebas nuevas (39 de estructura en total).
Después siguen T4.1c3 (impuestos propios) y c4 (almacenes). No abrir unidades globales
a escritura. La limpieza sintética como migrator ya incluye productos/categorías;
ampliarla cuando se agreguen datos de tablas nuevas sin DELETE para nucleo_app.
T3.4 HECHA: f0a4bcb. T3.3 y sus partes HECHAS: 3ee143c.
La fase 3 queda cerrada: motor, sesión, estado, bandeja, contador y E2E real,
incluidas pérdida de respuesta, doble envío y dos sesiones con relojes opuestos.
T4.1c–f conserva catálogos, productos, imágenes y lectores de sincronización.
No rehacer MotorSync, ColaSync, los manejadores de clientes ni el arnés real.

Cierres de la sesión anterior: T3.3c3b1 24c8e59 (activación), T3.3c3b2 77f99aa
(contador), T3.3d1 153aa11 (estado), T3.3d2 d097f2e (bandeja) y T3.3d3 3ee143c.
T4.1a está registrada en ddcadc0, T4.1b en 065706f, T4.1c1 en f88dd36 y T4.1c2
en e29b146. El hash de T4.1c3a se obtiene del último commit con [T4.1c3a],
según la convención de este documento.

SyncService ya está activo tras restaurar sesión, regresar al primer plano,
recuperar red y crear una operación. Reutiliza ProgramadorSync/MotorSync, agrupa
cambios dos segundos y respeta esperas de 2/5/15/60 y 429 incluso ante petición
manual. Pausa al ocultar, desconectar o retirar ámbito, ignorando respuestas tardías.
Web Locks mantiene exclusión durante todo el ciclo; en nativo sin esa API se
coordina dentro de la misma WebView (verificación en dispositivo pendiente de T8.3).
La recuperación de auth local solo se intenta ante un evento explícito.
Persistencia se solicita una vez, sin bloquear el uso si se niega.

BaseLocal v2, DatosSesion, descargas atómicas, cola causal y las doce migraciones
ya están implementadas. No alterar sus garantías ni el aislamiento RLS. La copia
de lectura guarda derechos mínimos, sin perfil ni tokens; sin JWT solo permite
consulta. Cerrar/revocar limpia IndexedDB y advierte antes de descartar pendientes.
Cambiar derechos retira lecturas y conserva propuestas; cambiar solo consumo no
invalida el ámbito. Reutilizar datos/sesión y los enlaces de cierre/recarga de main.

/sincronizacion está disponible desde Más y menú lateral. Muestra estado y conteos
reales, botón manual y bandeja paginada de errores con lista móvil/tabla de escritorio.
La franja muestra el total pendiente sin red. La bandeja entrega resúmenes sin
datos personales y solo reintenta fallas transitorias de cliente con escritura,
permiso y capacidad vigentes; conserva op_id, contenido, versiones y dependencias.
Rechazos/conflictos no se reenvían automáticamente. La edición de propuestas se
integrará con los formularios de T4.4, sin modificar el contenido de un op_id usado.
Ajustes suma descargas de Resource Timing y cuerpos UTF-8 de push por intento,
sin duplicar respuestas; solo conserva mes/bytes y explica que es aproximado.

T3.3d3 ya prueba captura sin red y reconexión con API/PostgreSQL reales en seis
vistas y dos pestañas. Comprueba ausencia previa en servidor, una sola fila y
comprobante finales, copias locales sincronizadas y exclusión de pushes.
El arnés /dev/sync usa el repositorio real y requiere acceso de escritura; se
excluye del producto y se compila en tmp para la prueba. No sustituye la UI de
clientes de T4.4. La variante --caos verifica pérdida de respuesta y reenvío exacto;
la suite de push verifica sesiones independientes/relojes opuestos y doble envío.
SQL confirma ausencia de duplicados y conservación de campos/resultados. El E2E limpia solo sus datos
sintéticos de nucleo_test y sus temporales dentro del repositorio.

Verificación de cierre: pnpm lint, pnpm typecheck, pnpm test (969: 288 shared,
272 API, 387 Angular y 22 herramientas), pnpm check:emoji y pnpm build.
T4.1a añade pnpm db:validate y pnpm test:db: 276 integraciones aprobadas,
incluidas 39 de estructura. La migración se aplicó y repitió en ambas bases.
E2E: node --test --test-concurrency=1 scripts/sync.e2e.mjs.
Capturas: node scripts/sync.e2e.mjs --capturas; seis vistas revisadas en
docs/capturas/T3.3d3. Variantes de estado/bandeja: node scripts/verificar-estado-sync.mjs
y la misma orden con --revision. Los tres flujos están registrados en CI.
Los E2E anteriores de acceso, PWA/sesión local, Ajustes y escritorio quedaron verdes
al cerrar sus partes. La PWA mantiene el API fuera de CacheStorage.
T3.4: node scripts/sync.e2e.mjs --caos y node --test --test-concurrency=1
scripts/sync-push.integration.mjs (24 pruebas) aprobados, junto con la regresión
normal de sincronización en seis vistas. Resultados detallados en DECISIONES.md.

Persistencia actual: 39 tablas y doce migraciones; PostgreSQL local en 5432,
roles nucleo_migrator/nucleo_app y bases nucleo_dev/nucleo_test. Conexiones en .env
ignorado; no imprimir secretos. App Angular 21/TS 5.9, API/shared TS 6.0.3,
Node 22.20 y pnpm 11.25.0. No agregar dependencias sin verificar compatibilidad.

Consultar docs/DATOS_LOCALES.md, docs/SINCRONIZACION.md, docs/DECISIONES.md,
docs/TAREAS.md y docs/promp.md para los contratos y trabajo siguiente.
Las fases 4 a 9 siguen pendientes según la tabla: no anunciar el MVP terminado.
T4.1b: node --test --test-concurrency=1 scripts/inventario.integration.mjs
scripts/tenant.integration.mjs scripts/openapi.integration.mjs (27 aprobadas).
T4.1c1: node --test --test-concurrency=1 scripts/catalogos.integration.mjs
(15 aprobadas). Sin cambios de interfaz que requieran capturas nuevas.
Regresión final de la sesión: pnpm test:db (incluye pnpm build), 307 integraciones
aprobadas. pnpm lint, pnpm typecheck, pnpm test (969) y pnpm check:emoji en verde.
Sesión 20: pnpm lint, pnpm typecheck, pnpm test (997: 316 shared, 272 API,
387 Angular y 22 herramientas) y pnpm check:emoji aprobados. Categorías: node --test
--test-concurrency=1 scripts/categorias.integration.mjs (24 aprobadas). También
48 integraciones iniciales de categorías/catálogos/contexto/OpenAPI aprobadas.
Compilación de producción aprobada. Regresión final completa: 331 integraciones
PostgreSQL/HTTP en verde; la primera ejecución tuvo una falla que no se reprodujo
al repetir la suite completa sin compilaciones concurrentes.
El entorno restringido impide red/localhost; pnpm y las integraciones se verifican
con ejecución autorizada fuera de ese aislamiento. No cambiar versiones por ello.
Archivos sin commit: ninguno tras el commit con [T4.1c3a]. Sin bloqueos externos,
decisiones pendientes, push, remotos nuevos ni despliegue. Mantener main.

## Tareas

| ID       | Tarea                                       | Estado    | Commit    | Notas                                                                                                                             |
| -------- | ------------------------------------------- | --------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- |
| T0.1     | Crear el repositorio                        | HECHA     | d14c8c4   |                                                                                                                                   |
| T0.2     | Persistir este prompt                       | HECHA     | dc93125   | 60 tareas e instrucciones literales.                                                                                              |
| T0.3     | Verificar el entorno                        | HECHA     | 52dca12   | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                              |
| T0.4     | Calidad de código                           | HECHA     | 04bcb95   | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                             |
| T0.5     | Base de datos local                         | HECHA     | 3e1313e   | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                             |
| T0.6     | CI y plantillas de GitHub                   | HECHA     | 9d7d0ff   | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                             |
| T0.7     | Plantillas de infraestructura               | HECHA     | 4902417   | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.        |
| T1.1     | Paquete compartido                          | HECHA     | 1e3afe4   | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                                 |
| T1.1a    | Reglas puras y utilidades compartidas       | HECHA     | 1cf6c8b   | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                    |
| T1.1b    | Esquemas de dominio y entradas de API       | HECHA     | 1e3afe4   | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.                |
| T1.2     | Base del API                                | HECHA     | 7c2c027   | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                          |
| T1.2a    | Arranque y configuración del API            | HECHA     | 878bc60   | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.              |
| T1.2b    | Seguridad HTTP, errores y observabilidad    | HECHA     | 7c2c027   | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente.     |
| T1.3     | Esquema y migración inicial                 | HECHA     | bc7ab4e   | Completadas las partes a, b y c con migración, siembra y consultas reales en ambas bases.                                         |
| T1.3a    | Prisma y esquema inicial                    | HECHA     | 8a95064   | Esquema validado, cliente CommonJS generado y herramientas seguras probadas.                                                      |
| T1.3b    | Migración inicial y pruebas de base         | HECHA     | 3a4d2fd   | Aplicada dos veces en ambas bases; diez pruebas reales de estructura, triggers, permisos y RLS aprobadas.                         |
| T1.3c    | Siembra y conexión Prisma del API           | HECHA     | bc7ab4e   | Cuatro planes y catálogos en ambas bases, Prisma como nucleo_app, siembra idempotente y CI preparada; 377 pruebas aprobadas.      |
| T1.4     | RLS y contexto de empresa                   | HECHA     | be6cd88   | Contexto CLS, transacción por petición, aislamiento y concurrencia real, rollback del controlador/serialización y pool sin fugas. |
| T1.5     | Autenticación                               | HECHA     | d01b92b   | Siete partes completas; registro, sesiones, recuperación y perfil comprobados con 511 pruebas.                                    |
| T1.5a    | Seguridad y correo local                    | HECHA     | 726fcea   | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                    |
| T1.5b    | Persistencia para registro                  | HECHA     | 6c4231a   | Segunda migración en ambas bases; 30 tablas, 29 pruebas PostgreSQL/HTTP aprobadas y comprobaciones en verde.                      |
| T1.5c    | Registro y verificación de correo           | HECHA     | ada0fb5   | Alta atómica, documentos versionados y verificación de un uso; 433 pruebas aprobadas y comprobaciones en verde.                   |
| T1.5d    | Acceso con bloqueo temporal                 | HECHA     | 7df721d   | Identidad global mínima, login, JWT/cookies, bloqueo y concurrencia real; 442 pruebas aprobadas.                                  |
| T1.5e    | Rotación y revocación de sesiones           | HECHA     | 84f21b3   | Rotación, reutilización, cierre actual/todos y protección de cookies; 458 pruebas aprobadas.                                      |
| T1.5f    | Recuperación de acceso                      | HECHA     | 6540d8d   | Recuperación de un uso, reenvío, bloqueo uniforme y carreras reales verificadas; 474 pruebas aprobadas.                           |
| T1.5g    | Guardia JWT y perfil de sesión              | HECHA     | d01b92b   | JWT verificado, vigencia real dentro de la transacción y perfil mínimo; 511 pruebas aprobadas.                                    |
| T1.6     | Autorización, capacidades y límites         | HECHA     | 5b6c532   | Derechos, matriz por rol, capacidades, modos y cupos transaccionales; 599 pruebas aprobadas.                                      |
| T1.6a    | Derechos vigentes y suscripción             | HECHA     | 675a3ac   | GET /empresa/suscripcion, ajustes/fechas/uso y aislamiento verificados; 555 pruebas aprobadas.                                    |
| T1.6b    | Autorización y alcance por rol              | HECHA     | 226634a   | Protección global, matriz, alcances, cobro opcional y límite por usuario completos.                                               |
| T1.6b1   | Autenticación global y membresía            | HECHA     | 6936ca2   | Protección por omisión y contexto con JWT/sesiones reales; verificaciones en verde.                                               |
| T1.6b2   | Permisos y alcance por rol                  | HECHA     | 7539a79   | 21 permisos por cuatro roles, alcance de clientes, /me y campos restringidos; 571 pruebas aprobadas.                              |
| T1.6b3   | Ajustes y límite por usuario                | HECHA     | 226634a   | Quinta migración aplicada y repetida en ambas bases, permisos y límites por usuario; 576 pruebas aprobadas.                       |
| T1.6c    | Capacidades y límites transaccionales       | HECHA     | 5b6c532   | Capacidades/modos y exclusión mutua por empresa comprobados con PostgreSQL real.                                                  |
| T1.6c1   | Capacidades y modos de acceso               | HECHA     | 6518b2a   | Capacidades/ajustes, lectura/exportación, gracia y aislamiento; 586 pruebas aprobadas.                                            |
| T1.6c2   | Cupos y concurrencia                        | HECHA     | 5b6c532   | Conteos, último cupo concurrente, lotes, bytes y rollback; 599 pruebas aprobadas.                                                 |
| T1.7     | Usuarios e invitaciones                     | HECHA     | 705d460   | Membresías, invitaciones y selección de empresa; 654 pruebas aprobadas.                                                           |
| T1.7a    | Consultar y editar membresías               | HECHA     | 8ff6bfc   | Listado y edición, RLS, cuotas y carreras de suspensión/último dueño; 617 pruebas aprobadas.                                      |
| T1.7b    | Invitaciones y aceptación                   | HECHA     | 002fee6   | Localizador protegido, correo local, credenciales, consentimiento y cupo atómicos.                                                |
| T1.7b1   | Persistencia de invitaciones                | HECHA     | b0c42cb   | Sexta migración, localizador protegido y políticas dentro de una transacción; 622 pruebas aprobadas.                              |
| T1.7b2   | Envío y aceptación de invitaciones          | HECHA     | 002fee6   | Diecisiete casos HTTP nuevos; 639 pruebas aprobadas, lint, tipos y detector en verde.                                             |
| T1.7c    | Selección de empresa                        | HECHA     | 705d460   | Consulta propia, cookies, rotación, aislamiento y concurrencia verificados; 654 pruebas aprobadas.                                |
| T1.8     | Bitácora de auditoría                       | HECHA     | bae01f3   | Persistencia inmutable, interceptor, consulta y autenticación; 695 pruebas aprobadas.                                             |
| T1.8a    | Persistencia de auditoría                   | HECHA     | 549e768   | Séptima migración repetida, RLS, privilegios y contratos; 661 pruebas aprobadas.                                                  |
| T1.8b    | Registro y consulta de auditoría            | HECHA     | 4c8ffb5   | Corrección de bloqueos, interceptor y consulta terminados.                                                                        |
| T1.8b1   | Referencia del actor sin bloqueo redundante | HECHA     | 3450619   | Octava migración repetida y prueba concurrente; 26 casos SQL pertinentes aprobados.                                               |
| T1.8b2   | Interceptor y consulta de auditoría         | HECHA     | 4c8ffb5   | Eventos seguros, filtros, roles, aislamiento y rollback; 686 pruebas aprobadas.                                                   |
| T1.8c    | Auditoría de autenticación                  | HECHA     | bae01f3   | Identidad comprobada, privacidad y rollback de accesos públicos; 695 pruebas aprobadas.                                           |
| T1.8d    | Contratos OpenAPI únicos                    | HECHA     | f6b45d6   | DTO por dominio, documento completo correcto y 39 pruebas HTTP pertinentes aprobadas.                                             |
| T2.1     | Crear la app                                | HECHA     | f998f7b   | Base, herramientas y rutas diferidas comprobadas.                                                                                 |
| T2.1a    | Base Ionic y compilación                    | HECHA     | 02c696b   | CLI, versiones compatibles, arranque, proxy, compilación y seis capturas revisadas.                                               |
| T2.1b    | Estructura, rutas y utilidades              | HECHA     | f998f7b   | Herramientas, fuente local y seis módulos diferidos.                                                                              |
| T2.1b1   | Herramientas y fuente local                 | HECHA     | 64c5663   | Tailwind/PostCSS sin preflight, CDK y fuente latina local; seis capturas y verificaciones en verde.                               |
| T2.1b2   | Rutas diferidas y páginas vacías            | HECHA     | f998f7b   | 696 pruebas, ocho rutas en ambos colores, build y seis capturas revisadas.                                                        |
| T2.2     | Tokens y paletas                            | HECHA     | 57963e9   | Tokens AA, escalas y mapeo Ionic/Tailwind; 483 pruebas y seis capturas revisadas.                                                 |
| T2.3     | Tema claro, oscuro y sistema                | HECHA     | caf18a5   | Arranque, persistencia, selector, teclado y build con CSP comprobados.                                                            |
| T2.3a    | Arranque, servicio de tema y CSP            | HECHA     | 4d9b6af   | Arranque sin Angular y build con CSP comprobados; 19 pruebas y seis capturas.                                                     |
| T2.3b    | Selector de tema en Ajustes                 | HECHA     | caf18a5   | Selección/recarga/teclado y error de guardado; seis capturas revisadas.                                                           |
| T2.4     | Navegación, layout e iconos                 | HECHA     | [T2.4b2b] | Componentes, menú adaptable, guardias, red y 18 capturas; 500 pruebas y cuatro comprobaciones de navegador en verde.              |
| T2.4a    | Componentes, iconos y galería               | HECHA     | e316c45   | Cinco componentes, galería excluida de producción, 24 capturas y verificaciones en verde. Diseño aprobado por el usuario.         |
| T2.4b    | Navegación y guardias de rutas              | HECHA     | [T2.4b2b] | Completadas b1, b2a y b2b; contrato de acceso preparado para T2.5.                                                                |
| T2.4b1   | Estado de acceso, guardias y red            | HECHA     | c69148d   | Once pruebas Angular; memoria sin tokens, guardias antes de cargar módulos y eventos de red. Sesión HTTP en T2.5.                 |
| T2.4b2   | Layout y navegación adaptables              | HECHA     | [T2.4b2b] | Menú móvil/escritorio, rutas protegidas y revisión visual completa.                                                               |
| T2.4b2a  | Layout y vista de desarrollo                | HECHA     | 068755d   | Menú móvil/escritorio, Más, red y doce capturas revisadas; teclado y seis vistas comprobados.                                     |
| T2.4b2b  | Integración de rutas protegidas             | HECHA     | [T2.4b2b] | Cinco pruebas Angular nuevas, 18 rutas, derechos limitados y producción sin vistas/datos sintéticos.                              |
| T2.5     | Cliente HTTP y sesión                       | HECHA     | 3842827   | Todas las partes completas; 601 pruebas, navegador y doce capturas revisadas.                                                     |
| T2.5a    | Cliente HTTP y errores                      | HECHA     | d55587a   | 24 pruebas nuevas; versión, esquemas, rutas y errores comprobados.                                                                |
| T2.5b    | Transporte seguro de sesión                 | HECHA     | 7a1820c   | Cookie web y almacén nativo, 22 pruebas nuevas y build comprobados.                                                               |
| T2.5c    | Renovación, integración y avisos            | HECHA     | 3842827   | Sesión en memoria, coordinación e integración cerradas.                                                                           |
| T2.5c1   | Sesión en memoria y renovación única        | HECHA     | 092bdc5   | 17 pruebas nuevas; concurrencia, derechos, cierre y limpieza comprobados.                                                         |
| T2.5c2   | Coordinación web, integración y avisos      | HECHA     | 3842827   | Dos pestañas, arranque, errores y avisos comprobados.                                                                             |
| T2.5c2a  | Coordinación entre pestañas                 | HECHA     | d936f91   | 15 pruebas nuevas; bloqueo web, canal en memoria y mensajes viejos comprobados.                                                   |
| T2.5c2b  | Integración HTTP, arranque y avisos         | HECHA     | 3842827   | Cliente activo con restauración y revisión visual.                                                                                |
| T2.5c2b1 | Integración de sesión e interceptores       | HECHA     | ab1160f   | 18 pruebas nuevas; renovación HTTP y cambios de contexto comprobados.                                                             |
| T2.5c2b2 | Arranque, avisos y revisión visual          | HECHA     | 3842827   | Cinco pruebas nuevas, doce capturas y verificaciones en navegador.                                                                |
| T2.6     | Pantallas de acceso                         | HECHA     | 3c4dd22   | Cuatro partes completas; 622 pruebas y ciclo real con API/nucleo_test aprobado.                                                   |
| T2.6a    | Inicio y cierre de sesión                   | HECHA     | ba234e3   | 124 pruebas Angular, teclado y errores en seis vistas; cierre respeta pendientes y comunica fallas remotas.                       |
| T2.6b    | Registro y documentos                       | HECHA     | 5b2c579   | 129 pruebas Angular, documentos versionados y 18 capturas revisadas.                                                              |
| T2.6c    | Verificación y recuperación                 | HECHA     | d59d424   | 138 pruebas Angular, cuatro rutas y 24 capturas revisadas.                                                                        |
| T2.6d    | E2E real de acceso                          | HECHA     | 3c4dd22   | Registro, verificación, login, renovación, recuperación y logout; CI preparada y seis capturas del reintento.                     |
| T2.7     | PWA                                         | HECHA     | 8232966   | Instalación, estructura sin red y actualización real aprobadas; 641 pruebas y 18 capturas revisadas.                              |
| T2.7a    | Estructura y caché PWA                      | HECHA     | 83fd19a   | Manifest/iconos, worker solo web, módulos diferidos, preview y prueba Chromium/sin red aprobados.                                 |
| T2.7b    | Instalación y actualizaciones               | HECHA     | 382862a   | 153 pruebas Angular, ayuda en Acceso/Más y doce capturas revisadas; cambio real en c.                                             |
| T2.7c    | Verificación PWA                            | HECHA     | 8232966   | Chromium instalable, API fuera de caché, actualización real en seis vistas, CI y regresión de acceso real aprobados.              |
| T2.8     | Ajustes                                     | HECHA     | d7b7e0d   | Preferencias, contador local, perfil, privacidad y cierre; 664 pruebas y 24 capturas revisadas.                                   |
| T2.8a    | Preferencias del dispositivo                | HECHA     | 765ab8d   | Escala 15 %, persistencia, pestañas, política de ahorro, CSP y seis capturas; 167 pruebas Angular aprobadas.                      |
| T2.8b    | Contador mensual de descargas               | HECHA     | ba569ad   | Diez casos nuevos, 177 pruebas Angular; medición local parcial, sin datos personales.                                             |
| T2.8c    | Pantalla y verificación de Ajustes          | HECHA     | d7b7e0d   | Teclado, persistencia/pestañas, contador del navegador, documentos y cierre en seis vistas; 18 capturas.                          |
| T2.9     | Vista de escritorio                         | HECHA     | 69071f1   | Composición y patrón adaptable, 672 pruebas, 32 capturas y verificación en cuatro anchos y ambas escalas.                         |
| T2.9a    | Composición de escritorio                   | HECHA     | 3e9228d   | Acceso/Más/Ajustes, foco, teclado y ancho variable; 16 combinaciones, 24 capturas revisadas.                                      |
| T2.9b    | Patrón adaptable de datos                   | HECHA     | 69071f1   | Lista/tabla con orden compartido, comparación decimal, cabecera fija y ocho capturas; galería completa aprobada.                  |
| T3.1     | Dexie y repositorios                        | HECHA     | 0f7304e   | Esquema/contexto y repositorios/cola terminados; 694 pruebas, tipos, lint, detector y build aprobados.                            |
| T3.1a    | Esquema local y contexto                    | HECHA     | 344eb5c   | Dexie v1, 25 entidades, outbox/meta; 183 pruebas Angular, lint, tipos y detector aprobados.                                       |
| T3.1b    | Repositorios reactivos y outbox             | HECHA     | 0f7304e   | Signals con DestroyRef, cliente con cola atómica, revisión/versión separadas y 22 pruebas locales.                                |
| T3.2     | API de sincronización                       | HECHA     | bc80248   | Contratos, persistencia, push y descarga cerrados; 739 pruebas generales y 268 integraciones aprobadas.                           |
| T3.2a    | Contratos y versión mínima                  | HECHA     | 083d181   | Contratos de push/bootstrap/pull, checkpoint y guardia 426; 733 pruebas, tipos, lint y build aprobados.                           |
| T3.2b    | Persistencia de sincronización              | HECHA     | 21ba52a   | Cliente/operacion_sync, RLS, FK, versión, inmutabilidad y Prisma; 225 integraciones en verde.                                     |
| T3.2c    | Push idempotente y primer manejador         | HECHA     | f90da66   | c1: 503f132; c2: push y primer manejador con 733 pruebas y 251 integraciones aprobadas.                                           |
| T3.2c1   | Versiones por campo y conteo real           | HECHA     | 503f132   | Metadatos internos y contador efectivo; 733 pruebas generales y 227 integraciones aprobadas.                                      |
| T3.2c2   | Endpoint push y primer manejador            | HECHA     | f90da66   | Registro, idempotencia, conflictos, permisos y cupos; 23 pruebas HTTP nuevas y OpenAPI.                                           |
| T3.2d    | Bootstrap, pull y cierre de API             | HECHA     | bc80248   | Lectores, contexto firmado, microsegundos, traslape y 17 integraciones nuevas; lint, tipos, pruebas y build en verde.             |
| T3.3     | Motor de sincronización                     | HECHA     | 3ee143c   | Motor activo, estado/bandeja/contador y captura sin red con API real; 930 pruebas y E2E en seis vistas aprobados.                 |
| T3.3a    | Aplicación local de descargas               | HECHA     | c1d3c91   | Dexie v2, copias oficiales/páginas atómicas, caja, borrados y cola preservada; 755 pruebas y regresión HTTP aprobadas.            |
| T3.3b    | Confirmación atómica de la cola             | HECHA     | 128d51b   | Selección y confirmación causales, incidencias y reconciliación; 776 pruebas generales aprobadas.                                 |
| T3.3c    | Motor e integración con sesión              | HECHA     | 77f99aa   | Motor activo con sesión/eventos, esperas, exclusión, persistencia y contador; T3.3d conserva UI/bandeja/E2E real.                 |
| T3.3c1   | Motor y transporte HTTP                     | HECHA     | dab283c   | Motor finito, transporte HTTP y 23 pruebas nuevas; lint, tipos, 799 pruebas, detector y build aprobados.                          |
| T3.3c2   | Contexto local y sesión                     | HECHA     | c000779   | Contexto/derechos, lectura sin red y proveedores activos; cierre/recarga protegidos y E2E de sesión local aprobado.               |
| T3.3c2a  | Ciclo de vida del contexto local            | HECHA     | f7b55f9   | Ámbitos/derechos, limpieza y enlace de preparación; 816 pruebas y regresión E2E real aprobadas.                                   |
| T3.3c2b  | Restauración y pendientes                   | HECHA     | c000779   | Cerradas b1 y b2; 850 pruebas generales y 18 capturas revisadas.                                                                  |
| T3.3c2b1 | Restauración de lectura local               | HECHA     | 9195f45   | Lectura sin credenciales, vigencia/contexto y 24 pruebas nuevas; 840 pruebas generales aprobadas.                                 |
| T3.3c2b2 | Avisos de pendientes y proveedores          | HECHA     | c000779   | Proveedores activos, consulta local, confirmaciones, PWA/actualización con cola preservada y regresiones aprobadas.               |
| T3.3c3   | Disparadores y coordinación                 | HECHA     | 77f99aa   | Programación, activación y contador terminados; 906 pruebas generales aprobadas.                                                  |
| T3.3c3a  | Coordinación y programación de sync         | HECHA     | 6dab156   | Agrupación, reloj monotónico, esperas, exclusión y cancelación; 27 pruebas nuevas, 877 generales y build aprobados.               |
| T3.3c3b  | Activación del motor y medición             | HECHA     | 77f99aa   | Activación y medición terminadas, con regresiones y capturas revisadas.                                                           |
| T3.3c3b1 | Activación con sesión y eventos             | HECHA     | 24c8e59   | Activación real, observación de cola, bloqueo y persistencia; 895 pruebas y E2E aprobados.                                        |
| T3.3c3b2 | Medición de envíos y contador               | HECHA     | 77f99aa   | UTF-8 por intento, descargas sin duplicar, 906 pruebas y seis capturas revisadas.                                                 |
| T3.3d    | Bandeja y E2E real de sincronización        | HECHA     | 3ee143c   | Estado, bandeja y captura/reconexión con API/PostgreSQL real terminados.                                                          |
| T3.3d1   | Estado visible y sincronización manual      | HECHA     | 153aa11   | Contadores/franja/pantalla, doce pruebas nuevas, 918 generales y seis capturas revisadas.                                         |
| T3.3d2   | Pendientes por revisar                      | HECHA     | d097f2e   | Bandeja, reintento transitorio seguro, nueve pruebas nuevas, 927 generales y seis capturas revisadas.                             |
| T3.3d3   | Captura y reconexión con API real           | HECHA     | 3ee143c   | Dos pestañas, seis vistas, SQL sin duplicados, arnés fuera de producción; tres pruebas de guardia nuevas y 930 generales.         |
| T3.4     | Pruebas de caos de sincronización           | HECHA     | f0a4bcb   | Pérdida de respuesta real, reenvío idéntico, doble envío y dos sesiones con relojes opuestos; 24 integraciones y E2E aprobados.   |
| T4.1     | API de catálogo e inventario base           | EN CURSO  |           | Dividida antes de implementar en seis partes verificables.                                                                        |
| T4.1a    | Persistencia de catálogo e inventario       | HECHA     | ddcadc0   | Once migraciones y 39 tablas; siete pruebas nuevas de catálogo, precisión, inmutabilidad y aislamiento (39 de estructura).        |
| T4.1b    | Registro idempotente de movimientos         | HECHA     | 065706f   | InventarioService; 29 pruebas de contrato y 16 integraciones de exactitud, concurrencia, negativos, reversas y rollback.          |
| T4.1c    | API de catálogos auxiliares                 | EN CURSO  |           | Dividida en lectura común, categorías, impuestos propios y almacenes.                                                             |
| T4.1c1   | Consultar unidades e impuestos              | HECHA     | f88dd36   | GET de unidades/impuestos; diez pruebas de contrato y quince HTTP con roles, cursor, búsqueda y RLS.                              |
| T4.1c2   | CRUD de categorías                          | HECHA     | e29b146   | Jerarquía concurrente sin ciclos, borrado lógico, versión, permisos y auditoría; 28 contratos y 24 integraciones nuevas.          |
| T4.1c3   | Administrar impuestos propios               | EN CURSO  |           | Dividida antes de implementar: alta propia y persistencia/edición/borrado lógico.                                                 |
| T4.1c3a  | Alta de impuestos propios                   | HECHA     | 9c82cef   | Alta estricta/auditada; 50 contratos y 18 integraciones nuevas; globales intactos y sincronización existente verificada.          |
| T4.1c3b  | Editar y retirar impuestos propios          | EN CURSO  |           | Dividida en persistencia/lecturas y detalle/mutaciones HTTP.                                                                      |
| T4.1c3b1 | Persistencia y descarga de impuestos        | HECHA     | cierre    | Metadatos, autores, privilegios y sync; 41 pruebas de estructura y 352 integraciones aprobadas.                                   |
| T4.1c3b2 | Detalle y mutaciones de impuestos propios   | PENDIENTE |           | Contratos, versión optimista, edición/retirada, permisos y auditoría.                                                             |
| T4.1c4   | CRUD de almacenes                           | PENDIENTE |           | Principal activo, borrado lógico, versión y permisos.                                                                             |
| T4.1d    | API de productos                            | PENDIENTE |           | CRUD, búsqueda, cursor, límites y protección de costos.                                                                           |
| T4.1e    | Imágenes y almacenamiento local             | PENDIENTE |           | Contrato StorageService, validación y compresión en servidor.                                                                     |
| T4.1f    | Descarga de catálogo por sincronización     | PENDIENTE |           | Lectores de catálogo y cierre de la ficha T4.1.                                                                                   |
| T4.2     | API de clientes                             | PENDIENTE |           | Reutilizar tabla cliente adelantada en T3.2b; faltan relaciones, búsquedas, endpoints y demás pruebas de la ficha.                |
| T4.3     | Importación de CSV y Excel                  | PENDIENTE |           |                                                                                                                                   |
| T4.4     | UI de clientes                              | PENDIENTE |           |                                                                                                                                   |
| T4.5     | UI de productos                             | PENDIENTE |           |                                                                                                                                   |
| T4.6     | UI de importación                           | PENDIENTE |           |                                                                                                                                   |
| T5.1     | API del CRM                                 | PENDIENTE |           |                                                                                                                                   |
| T5.2     | UI del CRM                                  | PENDIENTE |           |                                                                                                                                   |
| T5.3     | CRM sin conexión                            | PENDIENTE |           |                                                                                                                                   |
| T6.1     | API de cotizaciones y folios                | PENDIENTE |           |                                                                                                                                   |
| T6.2     | PDF de cotización                           | PENDIENTE |           |                                                                                                                                   |
| T6.3     | API de pedidos                              | PENDIENTE |           |                                                                                                                                   |
| T6.4     | API de notas de venta                       | PENDIENTE |           |                                                                                                                                   |
| T6.5     | UI de cotizaciones                          | PENDIENTE |           |                                                                                                                                   |
| T6.6     | UI de pedidos y notas de venta              | PENDIENTE |           |                                                                                                                                   |
| T7.1     | API de pagos y saldos                       | PENDIENTE |           |                                                                                                                                   |
| T7.2     | Recordatorios de cobro                      | PENDIENTE |           |                                                                                                                                   |
| T7.3     | UI de cobranza                              | PENDIENTE |           |                                                                                                                                   |
| T7.4     | API de inventario                           | PENDIENTE |           |                                                                                                                                   |
| T7.5     | UI de inventario                            | PENDIENTE |           |                                                                                                                                   |
| T7.6     | Notas de venta y pagos sin conexión         | PENDIENTE |           |                                                                                                                                   |
| T8.1     | Panel                                       | PENDIENTE |           |                                                                                                                                   |
| T8.2     | Notificaciones                              | PENDIENTE |           |                                                                                                                                   |
| T8.3     | Android con Capacitor                       | PENDIENTE |           |                                                                                                                                   |
| T8.4     | Privacidad                                  | PENDIENTE |           |                                                                                                                                   |
| T8.5     | Plan, uso y administración                  | PENDIENTE |           |                                                                                                                                   |
| T9.1     | Pruebas transversales                       | PENDIENTE |           |                                                                                                                                   |
| T9.2     | Rendimiento y datos                         | PENDIENTE |           |                                                                                                                                   |
| T9.3     | Accesibilidad y revisión visual             | PENDIENTE |           |                                                                                                                                   |
| T9.4     | Seguridad                                   | PENDIENTE |           |                                                                                                                                   |
| T9.5     | Respaldos y restauración                    | PENDIENTE |           |                                                                                                                                   |
| T9.6     | Documentación final                         | PENDIENTE |           |                                                                                                                                   |
| T9.7     | Datos de demostración                       | PENDIENTE |           |                                                                                                                                   |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.
- pnpm e2e:sesion; pnpm e2e:sesion --capturas; pnpm e2e:tema --produccion.
