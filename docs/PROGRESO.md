# Progreso de Núcleo

Última actualización: 2026-10-18 · Sesión n.º 18

## Estado actual

- Tarea en curso: ninguna; T3.3d2 terminada.
- Siguiente tarea: T3.3d3, captura y reconexión con API real.
- Bloqueos: ninguno.

## Punto de retoma

T3.3d se divide antes de implementar por alcance: d1 estado visible, contadores,
franja y botón manual; d2 bandeja de revisión; d3 E2E de captura sin conexión con
API/PostgreSQL reales y exclusión de pestañas. T3.3d1 HECHA: 153aa11.
T3.3d2 HECHA en el commit con [T3.3d2]: lista local de 50 por página, motivos sin
datos personales y reintento explícito solo de fallas transitorias de cliente.
Conserva op_id, propuesta y dependencias, y rechaza comprobantes activos/ámbitos
retirados. Móvil usa lista; escritorio, tabla. Seis capturas revisadas.
La ruta /sincronizacion está disponible desde Más y menú lateral. Presenta conteos
reales y botón manual, con estados de red, espera, envío, descarga y errores.
La franja sin red ya recibe el total; con red enlaza los problemas a la pantalla.
EstadoSyncService deriva su presentación del motor; no duplica cola ni timers.
Seguir con T3.3d3: E2E de captura/reconexión con API/PostgreSQL reales y pestañas.
Reutilizar repositorios, sesión, motor y UI existentes. No reenviar rechazos
automáticamente ni reutilizar op_id para una propuesta diferente. Respetar derechos
vigentes sin exponer propuestas con datos personales de un acceso anterior.
T3.3d3 conserva captura sin conexión/reconexión con API real, sin duplicados.
T3.3c3b2, T3.3c3b, T3.3c3 y T3.3c HECHAS: 77f99aa.
El contador suma cuerpos UTF-8 de push una vez por intento HTTP, incluidas las
repeticiones de auth; las descargas siguen solo por Resource Timing. Conserva
formato mes/bytes y no guarda contenido. Ajustes dice Datos registrados y explica
que es aproximado; seis capturas revisadas en docs/capturas/T3.3c3b2.
Seguir con la bandeja y el E2E real de T3.3d. Dividir antes de código si supera unos 15 archivos.
Reutilizar señales de SyncService, repositorios de clientes y outbox existentes.
No rehacer transporte, auth, motor ni descargas. T3.3c3b1 HECHA: 24c8e59.
SyncService ya está activo en main:
arranque tras restaurar sesión, regreso al primer plano, conexión y nueva operación
de outbox. Reutiliza MotorSync y ProgramadorSync; pausa al ocultar, perder red o
retirar el ámbito. Observa solo claves/estados, sin conservar propuestas en signals.
La primera lectura de cola precede al primer ciclo; los acuses no generan bucles.
La recuperación de auth local solo se intenta en un evento explícito, evitando
sondeos cuando onLine sigue verdadero sin servidor. Persistencia se solicita una
vez y su rechazo no bloquea descargas. Web Locks en web; exclusión en la misma
WebView nativa si falta esa API. El runtime queda precargado por la PWA.
T3.3d2/d3 agregan bandeja y captura sin conexión con API real.
La regresión de acceso ya verifica bootstrap y catálogos reales en IndexedDB;
todavía no es una prueba de captura de cliente desde una pantalla de negocio.
T3.3c3a HECHA: 6dab156.
El programador agrupa cambios a dos
segundos, respeta esperas incluso ante manual/primer plano, y usa reloj monotónico.
Mantiene el bloqueo durante la red; pausar cancela timer/turno e invalida el ciclo.
Reanudar espera la red vieja antes de empezar otra; no publica resultados tardíos.
Reutilizarlo y conservar la instancia de MotorSync para mantener sus esperas.
Al ocultar, perder red o cambiar ámbito, llamar pausar. La observación de la cola
debe detectar operaciones nuevas sin crear un bucle por sus estados de envío.
Definir el adaptador nativo; en web exigir el Web Lock existente. Errores de
sesión/versión/permisos/almacén detienen automatismos hasta comprobar recuperación.
La activación y las pruebas de eventos se completaron en c3b1; T3.3d conserva
estado visible/bandeja/E2E real de captura y reconexión.
T3.3c2b2 y T3.3c2 HECHAS: c000779.
Los proveedores de datos/sesión/cierre/recarga ya están
registrados en main; DatosDispositivoService comparte la instancia sin ciclos de DI.
PendientesService muestra confirmación Ionic: cerrar descarta con verbo explícito,
recargar conserva la cola; cancelar mantiene la pantalla también sin JWT. Los
avisos se agrupan/serializan y si hay más pendientes no se autoriza el descarte.
El acceso local muestra una franja y Ajustes sin inventar datos de perfil. El
código de datos y aviso se precarga en la PWA; el modal sigue diferido del inicial.
Las rutas de negocio deben haberse visitado bajo control del worker para abrir
sin red. T4 añadirá protección de formularios todavía sin guardar.
T3.3c2b1 HECHA: 9195f45. DatosSesion guarda sesion:lectura
atómicamente con contexto/derechos: solo ids, membresía, permisos, capacidades,
modo y fecha; sin perfil ni credenciales. Al reabrir valida época/identidad/huella
y antigüedad menor de 30 días; no crea contexto ni borra cola si rechaza la copia.
SessionService restaura lectura solo tras SIN_CONEXION al renovar y queda local,
sin JWT. El 504 del worker/proxy se clasifica como SIN_CONEXION: onLine puede seguir
en true aunque el servidor no sea accesible. No restaura ante 401/403/426/429,
errores de coordinación ni durante login.
AccesoService separa perfil autenticado y lectura local. Una revocación mientras
se espera impide publicar acceso tardío. Reutilizar estas capas; no rehacerlas.
No activar capturas de negocio antes de completar el motor en c3.
T3.3c2a HECHA: f7b55f9. DatosSesion serializa apertura/limpieza y publica ámbitos
solo tras confirmar IndexedDB. Huella de derechos sin perfil ni datos de contacto;
cambiar solo consumo mantiene el ámbito. Derechos diferentes retiran lecturas y
conservan outbox. Limpiar invalida en memoria antes de esperar y retira también un
contexto corrupto. Otra identidad no adopta la base sin cierre explícito.
SessionService espera PREPARAR_DATOS_SESION antes de publicar token/acceso y consulta
PERMITIR_CIERRE_SESION aun sin JWT en memoria. c2b2 ya conectó esos proveedores.
No repetir esta capa ni afirmar que ya existe E2E de captura real.

