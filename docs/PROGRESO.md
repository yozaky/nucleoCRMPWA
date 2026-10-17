# Progreso de Núcleo

Última actualización: 2026-10-17 · Sesión n.º 9

## Estado actual

- Tarea en curso: ninguna; T2.6c HECHA.
- Siguiente tarea: T2.6d, E2E real de acceso.
- Bloqueos: ninguno.

## Punto de retoma

T2.6 EN CURSO, dividida antes de implementar: a) inicio y cierre de sesión;
b) registro y documentos; c) verificación y recuperación; d) E2E con API real.
T2.6a HECHA en ba234e3; T2.6b en 5b2c579; T2.6c en [T2.6c]. Retomar T2.6d.
Pantallas públicas completas: /acceso, registro, olvide-password, reenviar,
verificar y restablecer. Las dos últimas respetan los enlaces #token del correo,
retiran el fragmento de la dirección y esperan confirmación antes de consumirlo.
El token no se guarda; se descarta al salir y no se reenvía después de consumirse.
Restablecer limpia la sesión local usando el contexto previo, sin revocar otra cuenta.
138 pruebas Angular, lint, typecheck, build y check:emoji aprobados.
pnpm e2e:enlaces --capturas: 24 capturas revisadas, cuatro rutas y seis vistas.
Sigue pendiente T2.6d: ciclo completo contra el API real y nucleo_test.
Registro en /acceso/registro: documentos desde el API, términos y encargo en modal,
aviso de privacidad simplificado/integral, dos aceptaciones explícitas y versiones
validadas. Un 409 de versión descarta documentos/aceptaciones; exige recargar y leer.
129 pruebas Angular, lint, typecheck, build, check:emoji y CSP en verde.
pnpm e2e:registro --capturas: 18 vistas revisadas; HTTP simulado. No dar T2.6 por
HECHA antes del E2E real de T2.6d. El bloqueo de registro en producción sigue vigente.
Login en /acceso y cierre en Ajustes reutilizan SessionService. Validación compartida,
errores recuperables y bloqueo de doble envío. El login enlaza al registro.
Verificación de esta parte: lint, typecheck, 124 pruebas Angular, build y check:emoji.
pnpm e2e:acceso --capturas pasa con HTTP simulado; seis capturas revisadas en
docs/capturas/T2.6a. El ciclo contra API real sigue pendiente de T2.6d.
T2.5 HECHA: cliente HTTP, sesión segura, renovación única y avisos integrados.
Partes: d55587a (a), 7a1820c (b), 092bdc5 (c1), d936f91 (c2a),
ab1160f (c2b1) y 3842827 (c2b2).
No rehacer navegación, componentes ni decisiones de autenticación del API.

SessionService.restaurar se espera en main.ts antes de la navegación inicial.
El JWT vive solo en memoria; la PWA usa cookie HttpOnly y el nativo un almacén
seguro cargado solo en nativo. Android real y API_ORIGIN HTTPS se verifican en T8.3.
SessionService.iniciar recibe correo/password validados; cerrar admite todas.
ApiClient.request recibe el esquema compartido de respuesta; las llamadas públicas
usan publica: true y las pantallas que muestran su propio error, silenciosa: true.
No renovar los 401 públicos de auth ni de /invitaciones/aceptar.
No reintentar escrituras bajo otra cuenta/empresa; el interceptor comprueba contexto.
Web Locks y BroadcastChannel coordinan la sesión sin guardar tokens en almacenamiento.
Los derechos siempre proceden de /me y /empresa/suscripcion, validados juntos.

T3 conectará LIMPIAR_DATOS_SESION y PERMITIR_CIERRE_SESION con Dexie y la outbox.
Advertir de pendientes antes de cerrar/cambiar; esperar la limpieza al revocar/cerrar.
No hay base local aún. El cambio de empresa debe respetar esos contratos antes de su UI.
La rotación no prolonga los 30 días de la familia; reutilizar refresh revoca la familia.
No mostrar contador de pendientes hasta tener la outbox real.

