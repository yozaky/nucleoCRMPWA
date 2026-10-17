# Progreso de Núcleo

Última actualización: 2026-10-17 · Sesión n.º 8

## Estado actual

- Tarea en curso: ninguna; T2.5c2b1 HECHA.
- Siguiente tarea: T2.5c2b2, arranque, avisos y revisión visual.
- Bloqueos: ninguno.

## Punto de retoma

T2.5 se divide antes de implementar: a) cliente HTTP, versión y errores tipados;
b) transporte y sesión segura; c) renovación concurrente, integración y avisos.
T2.5a HECHA en d55587a: ApiClient valida cada respuesta con un esquema,
añade X-App-Version desde package.json y normaliza errores sin conservar cuerpos crudos.
Rutas relativas y origen HTTPS comprobados antes de enviar; cabeceras limitadas al API.
Verificación: pnpm lint; pnpm typecheck; pnpm --filter app test (40 pruebas);
pnpm check:emoji. Esta parte no cambia pantallas ni requiere nuevas capturas.
T2.5b HECHA en [T2.5b]: transporte web por cookie y nativo con refresh opaco en
@aparajita/capacitor-secure-storage 8.0.1, cargado solo en nativo. Sin respaldo en web.
El transporte guarda la rotación antes de devolver el JWT y descarta credenciales
consumidas o corruptas. SessionService de T2.5c serializará las llamadas al transporte;
todavía no se inicia sesión ni se renueva desde la app, para no activar flujo incompleto.
shared/http expone el mismo esquema de errores sin arrastrar validadores de dominio;
se descarga al fallar una petición. Build: 632.75 KB iniciales, 160.71 KB transferidos.
Verificación de T2.5b: lint, tipos, detector, build y 546 pruebas en verde
(252 API, 213 shared, 19 scripts y 62 app). Ejecución nativa real pendiente de T8.3.
T2.5b cerrada en 7a1820c. T2.5c se divide antes de implementar por tamaño:
c1) SessionService en memoria, derechos y renovación única; c2) coordinación entre
pestañas, interceptores, arranque y avisos. El flujo solo se habilita al integrar c2.
T2.5c1 HECHA en [T2.5c1]: sesión y JWT en memoria, derechos validados juntos,
renovación compartida por veinte llamadas, exclusión local de login/refresh/logout,
401 tardío sin nueva rotación y cierre sin resucitar la sesión. Contratos de limpieza
y comprobación de pendientes listos para Dexie en T3. Un fallo conserva el error público
y descarta acceso. No deducir permisos del rol ni restaurar con un perfil sin validar.
Pruebas: 79 Angular, lint, tipos y detector en verde. Sin cambio visual en esta parte.
Retomar T2.5c2: coordinar pestañas antes de habilitar la sesión en main.ts,
inyectar JWT solo al API, renovar/reintentar una vez, excluir peticiones públicas,
esperar restauración antes de rutas privadas y completar avisos con capturas.
T2.5c1 cerrada en 092bdc5. T2.5c2 se divide antes de implementar: a) coordinación
Web Locks/BroadcastChannel en memoria con pruebas; b) integración y revisión visual.
T2.5c2a HECHA en [T2.5c2a]: Web Locks serializa escritores de sesión del mismo
origen; BroadcastChannel comparte exclusivamente instantáneas del JWT en memoria,
con revisiones para descartar anuncios viejos tras cerrar. Una consulta dentro del
bloqueo recupera el último estado si la pestaña abrió después del anuncio. Nativo
solo usa su cola local; no crea canal. Si falta coordinación web se impide rotar.
94 pruebas Angular (15 nuevas), lint, tipos y detector en verde. Sin cambio visual.
No habilitar el transporte desde main hasta completar c2b; SessionService aún usa
solo su cola local. Integrar CoordinacionSesion.ejecutar alrededor de las operaciones,
usar el token compartido vigente antes de rotar y publicar cierre/revocación.
T2.5c2a cerrada en d936f91. La integración final se divide antes de implementar:
b1) conectar sesión, coordinador e interceptores con pruebas HTTP; b2) arranque,
avisos y revisión de navegador. No habilitar main.ts hasta cerrar la integración.
T2.5c2b1 HECHA en [T2.5c2b1]: SessionService usa el coordinador y comparte JWT
vigente antes de rotar; vuelve a validar derechos en cada contexto. Publica cierre y
revocación, retira permisos ante cambio remoto y borra el refresh nativo al revocar.
sessionInterceptor espera restauración, adjunta JWT solo al API, renueva/repite una
vez y conserva cuerpo/Idempotency-Key. No renueva auth público ni invitaciones;
403/409/426 no se repiten. Si cambia el contexto no reenvía operaciones bajo otra cuenta.
Las llamadas tienen timeout de 15 segundos, según el contrato de Angular instalado.
112 pruebas Angular en verde. Retomar b2: registrar sessionInterceptor en main.ts,
esperar SessionService.restaurar en el arranque, completar avisos centrales y pruebas
de navegador/capturas. Todavía no hay sesión activa en la app, hasta ese cierre.
Reutilizar AccesoService (GET /me y GET /empresa/suscripcion validados juntos), RedService y
las guardias ya hechas. JWT solo en memoria. La restauración inicial debe terminar antes de
navegar al árbol privado; no reemplazar los derechos del API por permisos deducidos del rol.
Implementar renovación única/rotatoria, X-App-Version, Problem Details, avisos y almacenamiento
seguro nativo compatible con Capacitor 8.5.3. Probar 401/403/409/426 y concurrencia de renovación.
El acceso desde formularios se implementa en T2.6; /acceso sigue siendo una página vacía.

