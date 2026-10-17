# Progreso de Núcleo

Última actualización: 2026-10-17 · Sesión n.º 6

## Estado actual

- Tarea en curso: ninguna. T2.1 HECHA.
- Siguiente tarea: T2.2.
- Bloqueos: ninguno.

## Punto de retoma

Fase 1 HECHA. T2.1 dividida antes de implementar por el tamaño de la generación inicial.
T2.1a HECHA: Ionic CLI, Angular compatible con Node 22.20, versiones fijas y compilación estricta.
T2.1b se divide antes de implementar: b1) herramientas/fuente local; b2) rutas y páginas vacías.
T2.1b1 HECHA: Tailwind CSS sin preflight, PostCSS, Angular CDK y Public Sans latino.
T2.1b2 HECHA: estructura core/data/shared, seis módulos con rutas diferidas y páginas vacías.
PostCSS/Tailwind 4 sin preflight, CDK 21 y Public Sans Variable latino preparados.
Se genera un WOFF2 de 26,832 bytes; seis capturas revisadas en docs/capturas/T2.1b1.
Build app, fuente, tipos, lint e instalación congelada sin red comprobados; 477 pruebas reejecutadas.
Angular 22 exige Node 22.22.3; usar última 21.x compatible y TypeScript 5.9 local a app.
No actualizar Node ni TypeScript del backend para preparar la app.
Base compilada, locale es-MX, Ionic modo md, proxy health 200 y refresh sin sesión 401.
Seis capturas revisadas en docs/capturas/T2.1a; pnpm capturas:app T2.1a para repetir.
Build inicial 378.85 KB sin comprimir, transferencia estimada 104.35 KB.
T1.8d HECHA: DTO con prefijo del dominio; documento OpenAPI completo sin esquemas de listas mezclados.
La prueba reprodujo el fallo anterior; 39 casos HTTP afectados y 477 unitarios/herramientas aprobados.
La corrección está cerrada y sus contratos HTTP no cambiaron.
T1.8a HECHA: modelo, migración de solo agregado, contrato y pruebas SQL.
T1.8b dividida por tamaño y concurrencia: b1) referencia no redundante; b2) interceptor/consulta.
T1.8b1 HECHA: quitar FK directa a usuario; la compuesta a membresía conserva la integridad.
T1.8b2 HECHA: interceptor transaccional y GET /bitacora con permisos de dueño/contador.
Cuenta, suscripción, usuarios e invitaciones declaran eventos seguros. Auditoría y cambio revierten juntos.
Datos permitidos: rol, estado, alcance, cobro, versión; actor/empresa/dispositivo comprobados en servidor.
IP desde socket, truncada /24 o /48; sin cuerpos, query, resultados ni cabeceras no comprobadas.
El antes de membresía se captura bajo bloqueo usuario/empresa; no leerlo antes de serializar escritores.
T1.8c HECHA: registro, verificación, login correcto/fallido, cambio, cierre, reset e invitaciones.
Cada evento usa la identidad resuelta por el servidor y su misma transacción.
login_fallido identifica la cuenta intentada y deja creado_por NULL; no se atribuye una persona autenticada.
Verificación/reset registran por membresías comprobadas, sin revelar otros negocios en el evento.
Fallos de auditoría revierten altas, sesiones, contadores, credenciales y consumo de enlaces.
Cerrar cada parte con pruebas, documentación y commit antes de avanzar.
T1.8a agrega bitacora_auditoria con INSERT/SELECT exclusivo para API, RLS forzada y FK sin cascada.
Persistencia, interceptor, consulta y autenticación verificados.
El esquema incluye campos comunes sin eliminado_en ni trigger de edición; ids/cursor bigint como texto.
La acción consultar distingue lecturas de login. cambios contiene una proyección explícita sin datos personales.
POST /auth/empresas pagina candidatos propios de 1 a 50; una página vacía puede tener cursor.
POST /auth/cambiar-empresa comprueba membresía propia, conserva familia/vencimiento y revoca el JWT anterior.
Invitaciones: correo local, hash de un uso, siete días, capacidad/cupo al enviar y aceptar; no reservan cupos.
Aceptar requiere contraseña y documentos vigentes; cuenta nueva pide nombre y verifica correo; no inicia sesión.
Una cuenta existente conserva nombre/contraseña y puede cambiar al negocio invitador sin otro registro.
Usuarios: GET/PATCH por membresía con versión, último dueño, capacidad Contador y cupo al reactivar.
Suspender/baja bloquea usuario antes de empresa y revoca solo sesiones del negocio, sin revivir al reactivar.
Login/refresh/cambio/recuperación comparten bloqueo de usuario; reutilizar refresh confirma revocación antes del 401.
La familia vence 30 días tras login; cambiar de empresa no prolonga su duración.
PWA exige cookie y Origin=APP_ORIGIN; native exige refresh en cuerpo. JWT solo en memoria en T2.5.
T2.5 debe coordinar una única rotación/cambio entre llamadas y pestañas, y borrar Dexie al revocar/cerrar.
No renovar automáticamente ante el 401 de aceptación pública de invitaciones.
T3 debe impedir cambiar de empresa mientras haya escrituras locales pendientes y limpiar datos al confirmar el cambio.
Negocio: JwtAuthGuard por omisión; TenantContext inmutable y una transacción ReadCommitted por petición.
Orden: Tenant, SesionVigente, Permisos, Capacidad, CuentaContra y Zod. Servicios usan TenantContext.db.
Nunca elegir empresa por cuerpo/cabeceras; auth público localiza identidad comprobada y fija RLS en su propia transacción.
Reutilizar AutorizacionService, DerechosService y LimitesService; modos y capacidades se consultan en cada petición.
LimitesService conserva bloqueo asesor de empresa hasta commit; cambios de plan/cupo deben usarlo también.
Usuarios/archivos tienen conteos reales; T4.1/T4.2 registrarán clientes/productos y mantendrán uso_empresa.
Los ajustes sustituyen el máximo y las capacidades usan 0/1; bajar de plan no elimina datos.
acceso_membresia y acceso_invitacion son proyecciones mínimas, mantenidas por trigger y solo legibles por API.
Ambas bases: 33 tablas, ocho migraciones aplicadas/repetidas; no reescribir migraciones previas.
Verificar: pnpm lint, pnpm typecheck, pnpm test, pnpm test:db, pnpm check:emoji y pnpm db:check.
Última verificación completa: 696 pruebas aprobadas (252 API, 213 shared, 12 scripts y 219 PostgreSQL/HTTP).
T2.1b2: ocho rutas en ambos colores comprobadas con Playwright y seis capturas revisadas.
Build app 415.91 KB sin comprimir, transferencia estimada 113.75 KB más fuente de 26.83 KB.
Verificar app: pnpm dev:app; pnpm e2e:app; pnpm capturas:app T2.1b2.
T1.8b1: 235 pruebas API, 213 shared, 12 scripts y 26 SQL pertinentes reejecutadas sin fallos.
La octava migración se aplicó y repitió en ambas bases; insertar auditoría no espera FOR UPDATE del actor.
T2.1a: 477 pruebas API/shared/scripts reejecutadas, tipos estrictos de los tres paquetes y build app aprobados.
Lint, tipos, compilación y detector en verde; db:check confirmado al cerrar T1.8c.
CI preparada, pendiente de ejecutarse en GitHub. Docker ausente; sin despliegue ni push.
T1.7b2 cerrada en 002fee6; T1.7c cerrada con etiqueta 705d460. T1.8a cerrada con etiqueta 549e768. T1.8b1 cerrada con etiqueta 3450619. T1.8b2 cerrada con etiqueta 4c8ffb5. T1.8c cerrada con etiqueta bae01f3. T2.1a cerrada con etiqueta 02c696b. T1.8d cerrada con etiqueta f6b45d6. T2.1b1 cerrada con etiqueta 64c5663. T2.1b2 cerrada con etiqueta [T2.1b2] del propio commit. Archivos sin commit: ninguno tras el cierre.
.env sigue ignorado; no imprimir ni copiar secretos. Datos siempre sintéticos.
La base Ionic arranca; las pantallas funcionales siguen pendientes; registro/correo en producción esperan textos revisados y transporte real en T8.4.
Retomar T2.2: tokens, mapeo Ionic/Tailwind, escalas y prueba de contraste AA en ambos temas.
El temporal tmp/ionic-inicial queda ignorado: la revisión automática bloqueó su eliminación recursiva.
Sin bloqueos técnicos ni decisiones de negocio pendientes para T2.2.