Verificación de cierre: pnpm lint; pnpm typecheck; pnpm test (601 pruebas:
252 API, 213 shared, 19 herramientas y 117 Angular); pnpm check:emoji; build app.
Con dev:app activo: pnpm e2e:app; pnpm e2e:navegacion; pnpm e2e:estilos;
pnpm e2e:sesion. Este último usa HTTP simulado; el E2E con API/PostgreSQL real
corresponde a T2.6. No se modificaron datos ni migraciones en T2.5.
Doce capturas revisadas en docs/capturas/T2.5; regenerar: pnpm e2e:sesion --capturas.
Producción: pnpm --filter app build; pnpm e2e:tema --produccion (CSP y exclusión de dev).
pnpm e2e:tema también pasa en desarrollo. Instalación congelada y sin red comprobada.
Build inicial T2.6b: 583.84 KB, transferencia estimada 158.35 KB. Los validadores,
componentes diferidos y fuente agregan solicitudes; esto no mide el total de red.
Se usan subrutas públicas de Ionic en main/AppComponent para conservar la carga
diferida al agregar formularios. Presupuestos sin cambios; medición real en T9.2.
Detener el servidor antes de comandos que limpien/reconstruyan shared y reiniciarlo
después si el compilador en vivo cachea declaraciones ausentes durante la generación.
dev:app ya prepara shared; el servidor existente está ligado a localhost:8100.

La galería aprobada el 2026-10-17 se conserva. /dev/estilos, /dev/navegacion,
/dev/navegacion-basica y /dev/http son vistas de desarrollo excluidas de producción.
Ajustes y el árbol privado exigen sesión; /acceso ya contiene el login de T2.6a.
Angular 21/TypeScript 5.9 en app; API/shared con TypeScript 6.0.3 y Node 22.20.
No actualizar esas versiones sin motivo. Capacitor 8.5.3 y plugin seguro 8.0.1.
Fase 1 cerrada: 33 tablas y ocho migraciones; no reescribirlas. PostgreSQL en 5432.
Reutilizar contexto CLS y una transacción por petición; empresa siempre desde sesión,
autorización/capacidades/cupos/auditoría ya comprobados. No deducir derechos del rol.
Registro y correo en producción esperan textos legales revisados y transporte de T8.4.
CI preparada; ejecución en GitHub pendiente. Docker ausente; sin despliegue ni push.
.env y tmp permanecen ignorados. No imprimir secretos ni borrar archivos fuera del repo.

Archivos sin commit: ninguno tras el cierre de T2.6c. Sin bloqueos ni decisiones
pendientes que impidan T2.6d. No se afirma ejecución en Android.

## Tareas