T2.4 HECHA: componentes/galería, guardias, menú móvil (hasta cinco enlaces), split-pane desde
992 px, Más y franja de red. Las rutas empresariales exigen sesión antes de descargar módulos.
Inicio ofrece una vista básica sin descargar panel si falta su capacidad o permiso.
La suscripción en lectura conserva consultas; en exportación bloquea el acceso de consulta.
No mostrar contador de pendientes hasta conectarlo a la outbox real de T3.
Vistas de desarrollo: /dev/navegacion/ajustes (completa) y /dev/navegacion-basica/clientes (solo CRM).
Tienen acceso sintético aislado por ruta; reutilizan las rutas reales y se excluyen de producción.
Dieciocho capturas revisadas en docs/capturas/T2.4 (layout, desconexión y acceso no disponible).
pnpm e2e:navegacion --capturas las regenera. Ajustes ya requiere sesión; la prueba del selector
usa la vista de desarrollo hasta poder iniciar sesión con el cliente real de T2.5/T2.6.
El usuario aprobó el diseño de la galería el 2026-10-17; se conserva esa base visual.
T2.4a agrega nu-importe, nu-estado-etiqueta, nu-avatar-iniciales, nu-vacio y nu-esqueleto-lista.
Importes desde shared, sin conversión decimal a number. Ionicons outline con registro explícito.
/dev/estilos muestra el sistema completo y se excluye del build de producción mediante rutas reemplazadas.
Galería comprobada en seis vistas; 24 capturas revisadas en docs/capturas/T2.4a.
El campo validado usa FormControl: el ValueAccessor de Ionic retira clases de validación manuales.
IonContent ya es main: no anidar otro main. El navegador comprueba región única y foco del modal.
Se corrigieron borde outline, sombras de encabezado y radios frente a la especificidad de Ionic.
El modal se captura después de didPresent; el arranque considera movimiento reducido de Ionic.

Verificación al cierre: lint, tipos estrictos, 500 pruebas API/shared/scripts/app y build en verde.
Son 252 API, 213 shared, 19 herramientas y 16 Angular (Vitest 4.1.12/jsdom 29.1.1).
Las 219 pruebas PostgreSQL/HTTP pasaron al cerrar T2.1b2; el backend no cambió en estas tareas de app.
Build app: 611.56 KB sin comprimir, transferencia estimada 154.84 KB más fuente de 26.83 KB.
Con pnpm dev:app activo: pnpm e2e:app; pnpm e2e:tema; pnpm e2e:estilos; pnpm e2e:navegacion.
Los cuatro comandos pasan: 18 rutas en ambos temas, galería, selector, navegación y conexión.
Capturas: pnpm capturas:app T2.4a /dev/estilos; pnpm e2e:estilos T2.4a.
Producción: pnpm --filter shared build; pnpm --filter app build; pnpm e2e:tema --produccion.
Ese último comando pasa sobre un servidor efímero en loopback con la CSP de Caddy: arranque,
preferencias y pestañas; rutas privadas sin sesión y ausencia de vistas/datos sintéticos en JS.
Calidad: pnpm lint; pnpm typecheck; pnpm test; pnpm check:emoji.
Detener dev:app antes de comandos que limpien/reconstruyan shared y reiniciarlo después,
para evitar que el compilador en vivo cachee declaraciones ausentes durante la generación.
El comando dev:app ya compila shared antes de servir; instalación congelada sin red comprobada.

