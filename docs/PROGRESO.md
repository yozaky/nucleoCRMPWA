# Progreso de Núcleo

Última actualización: 2026-10-19 · Sesión n.º 39

## Estado actual

- Tarea en curso: ninguna; T4.5a completa.
- Siguiente tarea: T4.5b, formulario de alta y edición de productos en línea.
- Bloqueos: ninguno.

## Punto de retoma

T4.5a HECHA en [T4.5a]. Primera de las ocho entregas adicionales solicitadas tras
T4.4d e366eb3; faltan siete: T4.5b, c, d, e y T4.6a, b, c. Las particiones quedaron
registradas antes de código. T4.5 sigue EN CURSO; T4.6 PENDIENTE. Una tarea a la vez.

Productos está en /productos, en Más y lateral. Requiere inventario.ver y alguna
capacidad entre crm/ventas/inventario (mismo catálogo de T4.1f), sin exigir el módulo
de existencias. RequisitoAcceso admite algunaCapacidad. Las guardias se comprueban
antes de descargar la vista; las rutas reales se probaron con CRM básico, consulta,
exportación y sin permiso. No hay enlaces a formularios aún pendientes.

ListaProductos observa Dexie con contexto/época, identidad, contrato y derechos
actuales. Busca nombre sin acentos, SKU/código de barras; combina estado y tipo;
ordena nombre/precio con Decimal y desempate por id. Recorre índice de empresa y
retiene solo 51 resúmenes para páginas de 50; no descarga todo al componente.
Excluye bajas. Costo se omite sin costos.ver aunque exista en caché; null mantiene
sin capturar. Detecta datos con empresa/id incongruentes y los rechaza explícitamente
fuera del callback de cursor, que de otro modo podía ocultar una excepción.

Móvil/tableta usa CDK con filas de 112 px; escritorio, tabla semántica con cabecera
fija, orden y cifras a la derecha. Roles list/region/listitem correctos y costo
secundario en línea. Solo consulta: no hay escrituras ni outbox de catálogo.
PreparacionCrm se reutiliza para recursos técnicos de Ionic, sin abrir pantallas CRM.

Verificación: pnpm lint, pnpm typecheck, pnpm test (1513: 629 shared, 364 API,
496 Angular y 24 herramientas), build de app y pnpm check:emoji. Ocho pruebas nuevas
cubren páginas/empates/centavos, búsqueda fuera de página, filtros, costo, aislamiento,
contexto/capacidades y consulta viva sin cola. E2E con 125 productos en seis tamaños/
temas, sin red, páginas, nombre/SKU/código, filtros/orden con teclado, permisos, vacío
y axe sin fallas graves/críticas; seis capturas revisadas en docs/capturas/T4.5a.

```text
pnpm --filter app build
pnpm e2e:productos --capturas
pnpm lint
pnpm typecheck
pnpm test
pnpm check:emoji
```

Retomar T4.5b: formulario de productos con conexión obligatoria, ApiClient y
contratos productoCrear/Actualizar/Respuesta existentes. No crear repositorio de
escritura offline ni cola de productos. Leer unidades, impuestos y categorías del
catálogo local; precio/IVA, costo solo con costos.ver, tipo, control de inventario y
stock mínimo. Preservar imagen y campos no capturados al editar. Revalidar contexto,
versiones y derechos al guardar; invocar sincronización tras éxito para que la
lista siga leyendo solo Dexie. Guardo local de clientes no es el patrón de catálogo.

Archivos clave: data/lista-productos.ts, features/productos/productos.page.*,
core/acceso.service.ts, core/destinos.ts, core/negocio.routes.ts; scripts/fixtures-
productos.mjs y verificar-productos.mjs reutilizables. ApiClient ya ofrece request
con esquema y errores; no introducir otro cliente HTTP. T4.5c añadirá compresión/
subida privada de imagen; d categorías, e cierre real con alta e imagen.
T4.6 es asistente en tres entregas conforme a la tabla y API existente de T4.3.

