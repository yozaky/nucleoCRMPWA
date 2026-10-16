# Progreso de Núcleo

Última actualización: 2026-10-16 · Sesión n.º 4

## Estado actual

- Tarea en curso: ninguna; T1.5a cerrada, T1.5 continúa por partes.
- Siguiente tarea: T1.5b.
- Bloqueos: ninguno.

## Punto de retoma

T1.5a terminada: Argon2id, JWT estricto de 15 minutos, tokens opacos y contrato de correo local.
Sigue T1.5b: migración de tokens de un uso y tablas mínimas para inicializar empresas.
T1.5 sigue EN CURSO; todavía no hay endpoints de acceso ni registro.
Ambas bases conservan las 23 tablas y los planes/catálogos de T1.3c.
La guardia debe asignar SESION_AUTENTICADA solo después de verificar el JWT; no usar datos de entrada para elegir empresa.
Los servicios usan TenantContext.db. Para T1.6, revisar en DECISIONES el orden de guardias/interceptores de NestJS.
No reescribir la migración inicial aplicada. El health sigue siendo solo del proceso y no exige base.
Verificar: pnpm lint, pnpm typecheck, pnpm test, pnpm test:db, pnpm check:emoji y pnpm db:check.
Última verificación: 392 pruebas aprobadas (186 API, 194 shared y 12 scripts), lint, tipos y emojis en verde.
Las 23 pruebas PostgreSQL/HTTP de T1.4 no necesitaron repetición: esta parte no cambia la base ni el ciclo HTTP.
CI preparada; ejecución en GitHub pendiente. Docker no está instalado; no se desplegó ni hizo push.
Registrar al retomar el hash de [T1.5a]. Archivos sin commit al cierre: ninguno.
.env permanece ignorado. No hay bloqueos ni decisiones de negocio pendientes.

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
| T1.5a | Seguridad y correo local                 | HECHA     | [T1.5a] | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                    |
| T1.5b | Persistencia para registro               | PENDIENTE |         | Migración de tokens de un uso y tablas mínimas para los valores iniciales de una empresa.                                         |
| T1.5c | Registro y verificación de correo        | PENDIENTE |         | Alta atómica con plan Gratis, aceptación de versiones y correo de verificación.                                                   |
| T1.5d | Sesiones y recuperación de acceso        | PENDIENTE |         | Login, bloqueo temporal, rotación, revocación, recuperación y GET /me con pruebas HTTP reales.                                    |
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