T3.3c está dividida en motor/transporte (c1), contexto/sesión (c2) y disparadores/
coordinación/contador (c3). T3.3c1 HECHA: dab283c. T3.3c2 contiene contexto/enlaces
(c2a) y restauración sin red/protección de pendientes (c2b).
MotorSync y TransporteHttpSync ya se activan mediante SyncService en el arranque.
Reutilizarlos, sin rehacer el ciclo ni el cliente HTTP.
El motor agrupa llamadas concurrentes, reanuda páginas, envía lotes causales y
cede al pull tras veinte lotes. Comprueba vigencia/época al volver de red. Un
cursor inválido reinicia bootstrap una sola vez por descarga, conservando cola.
Devuelve espera de 2/5/15/60 segundos; c3 debe programarla y coordinar pestañas.
No registrar nuevos datos personales ni JWT en meta. Conservar la apertura esperada
antes de confirmar sesión y la invalidación de ámbitos al limpiar; los avisos deben
consultar pendientes incluso si no hay token en memoria al abrir.
La restauración, cuenta/empresa y enlaces de cierre/recarga ya están activos;
c3 debe reutilizarlos para pausar/recrear el motor al cambiar el ámbito.
T3.3b HECHA: 128d51b.
ColaSync selecciona hasta 50 registros independientes, persiste comprobantes y
confirma resultados/cola/copias oficiales atómicamente. AdaptadoresCola comienza
con cliente y recompone la lectura sobre la última copia oficial con cambios
posteriores pendientes. Libera solo la hija inmediata con base_version confirmada;
no modifica datos ni op_id. Conflicto/rechazo conservan propuesta y dependencias
para revisión; transitorios agotan cuatro intentos, pero sesión/426/429 no.
RetirarLecturas también cancela el envío en curso para ignorar respuestas tardías.
T3.3a HECHA:
c1d3c91. T3.3 está dividida en descargas locales (a), confirmación de cola (b),
motor/sesión (c) y bandeja/E2E real (d). El motor está activo desde c3b1; las capturas
de negocio siguen pendientes. Leer docs/DATOS_LOCALES.md y docs/SINCRONIZACION.md.
DescargasLocales aplica páginas y checkpoint atómicamente con un comprobante
persistido y contexto/época; reanuda después de reabrir y rechaza páginas consumidas.
BaseLocal v2 conserva la migración v1 y añade remotos: última copia oficial o marca
de borrado, separada de las revisiones optimistas. Las operaciones no se modifican
al descargar. Los upserts conservan la fila pendiente; un delete retira datos
visibles y guarda solo la marca, conservando la cola para revisión. T3.3b ya usa
esa última copia oficial para reconciliar resultados y preservar cambios posteriores.
T3.2d y T3.2 HECHAS: bc80248. T3.2c2 HECHA: f90da66;
T3.2c1 HECHA: 503f132; T3.2a HECHA: 083d181; T3.2b HECHA: 21ba52a.
Leer docs/SINCRONIZACION.md y la sección 11 de docs/promp.md.
POST /sync/push aplica lotes de hasta 50 en orden, con
registro de manejadores y cliente como primera entidad. Valida permisos,
capacidad, alcance y cupo real; guarda respuesta y auditoría en la transacción
CLS/RLS. Repite la copia final sin escribir mientras conserve acceso actual.
Las acciones coinciden con la outbox: crear/actualizar/eliminar. Los conflictos
se resuelven por campo, sin reloj del dispositivo; el borrado gana. No rehacerlo.

