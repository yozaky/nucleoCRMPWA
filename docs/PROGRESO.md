# Progreso de Núcleo

Última actualización: 2026-10-16 · Sesión n.º 6

## Estado actual

- Tarea en curso: ninguna; T1.7b2 terminada.
- Siguiente tarea: T1.7c; selección de empresa de una cuenta con varias membresías.
- Bloqueos: ninguno.

## Punto de retoma

T1.5 terminada en siete partes: registro, verificación, sesiones, recuperación, guardia JWT y GET /me.
T1.6 dividida antes de implementar: a) derechos y suscripción; b) permisos; c) capacidades y límites.
T1.6a HECHA: servicio transaccional de derechos, estados efectivos, uso y GET /empresa/suscripcion.
T1.6b se divide en b1) autenticación global; b2) permisos/alcances; b3) opciones y límite por usuario.
T1.6b1 HECHA: JWT por omisión, rutas públicas explícitas y TenantGuard dentro de la transacción.
T1.6b2 HECHA: decorador/guardia, alcance efectivo, restricciones y matriz de 21 permisos por cuatro roles.
T1.6b3 HECHA: cobro opcional por membresía y límite por usuario verificado.
T1.6c dividida antes de implementar en c1) capacidades/modos y c2) cupos/exclusión mutua.
T1.6c1 HECHA: capacidades y modos escritura/lectura/exportación comprobados antes del controlador.
T1.6c2 HECHA: cupos, CuentaContra, conteos reales, lotes, bytes y último cupo concurrente verificados.
T1.7 dividida antes de implementar en a) membresías; b) invitaciones y aceptación; c) selección de empresa.
T1.7a HECHA: GET /usuarios y PATCH /usuarios/{membresia_id}, cursor, versión, roles/opciones y último dueño.
T1.7b dividida antes de implementar en b1) proyección por hash y políticas transaccionales; b2) envío/aceptación.
T1.7b1 HECHA: acceso_invitacion solo guarda hash e ids; trigger protegido y lectura sin abrir invitacion por RLS.
T1.7b2 HECHA: correo local, cuenta nueva/existente, consentimiento, capacidad/cupo y consumo atómico.
Los enlaces duran siete días; reenviar reemplaza el anterior. Aceptar no inicia sesión ni cambia el perfil existente.
T1.7c PENDIENTE: cumplir POST /auth/cambiar-empresa previsto en sección 10 y listar las membresías propias.
Reutilizar refresh/cookie, bloqueo de usuario, rotación y vencimiento familiar; ninguna empresa por cabeceras.
T2.5 debe coordinar cambio/refresh y T3 impedir cambiar con operaciones locales sin enviar.
No inventar identidad/membresía: localizar hash, fijar RLS y comprobar destinatario, contraseña, invitador y cupo.
Suspender/baja bloquea usuario antes de empresa y revoca sesiones solo de ese negocio; no reviven al reactivar.
Reactivar comprueba cupo; Contador activo requiere su capacidad. Dos cambios simultáneos no eliminan al último dueño.
Reutilizar AutorizacionService, DerechosService, ContadoresLimite y LimitesService; no duplicar las políticas.
Aceptar invitaciones requiere resolver su token sin abrir RLS ni elegir empresa por datos no comprobados.
Conservar el orden de bloqueo de usuario antes de consumir tokens, como registro/refresh/recuperación.
Los vendedores nuevos deben iniciar en propios y sin cobrar; la edición de opciones ya es exclusiva del dueño.
Comprobar capacidad contador y cupo de usuarios al invitar/aceptar/reactivar; proteger todos los endpoints.
Los ajustes de límites sustituyen al máximo; capacidades usan 0/1. Gana el ajuste vigente más reciente.
Usuarios y archivos se cuentan de los datos; clientes/productos leen uso_empresa hasta T4.1/T4.2.
Esas tareas deben mantener la proyección en la misma transacción y usar conteos reales al validar cupos.
La consulta deriva estado por fecha, no guarda transiciones y no elimina datos al bajar de plan.
No hay pantallas Ionic aún. Los borradores legales y Mailer local impiden activar registro/correos en producción.
La recuperación usa enlaces de un uso y 45 minutos, revoca todas las sesiones y comparte el bloqueo de usuario.
La familia de refresh vence 30 días tras login; reutilizar un token rotado confirma revocación antes del 401.
PWA exige cookie y Origin=APP_ORIGIN; native exige refresh en el cuerpo. Ver sesiones.integration.mjs.
El cliente de T2.5 debe compartir una sola renovación y borrar Dexie al cerrar o detectar revocación.
JwtAuthGuard verifica firma/claims antes de fijar identidad y sid en símbolos del servidor; /me usa @Autenticado.
SesionVigenteInterceptor comprueba sesión, usuario, empresa, membresía y rol dentro de TenantContext.db.
Orden: TenantInterceptor, SesionVigenteInterceptor, PermisosInterceptor, CapacidadInterceptor, CuentaContraInterceptor y Zod.
Todas las comprobaciones usan la misma transacción con ReadCommitted explícito.
LimitesService bloquea por empresa hasta COMMIT/ROLLBACK; cambios de plan/cupo deben tomar el mismo bloqueo.
Usuarios/archivos tienen conteos reales; T4.1/T4.2 registrarán los de sus tablas y mantendrán uso_empresa.
Los marcadores del ejemplo de cuotas solo viven en las pruebas; no son un catálogo implementado.
GET /me entrega perfil y permisos efectivos de AutorizacionService, sin secretos.
Las consultas del perfil son secuenciales porque la transacción tiene una sola conexión PostgreSQL.
Autenticación, permisos, ajustes, capacidades/modos y cupos transaccionales listos.
UsuarioThrottlerGuard usa identidad de JwtAuthGuard; comparte cupo entre IP/dispositivos/empresas.
puede_cobrar solo habilita cobranza.cobrar propio al vendedor de esa membresía; PATCH /usuarios lo administra.
Las guardias Nest corren antes de los interceptores: las comprobaciones que requieren RLS van dentro de la transacción.
Los servicios usan TenantContext.db; ninguna entrada puede escoger la empresa de la petición.
acceso_membresia conserva solo identidad global mínima y su trigger; la API no escribe esa proyección.
auth-fixture.mjs comparte HTTP, correo sintético y limpieza exclusiva de sus registros en nucleo_test.
Ambas bases tienen 32 tablas y seis migraciones aplicadas; la sexta agrega acceso_invitacion.
Las dos aplicaciones se repitieron sin cambios y db:check confirma roles, extensiones y conexiones.
No reescribir migraciones aplicadas. El health sigue siendo solo del proceso y no exige base.
Verificar: pnpm lint, pnpm typecheck, pnpm test, pnpm test:db, pnpm check:emoji y pnpm db:check.
Última verificación: 639 pruebas aprobadas (235 API, 209 shared, 12 scripts y 183 PostgreSQL/HTTP).
Lint, tipos, compilación, detector y db:check en verde. CI preparada; ejecución en GitHub pendiente.
Docker no está instalado; no se desplegó ni hizo push. T1.7b2 cerrada con etiqueta [T1.7b2].
Archivos sin commit: ninguno al cerrar T1.7b2. .env permanece ignorado; no imprimir ni copiar la llave JWT.
Sin bloqueos técnicos; datos legales, revisión y consentimiento con cliente_id corresponden a T8.4.

