# Progreso de Núcleo

Última actualización: 2026-10-16 · Sesión n.º 5

## Estado actual

- Tarea en curso: ninguna; T1.5f cerrada, T1.5 continúa por partes.
- Siguiente tarea: T1.5g.
- Bloqueos: ninguno.

## Punto de retoma

T1.5a a T1.5f terminadas: seguridad, registro/verificación, sesiones y recuperación de acceso.
Sigue T1.5g: guardia JWT y GET /me. T1.5 sigue EN CURSO. No hay pantallas Ionic aún.
Recuperación usa enlaces de 45 minutos y revoca todas las sesiones al consumirlos; reenvío de verificación disponible.
GET /auth/documentos, POST /auth/registro y POST /auth/verificar-correo funcionan en desarrollo.
Los borradores y el correo local impiden activar esas rutas en producción; ver DECISIONES.
POST /auth/login entrega access token y refresh por cookie web o JSON nativo; solo permite cuentas verificadas.
acceso_membresia resuelve identidad global sin abrir RLS; la API solo lee esa proyección y el trigger la mantiene.
La llave JWT local quedó generada únicamente en .env ignorado; no imprimirla ni copiarla.
Ambas bases tienen 31 tablas y cuatro migraciones aplicadas; las nuevas se repitieron sin cambios.
Refresh y logout toman el mismo bloqueo de usuario que login; la recuperación debe tomarlo antes de consumir tokens.
La familia vence 30 días tras el login y reutilizar un token rotado confirma revocación antes del 401.
El cliente de T2.5 debe compartir una sola renovación y borrar Dexie al cerrar o detectar revocación.
PWA exige cookie y Origin=APP_ORIGIN; native exige refresh en el cuerpo. Ver pruebas en sesiones.integration.mjs.
auth-fixture.mjs comparte el arranque HTTP, correo sintético y limpieza exclusiva de sus registros en nucleo_test.
Ver DECISIONES para ampliar consentimiento con cliente_id en T8.4; hoy exige un usuario miembro.
La guardia debe asignar SESION_AUTENTICADA solo después de verificar el JWT; no usar datos de entrada para elegir empresa.
Además del JWT válido, comprobar sid, usuario, empresa, membresía y rol vigentes dentro de TenantContext.db antes del controlador.
Una firma válida por sí sola no comprueba revocación. Las guardias corren antes del interceptor que abre la transacción.
Verificación, reenvío y recuperación ya bloquean primero usuario y después token, como login/refresh/logout.
Los servicios usan TenantContext.db. Para T1.6, revisar en DECISIONES el orden de guardias/interceptores de NestJS.
No reescribir la migración inicial aplicada. El health sigue siendo solo del proceso y no exige base.
Verificar: pnpm lint, pnpm typecheck, pnpm test, pnpm test:db, pnpm check:emoji y pnpm db:check.
Última verificación: 474 pruebas aprobadas (186 API, 196 shared, 12 scripts y 80 PostgreSQL/HTTP).
Lint, tipos, compilación y detector en verde. db:check se conserva verificado; esta parte no cambia el esquema.
CI preparada; ejecución en GitHub pendiente. Docker no está instalado; no se desplegó ni hizo push.
Registrar al retomar el hash de [T1.5f]. Archivos sin commit al cierre: ninguno.
.env permanece ignorado. Sin bloqueos técnicos; datos legales y revisión corresponden a T8.4.

## Tareas