## Tareas

| ID     | Tarea                                       | Estado    | Commit   | Notas                                                                                                                             |
| ------ | ------------------------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| T0.1   | Crear el repositorio                        | HECHA     | d14c8c4  |                                                                                                                                   |
| T0.2   | Persistir este prompt                       | HECHA     | dc93125  | 60 tareas e instrucciones literales.                                                                                              |
| T0.3   | Verificar el entorno                        | HECHA     | 52dca12  | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                              |
| T0.4   | Calidad de código                           | HECHA     | 04bcb95  | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                             |
| T0.5   | Base de datos local                         | HECHA     | 3e1313e  | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                             |
| T0.6   | CI y plantillas de GitHub                   | HECHA     | 9d7d0ff  | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                             |
| T0.7   | Plantillas de infraestructura               | HECHA     | 4902417  | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.        |
| T1.1   | Paquete compartido                          | HECHA     | 1e3afe4  | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                                 |
| T1.1a  | Reglas puras y utilidades compartidas       | HECHA     | 1cf6c8b  | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                    |
| T1.1b  | Esquemas de dominio y entradas de API       | HECHA     | 1e3afe4  | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.                |
| T1.2   | Base del API                                | HECHA     | 7c2c027  | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                          |
| T1.2a  | Arranque y configuración del API            | HECHA     | 878bc60  | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.              |
| T1.2b  | Seguridad HTTP, errores y observabilidad    | HECHA     | 7c2c027  | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente.     |
| T1.3   | Esquema y migración inicial                 | HECHA     | bc7ab4e  | Completadas las partes a, b y c con migración, siembra y consultas reales en ambas bases.                                         |
| T1.3a  | Prisma y esquema inicial                    | HECHA     | 8a95064  | Esquema validado, cliente CommonJS generado y herramientas seguras probadas.                                                      |
| T1.3b  | Migración inicial y pruebas de base         | HECHA     | 3a4d2fd  | Aplicada dos veces en ambas bases; diez pruebas reales de estructura, triggers, permisos y RLS aprobadas.                         |
| T1.3c  | Siembra y conexión Prisma del API           | HECHA     | bc7ab4e  | Cuatro planes y catálogos en ambas bases, Prisma como nucleo_app, siembra idempotente y CI preparada; 377 pruebas aprobadas.      |
| T1.4   | RLS y contexto de empresa                   | HECHA     | be6cd88  | Contexto CLS, transacción por petición, aislamiento y concurrencia real, rollback del controlador/serialización y pool sin fugas. |
| T1.5   | Autenticación                               | HECHA     | d01b92b  | Siete partes completas; registro, sesiones, recuperación y perfil comprobados con 511 pruebas.                                    |
| T1.5a  | Seguridad y correo local                    | HECHA     | 726fcea  | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                    |
| T1.5b  | Persistencia para registro                  | HECHA     | 6c4231a  | Segunda migración en ambas bases; 30 tablas, 29 pruebas PostgreSQL/HTTP aprobadas y comprobaciones en verde.                      |
| T1.5c  | Registro y verificación de correo           | HECHA     | ada0fb5  | Alta atómica, documentos versionados y verificación de un uso; 433 pruebas aprobadas y comprobaciones en verde.                   |
| T1.5d  | Acceso con bloqueo temporal                 | HECHA     | 7df721d  | Identidad global mínima, login, JWT/cookies, bloqueo y concurrencia real; 442 pruebas aprobadas.                                  |
| T1.5e  | Rotación y revocación de sesiones           | HECHA     | 84f21b3  | Rotación, reutilización, cierre actual/todos y protección de cookies; 458 pruebas aprobadas.                                      |
| T1.5f  | Recuperación de acceso                      | HECHA     | 6540d8d  | Recuperación de un uso, reenvío, bloqueo uniforme y carreras reales verificadas; 474 pruebas aprobadas.                           |
| T1.5g  | Guardia JWT y perfil de sesión              | HECHA     | d01b92b  | JWT verificado, vigencia real dentro de la transacción y perfil mínimo; 511 pruebas aprobadas.                                    |
| T1.6   | Autorización, capacidades y límites         | HECHA     | 5b6c532  | Derechos, matriz por rol, capacidades, modos y cupos transaccionales; 599 pruebas aprobadas.                                      |
| T1.6a  | Derechos vigentes y suscripción             | HECHA     | 675a3ac  | GET /empresa/suscripcion, ajustes/fechas/uso y aislamiento verificados; 555 pruebas aprobadas.                                    |
| T1.6b  | Autorización y alcance por rol              | HECHA     | 226634a  | Protección global, matriz, alcances, cobro opcional y límite por usuario completos.                                               |
| T1.6b1 | Autenticación global y membresía            | HECHA     | 6936ca2  | Protección por omisión y contexto con JWT/sesiones reales; verificaciones en verde.                                               |
| T1.6b2 | Permisos y alcance por rol                  | HECHA     | 7539a79  | 21 permisos por cuatro roles, alcance de clientes, /me y campos restringidos; 571 pruebas aprobadas.                              |
| T1.6b3 | Ajustes y límite por usuario                | HECHA     | 226634a  | Quinta migración aplicada y repetida en ambas bases, permisos y límites por usuario; 576 pruebas aprobadas.                       |
| T1.6c  | Capacidades y límites transaccionales       | HECHA     | 5b6c532  | Capacidades/modos y exclusión mutua por empresa comprobados con PostgreSQL real.                                                  |
| T1.6c1 | Capacidades y modos de acceso               | HECHA     | 6518b2a  | Capacidades/ajustes, lectura/exportación, gracia y aislamiento; 586 pruebas aprobadas.                                            |
| T1.6c2 | Cupos y concurrencia                        | HECHA     | 5b6c532  | Conteos, último cupo concurrente, lotes, bytes y rollback; 599 pruebas aprobadas.                                                 |
| T1.7   | Usuarios e invitaciones                     | HECHA     | 705d460  | Membresías, invitaciones y selección de empresa; 654 pruebas aprobadas.                                                           |
| T1.7a  | Consultar y editar membresías               | HECHA     | 8ff6bfc  | Listado y edición, RLS, cuotas y carreras de suspensión/último dueño; 617 pruebas aprobadas.                                      |
| T1.7b  | Invitaciones y aceptación                   | HECHA     | 002fee6  | Localizador protegido, correo local, credenciales, consentimiento y cupo atómicos.                                                |
| T1.7b1 | Persistencia de invitaciones                | HECHA     | b0c42cb  | Sexta migración, localizador protegido y políticas dentro de una transacción; 622 pruebas aprobadas.                              |
| T1.7b2 | Envío y aceptación de invitaciones          | HECHA     | 002fee6  | Diecisiete casos HTTP nuevos; 639 pruebas aprobadas, lint, tipos y detector en verde.                                             |
| T1.7c  | Selección de empresa                        | HECHA     | 705d460  | Consulta propia, cookies, rotación, aislamiento y concurrencia verificados; 654 pruebas aprobadas.                                |
| T1.8   | Bitácora de auditoría                       | HECHA     | bae01f3  | Persistencia inmutable, interceptor, consulta y autenticación; 695 pruebas aprobadas.                                             |
| T1.8a  | Persistencia de auditoría                   | HECHA     | 549e768  | Séptima migración repetida, RLS, privilegios y contratos; 661 pruebas aprobadas.                                                  |
| T1.8b  | Registro y consulta de auditoría            | HECHA     | 4c8ffb5  | Corrección de bloqueos, interceptor y consulta terminados.                                                                        |
| T1.8b1 | Referencia del actor sin bloqueo redundante | HECHA     | 3450619  | Octava migración repetida y prueba concurrente; 26 casos SQL pertinentes aprobados.                                               |
| T1.8b2 | Interceptor y consulta de auditoría         | HECHA     | 4c8ffb5  | Eventos seguros, filtros, roles, aislamiento y rollback; 686 pruebas aprobadas.                                                   |
| T1.8c  | Auditoría de autenticación                  | HECHA     | bae01f3  | Identidad comprobada, privacidad y rollback de accesos públicos; 695 pruebas aprobadas.                                           |
| T1.8d  | Contratos OpenAPI únicos                    | HECHA     | f6b45d6  | DTO por dominio, documento completo correcto y 39 pruebas HTTP pertinentes aprobadas.                                             |
| T2.1   | Crear la app                                | HECHA     | [T2.1b2] | Base, herramientas y rutas diferidas comprobadas.                                                                                 |
| T2.1a  | Base Ionic y compilación                    | HECHA     | 02c696b  | CLI, versiones compatibles, arranque, proxy, compilación y seis capturas revisadas.                                               |
| T2.1b  | Estructura, rutas y utilidades              | HECHA     | [T2.1b2] | Herramientas, fuente local y seis módulos diferidos.                                                                              |
| T2.1b1 | Herramientas y fuente local                 | HECHA     | 64c5663  | Tailwind/PostCSS sin preflight, CDK y fuente latina local; seis capturas y verificaciones en verde.                               |
| T2.1b2 | Rutas diferidas y páginas vacías            | HECHA     | [T2.1b2] | 696 pruebas, ocho rutas en ambos colores, build y seis capturas revisadas.                                                        |
| T2.2   | Tokens y paletas                            | PENDIENTE |          |                                                                                                                                   |
| T2.3   | Tema claro, oscuro y sistema                | PENDIENTE |          |                                                                                                                                   |
| T2.4   | Navegación, layout e iconos                 | PENDIENTE |          |                                                                                                                                   |
| T2.5   | Cliente HTTP y sesión                       | PENDIENTE |          |                                                                                                                                   |
| T2.6   | Pantallas de acceso                         | PENDIENTE |          |                                                                                                                                   |
| T2.7   | PWA                                         | PENDIENTE |          |                                                                                                                                   |
| T2.8   | Ajustes                                     | PENDIENTE |          |                                                                                                                                   |
| T3.1   | Dexie y repositorios                        | PENDIENTE |          |                                                                                                                                   |
| T3.2   | API de sincronización                       | PENDIENTE |          |                                                                                                                                   |
| T3.3   | Motor de sincronización                     | PENDIENTE |          |                                                                                                                                   |
| T3.4   | Pruebas de caos de sincronización           | PENDIENTE |          |                                                                                                                                   |
| T4.1   | API de catálogo e inventario base           | PENDIENTE |          |                                                                                                                                   |
| T4.2   | API de clientes                             | PENDIENTE |          |                                                                                                                                   |
| T4.3   | Importación de CSV y Excel                  | PENDIENTE |          |                                                                                                                                   |
| T4.4   | UI de clientes                              | PENDIENTE |          |                                                                                                                                   |
| T4.5   | UI de productos                             | PENDIENTE |          |                                                                                                                                   |
| T4.6   | UI de importación                           | PENDIENTE |          |                                                                                                                                   |
| T5.1   | API del CRM                                 | PENDIENTE |          |                                                                                                                                   |
| T5.2   | UI del CRM                                  | PENDIENTE |          |                                                                                                                                   |
| T5.3   | CRM sin conexión                            | PENDIENTE |          |                                                                                                                                   |
| T6.1   | API de cotizaciones y folios                | PENDIENTE |          |                                                                                                                                   |
| T6.2   | PDF de cotización                           | PENDIENTE |          |                                                                                                                                   |
| T6.3   | API de pedidos                              | PENDIENTE |          |                                                                                                                                   |
| T6.4   | API de notas de venta                       | PENDIENTE |          |                                                                                                                                   |
| T6.5   | UI de cotizaciones                          | PENDIENTE |          |                                                                                                                                   |
| T6.6   | UI de pedidos y notas de venta              | PENDIENTE |          |                                                                                                                                   |
| T7.1   | API de pagos y saldos                       | PENDIENTE |          |                                                                                                                                   |
| T7.2   | Recordatorios de cobro                      | PENDIENTE |          |                                                                                                                                   |
| T7.3   | UI de cobranza                              | PENDIENTE |          |                                                                                                                                   |
| T7.4   | API de inventario                           | PENDIENTE |          |                                                                                                                                   |
| T7.5   | UI de inventario                            | PENDIENTE |          |                                                                                                                                   |
| T7.6   | Notas de venta y pagos sin conexión         | PENDIENTE |          |                                                                                                                                   |
| T8.1   | Panel                                       | PENDIENTE |          |                                                                                                                                   |
| T8.2   | Notificaciones                              | PENDIENTE |          |                                                                                                                                   |
| T8.3   | Android con Capacitor                       | PENDIENTE |          |                                                                                                                                   |
| T8.4   | Privacidad                                  | PENDIENTE |          |                                                                                                                                   |
| T8.5   | Plan, uso y administración                  | PENDIENTE |          |                                                                                                                                   |
| T9.1   | Pruebas transversales                       | PENDIENTE |          |                                                                                                                                   |
| T9.2   | Rendimiento y datos                         | PENDIENTE |          |                                                                                                                                   |
| T9.3   | Accesibilidad y revisión visual             | PENDIENTE |          |                                                                                                                                   |
| T9.4   | Seguridad                                   | PENDIENTE |          |                                                                                                                                   |
| T9.5   | Respaldos y restauración                    | PENDIENTE |          |                                                                                                                                   |
| T9.6   | Documentación final                         | PENDIENTE |          |                                                                                                                                   |
| T9.7   | Datos de demostración                       | PENDIENTE |          |                                                                                                                                   |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.