## Tareas

| ID     | Tarea                                    | Estado    | Commit   | Notas                                                                                                                             |
| ------ | ---------------------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| T0.1   | Crear el repositorio                     | HECHA     | d14c8c4  |                                                                                                                                   |
| T0.2   | Persistir este prompt                    | HECHA     | dc93125  | 60 tareas e instrucciones literales.                                                                                              |
| T0.3   | Verificar el entorno                     | HECHA     | 52dca12  | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                              |
| T0.4   | Calidad de código                        | HECHA     | 04bcb95  | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                             |
| T0.5   | Base de datos local                      | HECHA     | 3e1313e  | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                             |
| T0.6   | CI y plantillas de GitHub                | HECHA     | 9d7d0ff  | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                             |
| T0.7   | Plantillas de infraestructura            | HECHA     | 4902417  | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.        |
| T1.1   | Paquete compartido                       | HECHA     | 1e3afe4  | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                                 |
| T1.1a  | Reglas puras y utilidades compartidas    | HECHA     | 1cf6c8b  | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                    |
| T1.1b  | Esquemas de dominio y entradas de API    | HECHA     | 1e3afe4  | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.                |
| T1.2   | Base del API                             | HECHA     | 7c2c027  | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                          |
| T1.2a  | Arranque y configuración del API         | HECHA     | 878bc60  | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.              |
| T1.2b  | Seguridad HTTP, errores y observabilidad | HECHA     | 7c2c027  | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente.     |
| T1.3   | Esquema y migración inicial              | HECHA     | bc7ab4e  | Completadas las partes a, b y c con migración, siembra y consultas reales en ambas bases.                                         |
| T1.3a  | Prisma y esquema inicial                 | HECHA     | 8a95064  | Esquema validado, cliente CommonJS generado y herramientas seguras probadas.                                                      |
| T1.3b  | Migración inicial y pruebas de base      | HECHA     | 3a4d2fd  | Aplicada dos veces en ambas bases; diez pruebas reales de estructura, triggers, permisos y RLS aprobadas.                         |
| T1.3c  | Siembra y conexión Prisma del API        | HECHA     | bc7ab4e  | Cuatro planes y catálogos en ambas bases, Prisma como nucleo_app, siembra idempotente y CI preparada; 377 pruebas aprobadas.      |
| T1.4   | RLS y contexto de empresa                | HECHA     | be6cd88  | Contexto CLS, transacción por petición, aislamiento y concurrencia real, rollback del controlador/serialización y pool sin fugas. |
| T1.5   | Autenticación                            | HECHA     | d01b92b  | Siete partes completas; registro, sesiones, recuperación y perfil comprobados con 511 pruebas.                                    |
| T1.5a  | Seguridad y correo local                 | HECHA     | 726fcea  | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                    |
| T1.5b  | Persistencia para registro               | HECHA     | 6c4231a  | Segunda migración en ambas bases; 30 tablas, 29 pruebas PostgreSQL/HTTP aprobadas y comprobaciones en verde.                      |
| T1.5c  | Registro y verificación de correo        | HECHA     | ada0fb5  | Alta atómica, documentos versionados y verificación de un uso; 433 pruebas aprobadas y comprobaciones en verde.                   |
| T1.5d  | Acceso con bloqueo temporal              | HECHA     | 7df721d  | Identidad global mínima, login, JWT/cookies, bloqueo y concurrencia real; 442 pruebas aprobadas.                                  |
| T1.5e  | Rotación y revocación de sesiones        | HECHA     | 84f21b3  | Rotación, reutilización, cierre actual/todos y protección de cookies; 458 pruebas aprobadas.                                      |
| T1.5f  | Recuperación de acceso                   | HECHA     | 6540d8d  | Recuperación de un uso, reenvío, bloqueo uniforme y carreras reales verificadas; 474 pruebas aprobadas.                           |
| T1.5g  | Guardia JWT y perfil de sesión           | HECHA     | d01b92b  | JWT verificado, vigencia real dentro de la transacción y perfil mínimo; 511 pruebas aprobadas.                                    |
| T1.6   | Autorización, capacidades y límites      | HECHA     | 5b6c532  | Derechos, matriz por rol, capacidades, modos y cupos transaccionales; 599 pruebas aprobadas.                                      |
| T1.6a  | Derechos vigentes y suscripción          | HECHA     | 675a3ac  | GET /empresa/suscripcion, ajustes/fechas/uso y aislamiento verificados; 555 pruebas aprobadas.                                    |
| T1.6b  | Autorización y alcance por rol           | HECHA     | 226634a  | Protección global, matriz, alcances, cobro opcional y límite por usuario completos.                                               |
| T1.6b1 | Autenticación global y membresía         | HECHA     | 6936ca2  | Protección por omisión y contexto con JWT/sesiones reales; verificaciones en verde.                                               |
| T1.6b2 | Permisos y alcance por rol               | HECHA     | 7539a79  | 21 permisos por cuatro roles, alcance de clientes, /me y campos restringidos; 571 pruebas aprobadas.                              |
| T1.6b3 | Ajustes y límite por usuario             | HECHA     | 226634a  | Quinta migración aplicada y repetida en ambas bases, permisos y límites por usuario; 576 pruebas aprobadas.                       |
| T1.6c  | Capacidades y límites transaccionales    | HECHA     | 5b6c532  | Capacidades/modos y exclusión mutua por empresa comprobados con PostgreSQL real.                                                  |
| T1.6c1 | Capacidades y modos de acceso            | HECHA     | 6518b2a  | Capacidades/ajustes, lectura/exportación, gracia y aislamiento; 586 pruebas aprobadas.                                            |
| T1.6c2 | Cupos y concurrencia                     | HECHA     | 5b6c532  | Conteos, último cupo concurrente, lotes, bytes y rollback; 599 pruebas aprobadas.                                                 |
| T1.7   | Usuarios e invitaciones                  | EN CURSO  |          | Dividida en membresías e invitaciones antes de implementar.                                                                       |
| T1.7a  | Consultar y editar membresías            | HECHA     | 8ff6bfc  | Listado y edición, RLS, cuotas y carreras de suspensión/último dueño; 617 pruebas aprobadas.                                      |
| T1.7b  | Invitaciones y aceptación                | HECHA     | [T1.7b2] | Localizador protegido, correo local, credenciales, consentimiento y cupo atómicos.                                                |
| T1.7b1 | Persistencia de invitaciones             | HECHA     | b0c42cb  | Sexta migración, localizador protegido y políticas dentro de una transacción; 622 pruebas aprobadas.                              |
| T1.7b2 | Envío y aceptación de invitaciones       | HECHA     | [T1.7b2] | Diecisiete casos HTTP nuevos; 639 pruebas aprobadas, lint, tipos y detector en verde.                                             |
| T1.7c  | Selección de empresa                     | PENDIENTE |          | Consulta de membresías propias y cambio de sesión, previsto en el contrato de cuenta.                                             |
| T1.8   | Bitácora de auditoría                    | PENDIENTE |          |                                                                                                                                   |
| T2.1   | Crear la app                             | PENDIENTE |          |                                                                                                                                   |
| T2.2   | Tokens y paletas                         | PENDIENTE |          |                                                                                                                                   |
| T2.3   | Tema claro, oscuro y sistema             | PENDIENTE |          |                                                                                                                                   |
| T2.4   | Navegación, layout e iconos              | PENDIENTE |          |                                                                                                                                   |
| T2.5   | Cliente HTTP y sesión                    | PENDIENTE |          |                                                                                                                                   |
| T2.6   | Pantallas de acceso                      | PENDIENTE |          |                                                                                                                                   |
| T2.7   | PWA                                      | PENDIENTE |          |                                                                                                                                   |
| T2.8   | Ajustes                                  | PENDIENTE |          |                                                                                                                                   |
| T3.1   | Dexie y repositorios                     | PENDIENTE |          |                                                                                                                                   |
| T3.2   | API de sincronización                    | PENDIENTE |          |                                                                                                                                   |
| T3.3   | Motor de sincronización                  | PENDIENTE |          |                                                                                                                                   |
| T3.4   | Pruebas de caos de sincronización        | PENDIENTE |          |                                                                                                                                   |
| T4.1   | API de catálogo e inventario base        | PENDIENTE |          |                                                                                                                                   |
| T4.2   | API de clientes                          | PENDIENTE |          |                                                                                                                                   |
| T4.3   | Importación de CSV y Excel               | PENDIENTE |          |                                                                                                                                   |
| T4.4   | UI de clientes                           | PENDIENTE |          |                                                                                                                                   |
| T4.5   | UI de productos                          | PENDIENTE |          |                                                                                                                                   |
| T4.6   | UI de importación                        | PENDIENTE |          |                                                                                                                                   |
| T5.1   | API del CRM                              | PENDIENTE |          |                                                                                                                                   |
| T5.2   | UI del CRM                               | PENDIENTE |          |                                                                                                                                   |
| T5.3   | CRM sin conexión                         | PENDIENTE |          |                                                                                                                                   |
| T6.1   | API de cotizaciones y folios             | PENDIENTE |          |                                                                                                                                   |
| T6.2   | PDF de cotización                        | PENDIENTE |          |                                                                                                                                   |
| T6.3   | API de pedidos                           | PENDIENTE |          |                                                                                                                                   |
| T6.4   | API de notas de venta                    | PENDIENTE |          |                                                                                                                                   |
| T6.5   | UI de cotizaciones                       | PENDIENTE |          |                                                                                                                                   |
| T6.6   | UI de pedidos y notas de venta           | PENDIENTE |          |                                                                                                                                   |
| T7.1   | API de pagos y saldos                    | PENDIENTE |          |                                                                                                                                   |
| T7.2   | Recordatorios de cobro                   | PENDIENTE |          |                                                                                                                                   |
| T7.3   | UI de cobranza                           | PENDIENTE |          |                                                                                                                                   |
| T7.4   | API de inventario                        | PENDIENTE |          |                                                                                                                                   |
| T7.5   | UI de inventario                         | PENDIENTE |          |                                                                                                                                   |
| T7.6   | Notas de venta y pagos sin conexión      | PENDIENTE |          |                                                                                                                                   |
| T8.1   | Panel                                    | PENDIENTE |          |                                                                                                                                   |
| T8.2   | Notificaciones                           | PENDIENTE |          |                                                                                                                                   |
| T8.3   | Android con Capacitor                    | PENDIENTE |          |                                                                                                                                   |
| T8.4   | Privacidad                               | PENDIENTE |          |                                                                                                                                   |
| T8.5   | Plan, uso y administración               | PENDIENTE |          |                                                                                                                                   |
| T9.1   | Pruebas transversales                    | PENDIENTE |          |                                                                                                                                   |
| T9.2   | Rendimiento y datos                      | PENDIENTE |          |                                                                                                                                   |
| T9.3   | Accesibilidad y revisión visual          | PENDIENTE |          |                                                                                                                                   |
| T9.4   | Seguridad                                | PENDIENTE |          |                                                                                                                                   |
| T9.5   | Respaldos y restauración                 | PENDIENTE |          |                                                                                                                                   |
| T9.6   | Documentación final                      | PENDIENTE |          |                                                                                                                                   |
| T9.7   | Datos de demostración                    | PENDIENTE |          |                                                                                                                                   |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.