| ID       | Tarea                                       | Estado    | Commit     | Notas                                                                                                                             |
| -------- | ------------------------------------------- | --------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| T0.1     | Crear el repositorio                        | HECHA     | d14c8c4    |                                                                                                                                   |
| T0.2     | Persistir este prompt                       | HECHA     | dc93125    | 60 tareas e instrucciones literales.                                                                                              |
| T0.3     | Verificar el entorno                        | HECHA     | 52dca12    | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                              |
| T0.4     | Calidad de código                           | HECHA     | 04bcb95    | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                             |
| T0.5     | Base de datos local                         | HECHA     | 3e1313e    | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                             |
| T0.6     | CI y plantillas de GitHub                   | HECHA     | 9d7d0ff    | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                             |
| T0.7     | Plantillas de infraestructura               | HECHA     | 4902417    | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.        |
| T1.1     | Paquete compartido                          | HECHA     | 1e3afe4    | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                                 |
| T1.1a    | Reglas puras y utilidades compartidas       | HECHA     | 1cf6c8b    | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                    |
| T1.1b    | Esquemas de dominio y entradas de API       | HECHA     | 1e3afe4    | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.                |
| T1.2     | Base del API                                | HECHA     | 7c2c027    | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                          |
| T1.2a    | Arranque y configuración del API            | HECHA     | 878bc60    | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.              |
| T1.2b    | Seguridad HTTP, errores y observabilidad    | HECHA     | 7c2c027    | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente.     |
| T1.3     | Esquema y migración inicial                 | HECHA     | bc7ab4e    | Completadas las partes a, b y c con migración, siembra y consultas reales en ambas bases.                                         |
| T1.3a    | Prisma y esquema inicial                    | HECHA     | 8a95064    | Esquema validado, cliente CommonJS generado y herramientas seguras probadas.                                                      |
| T1.3b    | Migración inicial y pruebas de base         | HECHA     | 3a4d2fd    | Aplicada dos veces en ambas bases; diez pruebas reales de estructura, triggers, permisos y RLS aprobadas.                         |
| T1.3c    | Siembra y conexión Prisma del API           | HECHA     | bc7ab4e    | Cuatro planes y catálogos en ambas bases, Prisma como nucleo_app, siembra idempotente y CI preparada; 377 pruebas aprobadas.      |
| T1.4     | RLS y contexto de empresa                   | HECHA     | be6cd88    | Contexto CLS, transacción por petición, aislamiento y concurrencia real, rollback del controlador/serialización y pool sin fugas. |
| T1.5     | Autenticación                               | HECHA     | d01b92b    | Siete partes completas; registro, sesiones, recuperación y perfil comprobados con 511 pruebas.                                    |
| T1.5a    | Seguridad y correo local                    | HECHA     | 726fcea    | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                    |
| T1.5b    | Persistencia para registro                  | HECHA     | 6c4231a    | Segunda migración en ambas bases; 30 tablas, 29 pruebas PostgreSQL/HTTP aprobadas y comprobaciones en verde.                      |
| T1.5c    | Registro y verificación de correo           | HECHA     | ada0fb5    | Alta atómica, documentos versionados y verificación de un uso; 433 pruebas aprobadas y comprobaciones en verde.                   |
| T1.5d    | Acceso con bloqueo temporal                 | HECHA     | 7df721d    | Identidad global mínima, login, JWT/cookies, bloqueo y concurrencia real; 442 pruebas aprobadas.                                  |
| T1.5e    | Rotación y revocación de sesiones           | HECHA     | 84f21b3    | Rotación, reutilización, cierre actual/todos y protección de cookies; 458 pruebas aprobadas.                                      |
| T1.5f    | Recuperación de acceso                      | HECHA     | 6540d8d    | Recuperación de un uso, reenvío, bloqueo uniforme y carreras reales verificadas; 474 pruebas aprobadas.                           |
| T1.5g    | Guardia JWT y perfil de sesión              | HECHA     | d01b92b    | JWT verificado, vigencia real dentro de la transacción y perfil mínimo; 511 pruebas aprobadas.                                    |
| T1.6     | Autorización, capacidades y límites         | HECHA     | 5b6c532    | Derechos, matriz por rol, capacidades, modos y cupos transaccionales; 599 pruebas aprobadas.                                      |
| T1.6a    | Derechos vigentes y suscripción             | HECHA     | 675a3ac    | GET /empresa/suscripcion, ajustes/fechas/uso y aislamiento verificados; 555 pruebas aprobadas.                                    |
| T1.6b    | Autorización y alcance por rol              | HECHA     | 226634a    | Protección global, matriz, alcances, cobro opcional y límite por usuario completos.                                               |
| T1.6b1   | Autenticación global y membresía            | HECHA     | 6936ca2    | Protección por omisión y contexto con JWT/sesiones reales; verificaciones en verde.                                               |
| T1.6b2   | Permisos y alcance por rol                  | HECHA     | 7539a79    | 21 permisos por cuatro roles, alcance de clientes, /me y campos restringidos; 571 pruebas aprobadas.                              |
| T1.6b3   | Ajustes y límite por usuario                | HECHA     | 226634a    | Quinta migración aplicada y repetida en ambas bases, permisos y límites por usuario; 576 pruebas aprobadas.                       |
| T1.6c    | Capacidades y límites transaccionales       | HECHA     | 5b6c532    | Capacidades/modos y exclusión mutua por empresa comprobados con PostgreSQL real.                                                  |
| T1.6c1   | Capacidades y modos de acceso               | HECHA     | 6518b2a    | Capacidades/ajustes, lectura/exportación, gracia y aislamiento; 586 pruebas aprobadas.                                            |
| T1.6c2   | Cupos y concurrencia                        | HECHA     | 5b6c532    | Conteos, último cupo concurrente, lotes, bytes y rollback; 599 pruebas aprobadas.                                                 |
| T1.7     | Usuarios e invitaciones                     | HECHA     | 705d460    | Membresías, invitaciones y selección de empresa; 654 pruebas aprobadas.                                                           |
| T1.7a    | Consultar y editar membresías               | HECHA     | 8ff6bfc    | Listado y edición, RLS, cuotas y carreras de suspensión/último dueño; 617 pruebas aprobadas.                                      |
| T1.7b    | Invitaciones y aceptación                   | HECHA     | 002fee6    | Localizador protegido, correo local, credenciales, consentimiento y cupo atómicos.                                                |
| T1.7b1   | Persistencia de invitaciones                | HECHA     | b0c42cb    | Sexta migración, localizador protegido y políticas dentro de una transacción; 622 pruebas aprobadas.                              |
| T1.7b2   | Envío y aceptación de invitaciones          | HECHA     | 002fee6    | Diecisiete casos HTTP nuevos; 639 pruebas aprobadas, lint, tipos y detector en verde.                                             |
| T1.7c    | Selección de empresa                        | HECHA     | 705d460    | Consulta propia, cookies, rotación, aislamiento y concurrencia verificados; 654 pruebas aprobadas.                                |
| T1.8     | Bitácora de auditoría                       | HECHA     | bae01f3    | Persistencia inmutable, interceptor, consulta y autenticación; 695 pruebas aprobadas.                                             |
| T1.8a    | Persistencia de auditoría                   | HECHA     | 549e768    | Séptima migración repetida, RLS, privilegios y contratos; 661 pruebas aprobadas.                                                  |
| T1.8b    | Registro y consulta de auditoría            | HECHA     | 4c8ffb5    | Corrección de bloqueos, interceptor y consulta terminados.                                                                        |
| T1.8b1   | Referencia del actor sin bloqueo redundante | HECHA     | 3450619    | Octava migración repetida y prueba concurrente; 26 casos SQL pertinentes aprobados.                                               |
| T1.8b2   | Interceptor y consulta de auditoría         | HECHA     | 4c8ffb5    | Eventos seguros, filtros, roles, aislamiento y rollback; 686 pruebas aprobadas.                                                   |
| T1.8c    | Auditoría de autenticación                  | HECHA     | bae01f3    | Identidad comprobada, privacidad y rollback de accesos públicos; 695 pruebas aprobadas.                                           |
| T1.8d    | Contratos OpenAPI únicos                    | HECHA     | f6b45d6    | DTO por dominio, documento completo correcto y 39 pruebas HTTP pertinentes aprobadas.                                             |
| T2.1     | Crear la app                                | HECHA     | f998f7b    | Base, herramientas y rutas diferidas comprobadas.                                                                                 |
| T2.1a    | Base Ionic y compilación                    | HECHA     | 02c696b    | CLI, versiones compatibles, arranque, proxy, compilación y seis capturas revisadas.                                               |
| T2.1b    | Estructura, rutas y utilidades              | HECHA     | f998f7b    | Herramientas, fuente local y seis módulos diferidos.                                                                              |
| T2.1b1   | Herramientas y fuente local                 | HECHA     | 64c5663    | Tailwind/PostCSS sin preflight, CDK y fuente latina local; seis capturas y verificaciones en verde.                               |
| T2.1b2   | Rutas diferidas y páginas vacías            | HECHA     | f998f7b    | 696 pruebas, ocho rutas en ambos colores, build y seis capturas revisadas.                                                        |
| T2.2     | Tokens y paletas                            | HECHA     | 57963e9    | Tokens AA, escalas y mapeo Ionic/Tailwind; 483 pruebas y seis capturas revisadas.                                                 |
| T2.3     | Tema claro, oscuro y sistema                | HECHA     | caf18a5    | Arranque, persistencia, selector, teclado y build con CSP comprobados.                                                            |
| T2.3a    | Arranque, servicio de tema y CSP            | HECHA     | 4d9b6af    | Arranque sin Angular y build con CSP comprobados; 19 pruebas y seis capturas.                                                     |
| T2.3b    | Selector de tema en Ajustes                 | HECHA     | caf18a5    | Selección/recarga/teclado y error de guardado; seis capturas revisadas.                                                           |
| T2.4     | Navegación, layout e iconos                 | HECHA     | [T2.4b2b]  | Componentes, menú adaptable, guardias, red y 18 capturas; 500 pruebas y cuatro comprobaciones de navegador en verde.              |
| T2.4a    | Componentes, iconos y galería               | HECHA     | e316c45    | Cinco componentes, galería excluida de producción, 24 capturas y verificaciones en verde. Diseño aprobado por el usuario.         |
| T2.4b    | Navegación y guardias de rutas              | HECHA     | [T2.4b2b]  | Completadas b1, b2a y b2b; contrato de acceso preparado para T2.5.                                                                |
| T2.4b1   | Estado de acceso, guardias y red            | HECHA     | c69148d    | Once pruebas Angular; memoria sin tokens, guardias antes de cargar módulos y eventos de red. Sesión HTTP en T2.5.                 |
| T2.4b2   | Layout y navegación adaptables              | HECHA     | [T2.4b2b]  | Menú móvil/escritorio, rutas protegidas y revisión visual completa.                                                               |
| T2.4b2a  | Layout y vista de desarrollo                | HECHA     | 068755d    | Menú móvil/escritorio, Más, red y doce capturas revisadas; teclado y seis vistas comprobados.                                     |
| T2.4b2b  | Integración de rutas protegidas             | HECHA     | [T2.4b2b]  | Cinco pruebas Angular nuevas, 18 rutas, derechos limitados y producción sin vistas/datos sintéticos.                              |
| T2.5     | Cliente HTTP y sesión                       | HECHA     | [T2.5c2b2] | Todas las partes completas; 601 pruebas, navegador y doce capturas revisadas.                                                     |
| T2.5a    | Cliente HTTP y errores                      | HECHA     | d55587a    | 24 pruebas nuevas; versión, esquemas, rutas y errores comprobados.                                                                |
| T2.5b    | Transporte seguro de sesión                 | HECHA     | 7a1820c    | Cookie web y almacén nativo, 22 pruebas nuevas y build comprobados.                                                               |
| T2.5c    | Renovación, integración y avisos            | HECHA     | [T2.5c2b2] | Sesión en memoria, coordinación e integración cerradas.                                                                           |
| T2.5c1   | Sesión en memoria y renovación única        | HECHA     | 092bdc5    | 17 pruebas nuevas; concurrencia, derechos, cierre y limpieza comprobados.                                                         |
| T2.5c2   | Coordinación web, integración y avisos      | HECHA     | [T2.5c2b2] | Dos pestañas, arranque, errores y avisos comprobados.                                                                             |
| T2.5c2a  | Coordinación entre pestañas                 | HECHA     | d936f91    | 15 pruebas nuevas; bloqueo web, canal en memoria y mensajes viejos comprobados.                                                   |
| T2.5c2b  | Integración HTTP, arranque y avisos         | HECHA     | [T2.5c2b2] | Cliente activo con restauración y revisión visual.                                                                                |
| T2.5c2b1 | Integración de sesión e interceptores       | HECHA     | ab1160f    | 18 pruebas nuevas; renovación HTTP y cambios de contexto comprobados.                                                             |
| T2.5c2b2 | Arranque, avisos y revisión visual          | HECHA     | [T2.5c2b2] | Cinco pruebas nuevas, doce capturas y verificaciones en navegador.                                                                |
| T2.6     | Pantallas de acceso                         | EN CURSO  |            | Partes a, b, c y d; no cerrar hasta probar el ciclo contra nucleo_test.                                                           |
| T2.6a    | Inicio y cierre de sesión                   | HECHA     | ba234e3    | 124 pruebas Angular, teclado y errores en seis vistas; cierre respeta pendientes y comunica fallas remotas.                       |
| T2.6b    | Registro y documentos                       | HECHA     | 5b2c579    | 129 pruebas Angular, documentos versionados y 18 capturas revisadas.                                                              |
| T2.6c    | Verificación y recuperación                 | HECHA     | [T2.6c]    | 138 pruebas Angular, cuatro rutas y 24 capturas revisadas.                                                                        |
| T2.6d    | E2E real de acceso                          | PENDIENTE |            | Registro, verificación, login y logout contra el API y nucleo_test.                                                               |
| T2.7     | PWA                                         | PENDIENTE |            |                                                                                                                                   |
| T2.8     | Ajustes                                     | PENDIENTE |            |                                                                                                                                   |
| T3.1     | Dexie y repositorios                        | PENDIENTE |            |                                                                                                                                   |
| T3.2     | API de sincronización                       | PENDIENTE |            |                                                                                                                                   |
| T3.3     | Motor de sincronización                     | PENDIENTE |            |                                                                                                                                   |
| T3.4     | Pruebas de caos de sincronización           | PENDIENTE |            |                                                                                                                                   |
| T4.1     | API de catálogo e inventario base           | PENDIENTE |            |                                                                                                                                   |
| T4.2     | API de clientes                             | PENDIENTE |            |                                                                                                                                   |
| T4.3     | Importación de CSV y Excel                  | PENDIENTE |            |                                                                                                                                   |
| T4.4     | UI de clientes                              | PENDIENTE |            |                                                                                                                                   |
| T4.5     | UI de productos                             | PENDIENTE |            |                                                                                                                                   |
| T4.6     | UI de importación                           | PENDIENTE |            |                                                                                                                                   |
| T5.1     | API del CRM                                 | PENDIENTE |            |                                                                                                                                   |
| T5.2     | UI del CRM                                  | PENDIENTE |            |                                                                                                                                   |
| T5.3     | CRM sin conexión                            | PENDIENTE |            |                                                                                                                                   |
| T6.1     | API de cotizaciones y folios                | PENDIENTE |            |                                                                                                                                   |
| T6.2     | PDF de cotización                           | PENDIENTE |            |                                                                                                                                   |
| T6.3     | API de pedidos                              | PENDIENTE |            |                                                                                                                                   |
| T6.4     | API de notas de venta                       | PENDIENTE |            |                                                                                                                                   |
| T6.5     | UI de cotizaciones                          | PENDIENTE |            |                                                                                                                                   |
| T6.6     | UI de pedidos y notas de venta              | PENDIENTE |            |                                                                                                                                   |
| T7.1     | API de pagos y saldos                       | PENDIENTE |            |                                                                                                                                   |
| T7.2     | Recordatorios de cobro                      | PENDIENTE |            |                                                                                                                                   |
| T7.3     | UI de cobranza                              | PENDIENTE |            |                                                                                                                                   |
| T7.4     | API de inventario                           | PENDIENTE |            |                                                                                                                                   |
| T7.5     | UI de inventario                            | PENDIENTE |            |                                                                                                                                   |
| T7.6     | Notas de venta y pagos sin conexión         | PENDIENTE |            |                                                                                                                                   |
| T8.1     | Panel                                       | PENDIENTE |            |                                                                                                                                   |
| T8.2     | Notificaciones                              | PENDIENTE |            |                                                                                                                                   |
| T8.3     | Android con Capacitor                       | PENDIENTE |            |                                                                                                                                   |
| T8.4     | Privacidad                                  | PENDIENTE |            |                                                                                                                                   |
| T8.5     | Plan, uso y administración                  | PENDIENTE |            |                                                                                                                                   |
| T9.1     | Pruebas transversales                       | PENDIENTE |            |                                                                                                                                   |
| T9.2     | Rendimiento y datos                         | PENDIENTE |            |                                                                                                                                   |
| T9.3     | Accesibilidad y revisión visual             | PENDIENTE |            |                                                                                                                                   |
| T9.4     | Seguridad                                   | PENDIENTE |            |                                                                                                                                   |
| T9.5     | Respaldos y restauración                    | PENDIENTE |            |                                                                                                                                   |
| T9.6     | Documentación final                         | PENDIENTE |            |                                                                                                                                   |
| T9.7     | Datos de demostración                       | PENDIENTE |            |                                                                                                                                   |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.
- pnpm e2e:sesion; pnpm e2e:sesion --capturas; pnpm e2e:tema --produccion.