Sin migraciones ni dependencias nuevas. No se modificó API o cuentas de desarrollo.
Archivos sin commit: ninguno tras [T4.5a]. Main limpio, sin push ni publicación.
Bloqueos y decisiones pendientes: ninguno.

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
| T4.1     | API de catálogo e inventario base           | HECHA     | cierre    | Persistencia, catálogos, CRUD, imágenes, cuota, inventario y sync completos; cierre en f.                                         |
| T4.1a    | Persistencia de catálogo e inventario       | HECHA     | ddcadc0   | Once migraciones y 39 tablas; siete pruebas nuevas de catálogo, precisión, inmutabilidad y aislamiento (39 de estructura).        |
| T4.1b    | Registro idempotente de movimientos         | HECHA     | 065706f   | InventarioService; 29 pruebas de contrato y 16 integraciones de exactitud, concurrencia, negativos, reversas y rollback.          |
| T4.1c    | API de catálogos auxiliares                 | HECHA     | 5d02c56   | Lectura común, categorías, impuestos propios y almacenes completos; lectores restantes en T4.1f.                                  |
| T4.1c1   | Consultar unidades e impuestos              | HECHA     | f88dd36   | GET de unidades/impuestos; diez pruebas de contrato y quince HTTP con roles, cursor, búsqueda y RLS.                              |
| T4.1c2   | CRUD de categorías                          | HECHA     | e29b146   | Jerarquía concurrente sin ciclos, borrado lógico, versión, permisos y auditoría; 28 contratos y 24 integraciones nuevas.          |
| T4.1c3   | Administrar impuestos propios               | HECHA     | 44080f3   | Alta, detalle, edición y retirada propias completas; globales protegidos.                                                         |
| T4.1c3a  | Alta de impuestos propios                   | HECHA     | 9c82cef   | Alta estricta/auditada; 50 contratos y 18 integraciones nuevas; globales intactos y sincronización existente verificada.          |
| T4.1c3b  | Editar y retirar impuestos propios          | HECHA     | 44080f3   | Persistencia y mutaciones HTTP completas en b1/b2.                                                                                |
| T4.1c3b1 | Persistencia y descarga de impuestos        | HECHA     | ad6a7d5   | Metadatos, autores, privilegios y sync; 41 pruebas de estructura y 352 integraciones aprobadas.                                   |
| T4.1c3b2 | Detalle y mutaciones de impuestos propios   | HECHA     | 44080f3   | Detalle/versiones, mutaciones, auditoría y sync; 21 pruebas generales nuevas y 33 HTTP de impuestos aprobadas.                    |
| T4.1c4   | CRUD de almacenes                           | HECHA     | 5d02c56   | Principal activo, versión, stock, auditoría y concurrencia; 17 contratos y 16 integraciones nuevas.                               |
| T4.1d    | API de productos                            | HECHA     | 0510e18   | Consultas y CRUD completos en d1/d2; costos, cuota real, relaciones y libro protegidos.                                           |
| T4.1d1   | Consultas de productos y costos             | HECHA     | 2e972d8   | GET, filtros, costos y aislamiento: 39 contratos y 17 integraciones nuevas aprobadas.                                             |
| T4.1d2   | Mutaciones y cuota de productos             | HECHA     | 0510e18   | CRUD, versiones, auditoría, cuota real y concurrencia: 13 contratos nuevos, 25 integraciones de mutaciones y regresión 426/426.   |
| T4.1e    | Imágenes y almacenamiento local             | HECHA     | f438ba2   | Dividida antes de implementar en almacenamiento/procesamiento y rutas autenticadas.                                               |
| T4.1e1   | Almacenamiento privado y procesamiento      | HECHA     | 35dc0ee   | Disco privado, imágenes regeneradas y configuración; 1183 pruebas y 52 integraciones focalizadas aprobadas.                       |
| T4.1e2   | Carga y consulta de imagen de producto      | HECHA     | f438ba2   | Dividida en persistencia/mantenimiento y rutas HTTP con cuota y asociación.                                                       |
| T4.1e2a  | Miniatura y mantenimiento de archivos       | HECHA     | 998fa6f   | 13 migraciones, cuota de ambas salidas y limpieza conservadora; 1186 pruebas y 80 integraciones aprobadas.                        |
| T4.1e2b  | Rutas de imagen de producto                 | HECHA     | f438ba2   | Multipart, lectura privada, asociación/versiones, permisos, cuota y auditoría.                                                    |
| T4.1f    | Descarga de catálogo por sincronización     | HECHA     | 074d70e   | Catálogo, costos protegidos y caché; 1192 pruebas, 475 integraciones y E2E real aprobados.                                        |
| T4.2     | API de clientes                             | HECHA     | a6e690c   | API, alcance, cuotas y sync completos; 1354 pruebas generales, 703 integraciones y tres E2E aprobados.                            |
| T4.2a    | Persistencia de relaciones de clientes      | HECHA     | fe50814   | Cuatro tablas con RLS y versiones; 1192 pruebas generales y 482 integraciones aprobadas.                                          |
| T4.2b    | Consultas y CRUD de clientes                | HECHA     | b289fb5   | CRUD, alcance/roles, búsqueda, cuota y versión; 1206 pruebas, 501 integraciones y E2E de caos aprobados.                          |
| T4.2c    | API de contactos, direcciones y etiquetas   | HECHA     | 5d6ad85   | CRUD de relaciones y catálogo completos; sincronización y regresión de cierre en T4.2d.                                           |
| T4.2c1   | API de contactos de clientes                | HECHA     | c2f72f0   | CRUD y acceso al padre completos; 1217 pruebas, 21 integraciones nuevas y regresión 522/522 aprobadas.                            |
| T4.2c2   | API de direcciones de clientes              | HECHA     | 22f5d20   | CRUD, cp textual, alcance y versiones; 1234 pruebas, 21 integraciones nuevas y regresión focalizada 136/136 aprobadas.            |
| T4.2c3   | API de etiquetas y asociaciones             | HECHA     | 5d6ad85   | Catálogo y asociaciones completos; identidad, versiones, permisos y concurrencia verificados.                                     |
| T4.2c3a  | Catálogo de etiquetas                       | HECHA     | d4b954e   | CRUD, alcance, nombres reservados y versiones; 1245 pruebas y 89 integraciones aprobadas.                                         |
| T4.2c3b  | Etiquetas de cada cliente                   | HECHA     | 5d6ad85   | Asignación/retiro/reactivación sin duplicados; 1258 pruebas y 179 integraciones aprobadas.                                        |
| T4.2d    | Sincronización de relaciones de clientes    | HECHA     | a6e690c   | Push, lectores y repositorios locales completos; regresión integrada aprobada en d4c.                                             |
| T4.2d1   | Push de contactos                           | HECHA     | d003967   | Conflictos por campo, idempotencia, bajas y reglas REST compartidas; 1268 pruebas generales y 156 integraciones aprobadas.        |
| T4.2d2   | Push de direcciones                         | HECHA     | 25b73e4   | Conflictos por campo, reenvíos y bajas con domicilio textual; 1283 pruebas generales y 202 integraciones aprobadas.               |
| T4.2d3   | Push de etiquetas y asociaciones            | HECHA     | cierre    | Completadas a catálogo y b asociaciones; lectores/adaptadores siguen en d4.                                                       |
| T4.2d3a  | Push del catálogo de etiquetas              | HECHA     | 7aea83c   | Conflictos por campo, nombres reservados y reglas REST compartidas; 1296 pruebas generales y 179 integraciones aprobadas.         |
| T4.2d3b  | Push de asociaciones cliente/etiqueta       | HECHA     | 848bb41   | Identidad por par, reactivación explícita e idempotencia; 1306 pruebas generales y 253 integraciones aprobadas.                   |
| T4.2d4   | Lectores, caché y cierre de clientes        | HECHA     | a6e690c   | Descarga, caché, comandos y regresión real completos; seis capturas revisadas.                                                    |
| T4.2d4a  | Descarga de relaciones y vigencia de caché  | HECHA     | 6a22cae   | Lectores y bajas heredadas con marcas de visibilidad; 1311 pruebas generales, 282 integraciones y E2E de caos aprobados.          |
| T4.2d4b  | Comandos y conciliación local de relaciones | HECHA     | 108da8d   | B1 en 079a26d y b2 en 108da8d: contactos, direcciones, etiquetas y asociaciones locales completos.                                |
| T4.2d4b1 | Comandos de contactos y direcciones         | HECHA     | 079a26d   | Repositorios, permisos, padres, adaptadores y marcas; 1334 pruebas generales aprobadas.                                           |
| T4.2d4b2 | Etiquetas y asociaciones locales            | HECHA     | 108da8d   | Catálogo, identidad canónica, reactivación y dependientes; 1351 pruebas generales aprobadas.                                      |
| T4.2d4c  | Regresión y cierre de clientes              | HECHA     | a6e690c   | Arnés real, convergencia, respuesta perdida y baja/reactivación; 1354 pruebas y 703 integraciones aprobadas.                      |
| T4.3     | Importación de CSV y Excel                  | HECHA     | 16447f1   | Plantillas HTTP según derechos y regresión completa CSV/xlsx; 1452 pruebas generales y 93 integraciones aprobadas.                |
| T4.3a    | Persistencia de importaciones               | HECHA     | 47bbd1e   | Persistencia y conservación listas; 1358 pruebas generales y 61 integraciones aprobadas.                                          |
| T4.3b    | Lectura y validación de CSV/Excel           | HECHA     | 157df6b   | CSV/xlsx, mapeo, vista previa, catálogos y plantillas; 1414 pruebas generales y 66 integraciones focalizadas en verde.            |
| T4.3c    | Carga y validación con worker               | HECHA     | a07610e   | Reporte, muestra acotada, permisos y OpenAPI; 617 pruebas shared, 364 API y 61 integraciones aprobadas.                           |
| T4.3c1   | Carga y consulta autenticadas               | HECHA     | [T4.3c1]  | Multipart, RLS, cuotas concurrentes, metadatos/OpenAPI y rollback; 1429 pruebas generales y 102 integraciones en verde.           |
| T4.3c2   | Worker y reporte de validación              | HECHA     | a07610e   | Reporte, muestra acotada, permisos y OpenAPI; 617 pruebas shared, 364 API y 61 integraciones aprobadas.                           |
| T4.3c2a  | Cola transaccional de validación            | HECHA     | 06068b0   | Cola durable y transaccional, permisos técnicos y rollback; 38 integraciones en verde.                                            |
| T4.3c2b  | Worker de validación                        | HECHA     | 935ff4e   | Worker real, RLS, integridad, errores y recuperación; 364 pruebas API y 116 integraciones en verde.                               |
| T4.3c2c  | Reporte y vista previa HTTP                 | HECHA     | a07610e   | Reporte, muestra acotada, permisos y OpenAPI; 617 pruebas shared, 364 API y 61 integraciones aprobadas.                           |
| T4.3d    | Aplicación por lotes y cierre               | HECHA     | 16447f1   | Plantillas HTTP según derechos y regresión completa CSV/xlsx; 1452 pruebas generales y 93 integraciones aprobadas.                |
| T4.3d1   | Aplicación por lotes                        | HECHA     | 99b196a   | Aplicación atómica en lotes, cuotas e idempotencia; 1447 pruebas generales y 236 integraciones aprobadas.                         |
| T4.3d2   | Plantillas y regresión final                | HECHA     | 16447f1   | Plantillas HTTP según derechos y regresión completa CSV/xlsx; 1452 pruebas generales y 93 integraciones aprobadas.                |
| T4.4     | UI de clientes                              | HECHA     | e366eb3   | Cierre real de clientes: 9 E2E con NestJS/PostgreSQL, 1505 pruebas generales y 18 capturas finales con axe.                       |
| T4.4a    | Lista local de clientes                     | HECHA     | 5151a34   | Lista local con búsqueda/filtros, páginas de 50, CDK/tabla y permisos; seis pruebas nuevas y E2E con axe/capturas.                |
| T4.4b    | Alta y edición de clientes                  | HECHA     | e04498d   | Formulario local, validación, permisos/propiedad, revisiones y descarte sin red; 1468 pruebas generales y E2E en seis vistas.     |
| T4.4c    | Detalle y relaciones de clientes            | HECHA     | a3a49a7   | Notas/documentos/saldo de consulta con permisos y disponibilidad; 1505 pruebas, E2E sin red, 18 capturas y axe.                   |
| T4.4c1   | Resumen y acciones del cliente              | HECHA     | a717933   | Ficha local con permisos/proyección, tel/wa.me y preparación para abrir sin red; 1474 pruebas generales y E2E en seis vistas.     |
| T4.4c2   | Relaciones del cliente                      | HECHA     | bda1100   | Direcciones y etiquetas locales con guardas y paginación; 1493 pruebas, E2E sin red y 12 capturas con axe.                        |
| T4.4c2a  | Contactos del cliente                       | HECHA     | 4ec4315   | Contactos locales con permisos, revisiones, baja y descarte; 1484 pruebas generales y E2E en seis vistas con axe/capturas.        |
| T4.4c2b  | Direcciones y etiquetas                     | HECHA     | bda1100   | Direcciones y etiquetas locales con guardas y paginación; 1493 pruebas, E2E sin red y 12 capturas con axe.                        |
| T4.4c3   | Notas, documentos y saldo                   | HECHA     | a3a49a7   | Notas/documentos/saldo de consulta con permisos y disponibilidad; 1505 pruebas, E2E sin red, 18 capturas y axe.                   |
| T4.4d    | Regresión completa de clientes              | HECHA     | e366eb3   | Cierre real de clientes: 9 E2E con NestJS/PostgreSQL, 1505 pruebas generales y 18 capturas finales con axe.                       |
| T4.5     | UI de productos                             | EN CURSO  |           | Dividida antes de implementar en a lista, b formulario, c imagen, d categorías, e cierre real.                                    |
| T4.5a    | Lista local de productos                    | HECHA     | [T4.5a]   | Lista local de catálogo, filtros/orden exacto y costos por permiso; 1513 pruebas generales y E2E en seis vistas con axe/capturas. |
| T4.5b    | Formulario de productos en línea            | PENDIENTE |           | Alta/edición con validación de precio, IVA, unidad, impuesto, costo e inventario; sin cola local.                                 |
| T4.5c    | Imagen de producto comprimida               | PENDIENTE |           | Compresión en dispositivo, vista previa y subida privada con versión; ahorro de datos.                                            |
| T4.5d    | Categorías de productos                     | PENDIENTE |           | Consulta local y administración en línea de categorías con permisos y conflictos.                                                 |
| T4.5e    | Regresión integral de productos             | PENDIENTE |           | Alta con imagen y catálogo sin red con API/PostgreSQL reales; capturas finales y cierre T4.5.                                     |
| T4.6     | UI de importación                           | PENDIENTE |           | Dividida antes de implementar en a carga/plantillas, b mapeo/vista previa, c aplicación/cierre.                                   |
| T4.6a    | Carga y plantillas de importación           | PENDIENTE |           | Paso 1 del asistente: archivo y tipo, descarga de plantilla y carga autorizada.                                                   |
| T4.6b    | Mapeo y vista previa de importación         | PENDIENTE |           | Paso 2: columnas, validación, errores y previsualización; consulta de trabajo en servidor.                                        |
| T4.6c    | Aplicación y cierre de importación          | PENDIENTE |           | Paso 3: aplicar, resultados y regresión integral real con CSV; cierre T4.6.                                                       |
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