| ID    | Tarea                                    | Estado    | Commit  | Notas                                                                                                                             |
| ----- | ---------------------------------------- | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| T0.1  | Crear el repositorio                     | HECHA     | d14c8c4 |                                                                                                                                   |
| T0.2  | Persistir este prompt                    | HECHA     | dc93125 | 60 tareas e instrucciones literales.                                                                                              |
| T0.3  | Verificar el entorno                     | HECHA     | 52dca12 | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                              |
| T0.4  | Calidad de código                        | HECHA     | 04bcb95 | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                             |
| T0.5  | Base de datos local                      | HECHA     | 3e1313e | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                             |
| T0.6  | CI y plantillas de GitHub                | HECHA     | 9d7d0ff | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                             |
| T0.7  | Plantillas de infraestructura            | HECHA     | 4902417 | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.        |
| T1.1  | Paquete compartido                       | HECHA     | 1e3afe4 | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                                 |
| T1.1a | Reglas puras y utilidades compartidas    | HECHA     | 1cf6c8b | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                    |
| T1.1b | Esquemas de dominio y entradas de API    | HECHA     | 1e3afe4 | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.                |
| T1.2  | Base del API                             | HECHA     | 7c2c027 | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                          |
| T1.2a | Arranque y configuración del API         | HECHA     | 878bc60 | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.              |
| T1.2b | Seguridad HTTP, errores y observabilidad | HECHA     | 7c2c027 | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente.     |
| T1.3  | Esquema y migración inicial              | HECHA     | bc7ab4e | Completadas las partes a, b y c con migración, siembra y consultas reales en ambas bases.                                         |
| T1.3a | Prisma y esquema inicial                 | HECHA     | 8a95064 | Esquema validado, cliente CommonJS generado y herramientas seguras probadas.                                                      |
| T1.3b | Migración inicial y pruebas de base      | HECHA     | 3a4d2fd | Aplicada dos veces en ambas bases; diez pruebas reales de estructura, triggers, permisos y RLS aprobadas.                         |
| T1.3c | Siembra y conexión Prisma del API        | HECHA     | bc7ab4e | Cuatro planes y catálogos en ambas bases, Prisma como nucleo_app, siembra idempotente y CI preparada; 377 pruebas aprobadas.      |
| T1.4  | RLS y contexto de empresa                | HECHA     | be6cd88 | Contexto CLS, transacción por petición, aislamiento y concurrencia real, rollback del controlador/serialización y pool sin fugas. |
| T1.5  | Autenticación                            | EN CURSO  |         | Dividida antes de implementar por su tamaño.                                                                                      |
| T1.5a | Seguridad y correo local                 | HECHA     | 726fcea | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                    |
| T1.5b | Persistencia para registro               | HECHA     | 6c4231a | Segunda migración en ambas bases; 30 tablas, 29 pruebas PostgreSQL/HTTP aprobadas y comprobaciones en verde.                      |
| T1.5c | Registro y verificación de correo        | HECHA     | ada0fb5 | Alta atómica, documentos versionados y verificación de un uso; 433 pruebas aprobadas y comprobaciones en verde.                   |
| T1.5d | Acceso con bloqueo temporal              | HECHA     | 7df721d | Identidad global mínima, login, JWT/cookies, bloqueo y concurrencia real; 442 pruebas aprobadas.                                  |
| T1.5e | Rotación y revocación de sesiones        | HECHA     | 84f21b3 | Rotación, reutilización, cierre actual/todos y protección de cookies; 458 pruebas aprobadas.                                      |
| T1.5f | Recuperación de acceso                   | HECHA     | [T1.5f] | Recuperación de un uso, reenvío, bloqueo uniforme y carreras reales verificadas; 474 pruebas aprobadas.                           |
| T1.5g | Guardia JWT y perfil de sesión           | PENDIENTE |         | Validación de sesión/membresía dentro de la transacción, GET /me y cierre de T1.5.                                                |
| T1.6  | Autorización, capacidades y límites      | PENDIENTE |         |                                                                                                                                   |
| T1.7  | Usuarios e invitaciones                  | PENDIENTE |         |                                                                                                                                   |
| T1.8  | Bitácora de auditoría                    | PENDIENTE |         |                                                                                                                                   |
| T2.1  | Crear la app                             | PENDIENTE |         |                                                                                                                                   |
| T2.2  | Tokens y paletas                         | PENDIENTE |         |                                                                                                                                   |
| T2.3  | Tema claro, oscuro y sistema             | PENDIENTE |         |                                                                                                                                   |
| T2.4  | Navegación, layout e iconos              | PENDIENTE |         |                                                                                                                                   |
| T2.5  | Cliente HTTP y sesión                    | PENDIENTE |         |                                                                                                                                   |
| T2.6  | Pantallas de acceso                      | PENDIENTE |         |                                                                                                                                   |
| T2.7  | PWA                                      | PENDIENTE |         |                                                                                                                                   |
| T2.8  | Ajustes                                  | PENDIENTE |         |                                                                                                                                   |
| T3.1  | Dexie y repositorios                     | PENDIENTE |         |                                                                                                                                   |
| T3.2  | API de sincronización                    | PENDIENTE |         |                                                                                                                                   |
| T3.3  | Motor de sincronización                  | PENDIENTE |         |                                                                                                                                   |
| T3.4  | Pruebas de caos de sincronización        | PENDIENTE |         |                                                                                                                                   |
| T4.1  | API de catálogo e inventario base        | PENDIENTE |         |                                                                                                                                   |
| T4.2  | API de clientes                          | PENDIENTE |         |                                                                                                                                   |
| T4.3  | Importación de CSV y Excel               | PENDIENTE |         |                                                                                                                                   |
| T4.4  | UI de clientes                           | PENDIENTE |         |                                                                                                                                   |
| T4.5  | UI de productos                          | PENDIENTE |         |                                                                                                                                   |
| T4.6  | UI de importación                        | PENDIENTE |         |                                                                                                                                   |
| T5.1  | API del CRM                              | PENDIENTE |         |                                                                                                                                   |
| T5.2  | UI del CRM                               | PENDIENTE |         |                                                                                                                                   |
| T5.3  | CRM sin conexión                         | PENDIENTE |         |                                                                                                                                   |
| T6.1  | API de cotizaciones y folios             | PENDIENTE |         |                                                                                                                                   |
| T6.2  | PDF de cotización                        | PENDIENTE |         |                                                                                                                                   |
| T6.3  | API de pedidos                           | PENDIENTE |         |                                                                                                                                   |
| T6.4  | API de notas de venta                    | PENDIENTE |         |                                                                                                                                   |
| T6.5  | UI de cotizaciones                       | PENDIENTE |         |                                                                                                                                   |
| T6.6  | UI de pedidos y notas de venta           | PENDIENTE |         |                                                                                                                                   |
| T7.1  | API de pagos y saldos                    | PENDIENTE |         |                                                                                                                                   |
| T7.2  | Recordatorios de cobro                   | PENDIENTE |         |                                                                                                                                   |
| T7.3  | UI de cobranza                           | PENDIENTE |         |                                                                                                                                   |
| T7.4  | API de inventario                        | PENDIENTE |         |                                                                                                                                   |
| T7.5  | UI de inventario                         | PENDIENTE |         |                                                                                                                                   |
| T7.6  | Notas de venta y pagos sin conexión      | PENDIENTE |         |                                                                                                                                   |
| T8.1  | Panel                                    | PENDIENTE |         |                                                                                                                                   |
| T8.2  | Notificaciones                           | PENDIENTE |         |                                                                                                                                   |
| T8.3  | Android con Capacitor                    | PENDIENTE |         |                                                                                                                                   |
| T8.4  | Privacidad                               | PENDIENTE |         |                                                                                                                                   |
| T8.5  | Plan, uso y administración               | PENDIENTE |         |                                                                                                                                   |
| T9.1  | Pruebas transversales                    | PENDIENTE |         |                                                                                                                                   |
| T9.2  | Rendimiento y datos                      | PENDIENTE |         |                                                                                                                                   |
| T9.3  | Accesibilidad y revisión visual          | PENDIENTE |         |                                                                                                                                   |
| T9.4  | Seguridad                                | PENDIENTE |         |                                                                                                                                   |
| T9.5  | Respaldos y restauración                 | PENDIENTE |         |                                                                                                                                   |
| T9.6  | Documentación final                      | PENDIENTE |         |                                                                                                                                   |
| T9.7  | Datos de demostración                    | PENDIENTE |         |                                                                                                                                   |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.