GET /sync/bootstrap y GET /sync/pull ya existen con cursores HMAC ligados al
contexto, fecha del servidor, precisión de microsegundos, traslape inclusivo de
dos minutos y páginas de hasta 50. Solo avanzar checkpoint al completar el
intervalo. LectoresSync registra unidades, impuestos y clientes autorizados;
cada fase agrega sus entidades e historial. No rehacer los endpoints ni el push.
Bootstrap limita el total de clientes al máximo efectivo; pull no borra ni trunca
registros existentes al bajar de plan. Catálogos sin metadatos se repiten con
versión 1; T4.1 debe agregar versión/borrado antes de permitir su edición.

T3.3c debe integrar motor y sesión; T3.3d agrega bandeja y E2E real. No anunciar
todavía sincronización en la app. Respetar que caja recibe datos reducidos de cliente
(id, nombre, telefono, saldo_cache y versión en el sobre), sin inventar campos.
Un 409 ESTADO_INVALIDO de cursor requiere retirar lecturas anteriores y rehacer
bootstrap conservando aparte la outbox para revisar permisos. La huella de marcas
de responsable invalida cursores propios ante reasignación. Revocar sesión sí
borra la base completa. No perder operaciones locales al aplicar una página.
ClienteConsulta está declarado en shared y RegistroLectura lo admite; los comandos
de escritura exigen Cliente completo. Al retirar lecturas por permisos, se conserva
solo la outbox para revisión. Si vuelve una fila con pendientes, su revisión supera
las revisiones de la cola para que una confirmación vieja no la reemplace por error.

La migración 202610170001_sync_persistencia está aplicada y repetida en nucleo_dev
y nucleo_test. También 202610170002_cliente_versiones_campos se aplicó y repitió
en ambas bases. Hay 35 tablas/diez migraciones. No modificar las aplicadas.
Cliente ya existe con todos los campos, FK compuestas, RLS, índices y trigger de
versión; se adelantó solo su tabla desde T4.2 por la dependencia del manejador.
T4.2 debe reutilizarla y completar las entidades/endpoints/búsqueda restantes.
OperacionSync tiene PK empresa/op_id, RLS forzada e INSERT/SELECT para nucleo_app;
su respuesta no se actualiza ni elimina como API. No tiene trigger de versión.
El dispositivo debe corresponder a la persona de la membresía creadora. Los
fixtures limpian sus propias operaciones con migrator antes de borrar clientes.
PostgreSQL continúa en 5432; nunca imprimir conexiones ni usar postgres en el API.

El contador real de clientes está activo y sus pruebas adaptadas. Consultar
AutorizacionService, LimitesService y TenantContext; mantener
una sola transacción y no confiar en empresa/actor/dispositivo enviados en datos.
Comprobar permisos/alcance actuales antes de exponer respuestas históricas de sync.
No guardar rechazos definitivos por fallas transitorias, 401, 426 o 429.
T3.1 HECHA: 344eb5c y 0f7304e; no repetirla.