T2.3 HECHA en caf18a5: Sistema/Claro/Oscuro persistente en Ajustes, arranque previo a Angular y CSP.
No editar el script en línea sin actualizar su hash de Caddy; la prueba lo detecta.
Ajustes contiene el selector; las demás páginas de módulos siguen vacías salvo títulos.
T2.1 HECHA en f998f7b; T2.2 en 57963e9. Angular 21 compatible con Node 22.20,
TypeScript 5.9 solo en app; backend/shared conservan 6.0.3. No actualizar estas decisiones sin motivo.
Ionic md, Signals, locale es-MX y proxy /api/** a 3000 comprobados; sin plataforma nativa.
Tailwind 4 sin preflight, CDK 21, Public Sans latino local en un WOFF2 de 26,832 bytes.
Fase 1 HECHA: OpenAPI con DTO por dominio, 33 tablas y ocho migraciones en ambas bases; no reescribirlas.

Precauciones para las siguientes tareas:

- Sesión: coordinar una sola rotación/cambio entre llamadas y pestañas; JWT solo en memoria.
  PWA usa cookie con Origin; nativo refresh en cuerpo. Reutilizar refresh revoca toda la familia.
  Su plazo de 30 días no se extiende al cambiar de empresa. No renovar el 401 de invitación pública.
- T3 debe impedir cambio de empresa con operaciones locales pendientes y borrar datos al confirmar
  el cambio o revocar/cerrar sesión. Invitaciones no reservan cupos y se aceptan sin iniciar sesión.
- Negocio: contexto CLS inmutable, JWT comprobado y una transacción ReadCommitted por petición.
  Empresa siempre desde sesión; auth público resuelve identidad y empresa mediante filas comprobadas.
  Orden: Tenant, SesionVigente, Permisos, Capacidad, CuentaContra, Bitacora y Zod.
- Reutilizar AutorizacionService, DerechosService y LimitesService. Cupos conservan bloqueo asesor
  hasta commit; usuario global se bloquea antes de empresa. T4 registrará conteos de clientes/productos.
- Auditoría y cambio confirman juntos, solo campos permitidos; no cuerpos, datos personales ni tokens.
  La FK compuesta a membresía sustituye la directa a usuario para evitar ciclos de bloqueos.
  El antes de membresía se captura después de bloquear, no antes de serializar escritores.

CI preparada; pendiente ejecución en GitHub. Docker ausente; sin despliegue ni push.
.env y tmp siguen ignorados; no imprimir secretos. El temporal de Ionic permanece porque
la revisión automática bloqueó su eliminación recursiva. No bloquea las tareas del producto.
Registro/correo en producción esperan textos legales revisados y transporte real en T8.4.
T2.4a cerrada en e316c45; T2.4b1 en c69148d.
T2.4b2a cerrada en 068755d. T2.4b2b y el cierre de T2.4 quedan en [T2.4b2b] del propio commit.
Archivos sin commit: ninguno tras el cierre. Servidor de desarrollo disponible en localhost:8100.
Instalación congelada sin red comprobada en T2.4b1; las dependencias no cambiaron.
Sin bloqueos técnicos ni decisiones pendientes que impidan continuar.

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
| T2.5     | Cliente HTTP y sesión                       | EN CURSO  |            | Dividida en a, b y c por tamaño; se cierra al completar las tres.                                                                 |
| T2.5a    | Cliente HTTP y errores                      | HECHA     | d55587a    | 24 pruebas nuevas; versión, esquemas, rutas y errores comprobados.                                                                |
| T2.5b    | Transporte seguro de sesión                 | HECHA     | 7a1820c    | Cookie web y almacén nativo, 22 pruebas nuevas y build comprobados.                                                               |
| T2.5c    | Renovación, integración y avisos            | EN CURSO  |            | Dividida en c1 y c2 por tamaño.                                                                                                   |
| T2.5c1   | Sesión en memoria y renovación única        | HECHA     | 092bdc5    | 17 pruebas nuevas; concurrencia, derechos, cierre y limpieza comprobados.                                                         |
| T2.5c2   | Coordinación web, integración y avisos      | EN CURSO  |            | Dividida en c2a y c2b por tamaño.                                                                                                 |
| T2.5c2a  | Coordinación entre pestañas                 | HECHA     | d936f91    | 15 pruebas nuevas; bloqueo web, canal en memoria y mensajes viejos comprobados.                                                   |
| T2.5c2b  | Integración HTTP, arranque y avisos         | EN CURSO  |            | Dividida en b1 y b2 por tamaño.                                                                                                   |
| T2.5c2b1 | Integración de sesión e interceptores       | HECHA     | [T2.5c2b1] | 18 pruebas nuevas; renovación HTTP y cambios de contexto comprobados.                                                             |
| T2.5c2b2 | Arranque, avisos y revisión visual          | PENDIENTE |            | Activación del cliente, avisos y navegador.                                                                                       |
| T2.6     | Pantallas de acceso                         | PENDIENTE |            |                                                                                                                                   |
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