BaseLocal v2 contiene 25 entidades, outbox/meta/remotos, identidad y época. RepositorioLocal
lee con liveQuery a signals, carga/error y DestroyRef; páginas de hasta 50 sin
borrados. RepositorioClientes valida crear/editar/borrar y guarda registro/cola
atómicamente; conserva versión oficial, revisión local y dependencia causal.
El adaptador de cada dominio se añadirá en su fase. No hay nuevas pantallas ni
escrituras activas en el arranque. T3.3 debe conectar sesión, persistencia y motor
antes de habilitar las capturas de T4. No enviar operaciones dependientes juntas
ni reemplazar una revisión local posterior al confirmar una operación vieja.

T2.8 HECHA: 765ab8d (preferencias), ba569ad (contador) y d7b7e0d (pantalla/cierre).
T2.9 HECHA: 3e9228d (composición) y 69071f1 (patrón adaptable/cierre).
No rehacer tema, acceso, navegación, Ajustes ni PWA. Desde 992 px hay menú lateral
y composiciones de escritorio; en móvil, barra inferior. La galería muestra lista
y tabla con la misma colección/orden, cabecera fija y comparación decimal de saldos.
docs/ESCRITORIO.md describe las clases y su uso para las siguientes tareas de UI.
Los módulos posteriores deben entregar ambas vistas; T9.3 revisará todo el producto.

Verificación de T3.3d2: pnpm lint, pnpm typecheck, pnpm test (927: 249 shared,
272 API, 384 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
Nueve pruebas nuevas de revisión/reintento sobre IndexedDB, incluidas revocación,
privacidad, paginación y concurrencia. E2E de estado y variante --revision aprobados;
node scripts/verificar-estado-sync.mjs --revision --capturas genera las seis vistas
revisadas en docs/capturas/T3.3d2. Comprueba motivos, privacidad, reintento explícito
y conservación ante 403; API sintético. Ambas variantes se ejecutan en CI.
Sin migraciones ni dependencias nuevas. La edición de propuestas se integra en T4.4.

Verificación de T3.3d1: pnpm lint, pnpm typecheck, pnpm test (918: 249 shared,
272 API, 375 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
Doce pruebas nuevas de estados; la guardia también cubre /sincronizacion sin sesión.
E2E nuevo incluido en CI: node scripts/verificar-estado-sync.mjs --capturas.
Comprueba HTTP manual con teclado, conteos sobre IndexedDB, error y corte de red
en seis vistas. Seis capturas revisadas en docs/capturas/T3.3d1; API de presentación
sintético, sin afirmar captura de negocio. Regresiones de escritorio (16 vistas),
sesión local/PWA y acceso con API/PostgreSQL reales aprobadas. Sin migraciones.

Verificación de T3.3c3b2: pnpm lint, pnpm typecheck, pnpm test (906: 249 shared,
272 API, 363 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
21 pruebas focales de uso/interceptor, once nuevas. E2E de Ajustes con capturas
en seis vistas aprobado, incluido foco y texto Grande; regresión de acceso con
API/PostgreSQL real aprobada. Inicial: 625.10 KB, transferencia estimada 171.80 KB.
Sin cambios de dependencias ni migraciones. Referencias técnicas en DATOS_LOCALES.

Verificación de T3.3c3b1: pnpm lint, pnpm typecheck, pnpm test (895: 249 shared,
272 API, 352 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
18 pruebas nuevas de activación, pausas, cola, recuperación y bloqueo nativo.
E2E aprobados: node --test --test-concurrency=1 scripts/acceso.e2e.mjs (API/PostgreSQL
reales, bootstrap incluido), node scripts/verificar-sesion-local.mjs,
node scripts/verificar-ajustes.mjs, node scripts/verificar-pwa.mjs y
node scripts/verificar-actualizacion-pwa.mjs. Sin cambios visuales ni migraciones.
Inicial: 624.63 KB, transferencia estimada 171.56 KB; runtime de sync diferido.

Verificación de T3.3c3a: pnpm lint, pnpm typecheck, pnpm test (877: 249 shared,
272 API, 334 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
27 pruebas nuevas del programador/contrato de bloqueo: pnpm --filter app test
--include='src/app/core/programador-sync.spec.ts'. Cubren agrupación, eventos
durante la red, continuidad, esperas/429, reloj, pausa/destrucción, errores y dos
instancias con exclusión compartida. Sin cambios de UI, API, migraciones ni
dependencias. Build inicial sin crecimiento: 610.55 KB, unos 165.6 KB de transferencia.
No se repiten capturas/E2E: la capa nueva aún no está activada; c2b2 dejó verdes
el E2E de sesión local/actualización y la regresión de acceso contra el API real.

Verificación de T3.3c2b2: pnpm lint, pnpm typecheck, pnpm test (850: 249 shared,
272 API, 307 Angular y 22 herramientas), pnpm check:emoji y build aprobados.
Diez pruebas nuevas de proveedores/avisos y 504; 39 casos focalizados:
pnpm --filter app test --include='src/app/core/datos-sesion.providers.spec.ts'
--include='src/app/core/api-client.spec.ts' --include='src/app/shared/cerrar-sesion.component.spec.ts'.
E2E nuevo aprobado: node scripts/verificar-sesion-local.mjs --capturas, con PWA/CSP,
IndexedDB y actualización A/B reales; API de presentación sintético. 18 capturas
revisadas en docs/capturas/T3.3c2b2. Prepara cola válida como fixture; T3.3d sigue
pendiente para capturar cliente sin red y comprobarlo contra el API real.
Regresiones: Ajustes, PWA instalable/estructura, actualización y acceso con API/
PostgreSQL reales aprobadas. Inicial 610.55 KB, transferencia estimada unos 165.6 KB;
estructura precargada total 1,807,658 bytes (gzip de referencia 498,859 bytes).
No se tocaron presupuestos, API, migraciones ni dependencias.

Verificación de T3.3c2b1: pnpm lint, pnpm typecheck, pnpm test (840: 249 shared,
272 API, 297 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
Hay 24 pruebas nuevas; 70 focalizadas de contexto, acceso y sesión. Comando:
pnpm --filter app test --include='src/app/data/datos-sesion.spec.ts'
--include='src/app/core/session.service.spec.ts' --include='src/app/core/acceso.spec.ts'.
Cubren reapertura, caducidad/reloj, alteraciones, cola intacta, rollback, revocación,
errores HTTP/coordinación y vuelta al acceso validado. No hay cambios de pantalla,
API ni migraciones; b2 verificará la activación y el flujo visual.

Verificación de T3.3c2a: pnpm lint, pnpm typecheck, pnpm test (816: 249 shared,
272 API, 273 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
Hay 17 pruebas nuevas de contexto local y enlace a sesión; 37 casos focalizados:
pnpm --filter app test --include='src/app/data/datos-sesion.spec.ts'
--include='src/app/core/session.service.spec.ts'. Regresión E2E aprobada con build,
API y nucleo_test reales: node --test --test-concurrency=1 scripts/acceso.e2e.mjs,
en claro/móvil y oscuro/escritorio. No hay cambios de pantalla ni capturas nuevas.
En ese cierre no se activaron proveedores; c2b2 ya activó los de datos/sesión.
El motor y disparadores siguen pendientes de c3.

Verificación de T3.3c1: pnpm lint, pnpm typecheck, pnpm test (799: 249 shared,
272 API, 256 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
Hay 23 pruebas nuevas: motor con Dexie y red controlada, transporte con HTTP de
Angular. Cubren corte tras aplicar push, reanudación de páginas, permisos/época,
errores HTTP, espera, solo lectura, concurrencia, cursor inmóvil y cadenas largas.
Comando focalizado: pnpm --filter app test --include='src/app/core/*sync.spec.ts'.
No hubo cambios de pantallas, API, migraciones ni dependencias; el E2E real de
sin conexión sigue pendiente de T3.3d. Mantener esa limitación explícita.

Verificación de T3.3b: pnpm test aprobado (776: 249 shared, 272 API, 233 Angular y
22 herramientas). Hay 21 pruebas nuevas de ColaSync y 56 de datos locales en total.
Cubren orden/causalidad, cuerpo repetido, revisión posterior, conflictos/rechazos,
copias más nuevas, borrados, cuatro intentos, sesión/versión/429, aislamiento,
reapertura, dos conexiones, permisos/época y rollback completo. Comando focalizado:
pnpm --filter app test --include='src/app/data/*.spec.ts'. Lint, tipos, detector y
build aprobados. No hay cambio de interfaz ni de API;
no se repiten las integraciones SQL de T3.2d por esta capa local no activada.

Verificación de T3.3a: pnpm lint, pnpm typecheck, pnpm test (755: 249 shared,
272 API, 212 Angular y 22 herramientas), pnpm check:emoji y pnpm build aprobados.
Hay 13 pruebas nuevas de descargas con Dexie/fake-indexeddb y tres compartidas.
Cubren rollback por falla de checkpoint, concurrencia entre conexiones, páginas,
reanudación, traslape, centavos, versión atrasada, pendientes, caja, borrado,
empresa, permisos/época y migración v1 a v2 sin pérdida de cola/secuencia.
Regresión HTTP tras build: 42 integraciones reales de push/descarga/OpenAPI aprobadas.
Comando local: pnpm --filter app test --include='src/app/data/*.spec.ts'.
No se modificaron API, migraciones SQL, dependencias ni interfaz en T3.3a.

Verificación de T3.2d: pnpm lint, pnpm typecheck, pnpm test (739: 246 shared,
272 API, 199 Angular y 22 herramientas), pnpm check:emoji aprobados.
pnpm test:db aprobado: build y 268 integraciones reales, incluidas 16 nuevas de
descarga y una de OpenAPI. Las seis pruebas unitarias nuevas comprueban la firma.
No se repiten capturas/E2E visuales porque no hay cambios de interfaz ni arranque.
Comando focalizado tras build: node --test --test-concurrency=1
scripts/sync-lectura.integration.mjs scripts/sync-push.integration.mjs
scripts/openapi.integration.mjs. La suite completa sigue en pnpm test:db.

Verificación anterior de T3.2c2: pnpm lint; pnpm typecheck; pnpm test (733: 246 shared,
266 API, 199 Angular y 22 herramientas); pnpm test:db (251 integraciones reales,
incluidas 32 directas de PostgreSQL); pnpm build (incluido en test:db);
pnpm check:emoji. Todo aprobado. Hay 23 pruebas HTTP nuevas de push y una de
OpenAPI; prueban concurrencia/idempotencia, campos, borrado, cupos, permisos,
aislamiento, dispositivo, revocación durante espera y rollback por 500/429.
Comando focalizado tras build: node --test --test-concurrency=1
scripts/sync-push.integration.mjs scripts/openapi.integration.mjs.
Las pruebas SQL y la comprobación ampliada de Prisma cubren ambas
tablas, contexto, versión, decimales, unicidad, FK, privilegios y rollback. Se
repitió la prueba directa tras añadir la comprobación del privilegio de función.
Prisma validate/generate/format y migraciones repetidas en ambas bases aprobados.
pnpm install --frozen-lockfile --offline aprobado. Las 22 pruebas nuevas de datos
locales usan Dexie/fake-indexeddb y cubren rollback, dos conexiones, reloj atrasado,
migración sin perder la cola, cursor, contexto e invalidación de signals.
Comando focalizado: pnpm --filter app test --include='src/app/data/*.spec.ts'.
No se repitieron los E2E de interfaz: el cierre anterior dejó aprobadas estas
comprobaciones y T3.2c no modifica pantallas. El mínimo inicial admite la versión
actual 0.0.0; subirlo solo al publicar una versión estable correspondiente.
Build inicial actual: 604.88 KB; transferencia estimada 164.84 KB. Los recursos diferidos
y la fuente agregan tráfico. No modificar presupuestos para ocultar un crecimiento.
Pasaron e2e:escritorio (16 combinaciones), e2e:datos (16 y seis de componentes),
e2e:ajustes, e2e:tema --produccion, e2e:pwa, e2e:instalacion y e2e:pwa:actualizacion.
También node --test --test-concurrency=1 scripts/acceso.e2e.mjs con API/PostgreSQL
reales y CSP. pnpm e2e:acceso:real compila antes de ejecutarlo.

Capturas revisadas: T2.8a (6), T2.8c (18) y T2.9 (32), con sus archivos REVISION.
Los E2E de Ajustes/escritorio usan API HTTP sintético; el contador mide tráfico
real del navegador. e2e:datos compila la galería en un temporal propio y no necesita
dev:app ni modifica www. El E2E de acceso real limpia solo sus altas sintéticas.
CI incluye estas comprobaciones; su ejecución remota sigue pendiente del usuario.
No se afirma instalación física en Android/iPhone ni ejecución de Docker.

El preview en http://localhost:8100 se reinició con el build y la CSP actuales;
no es dev:app. Reenvía al API local 3000 cuando está disponible. node
scripts/preview-pwa.mjs sirve un build existente; pnpm preview:pwa vuelve a compilar.
Detener el preview antes de usar dev:app en ese puerto. Detener dev:app antes de
reconstruir shared y reiniciarlo después, para evitar dependencias rotas en Vite.
Si cambia el hash del script inicial en Caddy, reiniciar también el preview.
Los E2E usan servidores de loopback efímeros propios y los cierran al terminar.

Para T3: reutilizar los enlaces activos de LIMPIAR_DATOS_SESION,
PERMITIR_CIERRE_SESION y PERMITIR_RECARGA_PWA con Dexie/outbox. T4 debe añadir la
revisión de formularios sin guardar. Se advierte antes de cerrar/cambiar sesión
con pendientes y se espera la limpieza al revocar. La base y enlaces están activos;
el motor sigue pendiente. Conservar preferencias
y evitar contar dos veces descargas de Resource Timing y de un adaptador de sync.
El contador guarda solo mes/bytes y es parcial; no incluye envíos ni tráfico oculto.
Fotos/archivos de T4/T6 deben consultar permiteDescargaAutomatica: con ahorro espera
si la conexión no es Wi-Fi/cable o no se puede detectar. No bloquear auth/sync por ello.

JWT solo en memoria, cookie web y almacén seguro en nativo. Web Locks y
BroadcastChannel coordinan sesiones. SessionService.restaurar se espera al arrancar;
no renovar auth público ni repetir escrituras bajo otra cuenta/empresa. El API valida
las respuestas y los derechos vienen de /me y suscripción. CLS/RLS siguen obligatorios.
Los enlaces de acceso usan fragmento, se retira al abrir y se consume al confirmar.
Los documentos de Ajustes se leen del API, como texto y borradores; T8.4 conserva el
bloqueo jurídico de producción y completará correo real. Android/HTTPS nativo: T8.3.

Persistencia: 35 tablas y diez migraciones; las nueve anteriores intactas. Angular 21/TS 5.9
en app; API/shared TS 6.0.3; Node 22.20; Capacitor 8.5.3 y almacén seguro 8.0.1.
Conservar las vistas de desarrollo fuera del build de producción y las guardias de
sesión/permisos. .env y tmp siguen ignorados; no imprimir secretos ni borrar fuera
del repositorio. No hay push, remotos nuevos ni despliegue.

Archivos sin commit: ninguno tras el commit con [T3.3d2]. Sin bloqueos externos.
Mantener main y el orden de tareas. Las decisiones de aplicación del push están
registradas en docs/DECISIONES.md; no alterar sus garantías al agregar manejadores.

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
| T3.3     | Motor de sincronización                     | EN CURSO  |           | Dividida antes de implementar: descargas (a), confirmación de cola (b), motor/sesión (c), bandeja/E2E (d).                        |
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
| T3.3d    | Bandeja y E2E real de sincronización        | EN CURSO  |           | Dividida antes de implementar: estado (d1), bandeja (d2) y E2E real de captura/reconexión (d3).                                   |
| T3.3d1   | Estado visible y sincronización manual      | HECHA     | 153aa11   | Contadores/franja/pantalla, doce pruebas nuevas, 918 generales y seis capturas revisadas.                                         |
| T3.3d2   | Pendientes por revisar                      | HECHA     | cierre    | Bandeja, reintento transitorio seguro, nueve pruebas nuevas, 927 generales y seis capturas revisadas.                             |
| T3.3d3   | Captura y reconexión con API real           | PENDIENTE |           | Cliente sin conexión, reconexión sin duplicados y pestañas reales.                                                                |
| T3.4     | Pruebas de caos de sincronización           | PENDIENTE |           |                                                                                                                                   |
| T4.1     | API de catálogo e inventario base           | PENDIENTE |           |                                                                                                                                   |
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
