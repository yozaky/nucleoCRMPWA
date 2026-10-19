# Datos locales y repositorios

T4.2d4b2 añade RepositorioEtiquetas y RepositorioClienteEtiquetas. Las asignaciones
del mismo par comparten identidad local y esperan la confirmación de cliente y
etiqueta. Al recibir el UUID oficial se adoptan registro, remotos y dependientes
nunca enviados en una transacción, preservando op_id. Una propuesta enviada en
conflicto conserva su entidad_id original y usa registro_id solo como enlace local.
La copia de una asociación puede conservar asociacion (IDs y metadatos comunes)
para su reactivación explícita; nunca conserva contenido eliminado de contactos
o direcciones. Reactivar recibe ID/versión oficial y revisión local (null cuando
la fila ya salió de lectura). La autoridad de permisos/plan continúa en el API.
La bandeja reintenta fallos transitorios de las cinco entidades con su misma op_id.

T4.2d4b1 incorpora RepositorioContactos y RepositorioDirecciones, con crear,
editar y borrar locales. Crear recibe cliente_id por separado; editar exige
version del dato y revisión local conocida. Los comandos validan la sesión
guardada, permisos, crm, modo escritura y padre vigente con su alcance. Todo se
guarda con outbox en una transacción. No sustituye las comprobaciones del API.
Las referencias de padres se guardan como metadatos locales y bloquean el envío
de hijos mientras exista trabajo del padre; nunca viajan en HTTP ni prestan su
versión al hijo. La confirmación conserva marcas de visibilidad anteriores y
deja que pull confirme la restauración de una baja heredada. Los errores
transitorios de contactos/direcciones se pueden reintentar en la bandeja con la
misma op_id. Etiquetas y asociaciones siguen en T4.2d4b2.

T4.2d4a permite descargar contactos, direcciones, etiquetas y asociaciones con
sus esquemas públicos. La copia oficial conserva la marca de visibilidad que
envía el servidor en UTC con seis microsegundos. A igualdad de versión se ignoran
marcas anteriores y una restauración tras delete requiere una marca posterior;
en empate sigue ganando delete. Sin marcas se conserva la regla anterior.
Una versión de fila inferior no reemplaza una superior. Así un bloqueo o baja
del padre retira sus relaciones y restablecerlo permite recuperar hijos intactos,
sin revivir datos con páginas antiguas. No cambia el esquema Dexie v2.
Los comandos locales de estas relaciones y la conciliación de UUID canónicos
de asignaciones permanecen pendientes en T4.2d4b.

T3.1 preparó la capa local y T3.2 implementó el API. T3.3a añade la aplicación de
descargas y T3.3b confirma la cola; faltan motor e integración con sesión. Las
pantallas actuales todavía no crean datos de negocio. T3.3c1 prepara el motor y
su transporte HTTP; aún no se registran disparadores ni se activa el arranque.

## Esquema y contexto

`BaseLocal` usa Dexie 4.4.6 sobre IndexedDB (`nu-datos`). La primera versión contiene
las 25 entidades de `ENTIDADES_SYNC`, `outbox` y `meta`. La versión 2 agrega
`remotos`, la última copia oficial de cada registro. No almacena credenciales,
tokens de sesión, invitaciones, MFA ni la bitácora. Los datos de catálogos globales se
guardan dentro del ámbito de la empresa que los descargó, conservando su contrato
original dentro de `datos`.

Las entidades usan `[empresa_id+id]`. El sobre contiene la versión del servidor,
la revisión local y el estado pendiente, separados del objeto del dominio.
La cola tiene un orden autoincremental independiente del reloj, `op_id` UUID v7
único y un vínculo `depende_de` para escrituras sucesivas sobre el mismo registro.

`iniciar` recibe identidad ya validada por el servidor. Una marca en `meta` vincula
la base con usuario, empresa y membresía; otra identidad se rechaza sin borrar
datos. Cada contexto lleva una época aleatoria que cambia tras la limpieza.
El repositorio comprobará esta marca dentro de la transacción que lee o escribe.
La limpieza incluye todas las tablas en una sola transacción; una referencia de
la sesión anterior queda inválida aunque se vuelva a abrir la misma cuenta.
IndexedDB no sustituye la autorización del API ni las políticas RLS.

## Migraciones

La migración inicial es de base vacía a versión 1. `ESQUEMA_LOCAL_V1` conserva una
lista explícita de entidades: no debe cambiar por ampliar `ENTIDADES_SYNC`.
Una versión posterior añade `version(3).stores(...).upgrade(...)`, conservando la
declaración anterior y transformando datos dentro de la transacción de Dexie.
Nunca borrar/recrear la base para migrar: podría perder operaciones pendientes.
La versión 2 añade únicamente el almacén `remotos`, con llave
`[empresa_id+entidad+id]`; no transforma ni elimina las filas de v1. Las pruebas
con fake-indexeddb 6.2.6 verifican apertura, reapertura, aislamiento, limpieza y
una migración real v1 a v2 que conserva registro, outbox, contexto y secuencia.
Otra prueba comprueba la posibilidad de evolucionar posteriormente a v3.

## Lecturas y escrituras

`RepositorioLocal(base, contexto, entidad)` lee cualquiera de las entidades del
contrato. `listar({ limite, despues_de })` devuelve hasta 50 registros por UUID,
excluyendo borrados; el último `id` sirve como cursor de la página siguiente.
`obtener(id)` devuelve el sobre y sus datos del dominio, o `undefined`.
Cada consulta comprueba identidad y lee dentro de la misma transacción.
En clientes, `RegistroLectura` admite también `ClienteConsulta`: id, nombre,
telefono y saldo_cache, la proyección reducida de caja. No se rellenan los campos
ausentes. El repositorio de escritura valida siempre el contrato completo y
rechaza editar o borrar una proyección reducida. La API sigue comprobando permisos.

`observarLista` y `observar` convierten `liveQuery` en signals de `datos`, `cargando`
y `error`. Se crean en el contexto de inyección del componente o reciben su
`DestroyRef` explícitamente; después de un `await` se debe pasar el ya capturado.
No crean sondeos. Retiran la suscripción al destruir el componente y vacían los
datos si falla la consulta o se invalida el contexto. Los errores no reflejan
mensajes de IndexedDB que podrían contener información privada. Si no hay soporte
de almacenamiento, se avisa sin dejar una carga indefinida.

`RepositorioClientes` implementa el primer adaptador de escritura:

- `crear(entrada)`: esquema compartido estricto, UUID v7, valores iniciales,
  responsable de la sesión si se omite y operación `cliente.crear`.
- `editar(id, entrada, revision_local)`: exige la versión conocida en la entrada,
  comprueba la revisión local y encola únicamente campos cambiados como
  `cliente.actualizar`. No permite modificar saldos ni columnas de identidad.
- `borrar(id, revision_local)`: conserva el registro como borrado lógico y encola
  `cliente.eliminar`. Una edición posterior no lo puede reactivar.

El registro y la operación se confirman en una sola transacción de lectura y
escritura que incluye `meta`. Si falla cualquiera, ambos cambios se revierten.
Dos conexiones que intentan editar la misma revisión no se sobrescriben: una debe
volver a leer antes de guardar. La versión del servidor nunca sube localmente;
un registro nuevo tiene `version_servidor: null` y `datos.version: 1` provisional
para conservar el contrato del dominio. Los importes siguen siendo texto decimal.
Los otros módulos agregarán comandos con sus esquemas y reglas en T4/T7. El
repositorio común solo expone lectura; no ofrece un CRUD indiscriminado de catálogos,
documentos emitidos, pagos ni inventario.

## Consumo de la cola

`orden`, `empresa_id`, `revision_local`, `depende_de`, `intentos` y `estado` son
metadatos locales; no forman parte de `operacionPushSchema`. El API toma la empresa
de la sesión. Conservar el `op_id` y los datos al reintentar una operación enviada.
El motor de T3.3 debe esperar al resultado de la predecesora antes de enviar otra
operación de la misma entidad/id; al resolverla ajustará la `base_version` de las
dependientes a la versión oficial. Nunca enviar juntas operaciones dependientes
con una versión inicial ya superada ni eliminar una predecesora rechazada.
La confirmación también será atómica y no debe sobrescribir una revisión local
más reciente. Bootstrap/pull deben validar sus entidades y aplicar el contexto
antes de escribir en estas tablas.

## Aplicación de descargas (T3.3a)

`DescargasLocales(base, contexto)` no hace peticiones HTTP. `iniciar('bootstrap')`
devuelve un comprobante de descarga con id, tipo y cursor de entrada. Tras un
bootstrap completo, `iniciar('pull')` parte del checkpoint confirmado. Si hay una
descarga interrumpida del mismo tipo, devuelve su continuación persistida. No
permite iniciar un bootstrap sobre lecturas anteriores sin retirarlas primero.

`aplicar(comprobante, respuesta)` valida el sobre compartido y todos los datos por
entidad, ids, versión y empresa; acepta únicamente impuestos del sistema con
empresa nula y catálogos globales sin empresa. Rechaza filas duplicadas en una
página y upserts de registros bloqueados, anonimizados o eliminados. Cada página
se aplica en una transacción IndexedDB con comprobación de contexto; el cursor de
continuación avanza junto con sus registros y el checkpoint solo se guarda con
la página final. Una falla de almacenamiento revierte también las copias oficiales
y deja el comprobante anterior disponible. Aplicar un comprobante ya consumido
se rechaza; dos conexiones no pueden avanzar la misma página dos veces.

`remotos` conserva solo la última copia oficial, nunca un historial. Si hay una
operación local pendiente sobre una fila, un upsert actualiza esa copia oficial y
conserva la revisión optimista visible y la outbox. Las versiones atrasadas se
omiten y los traslapes repetidos no incrementan la revisión local. Los catálogos
de versión 1 pueden actualizar su contenido al repetirse según T3.2d.

Un delete retira la fila visible y conserva en `remotos` únicamente id, versión,
entidad y datos nulos, incluso si el servidor adjuntó datos al borrado. La outbox
se conserva para revisión; un upsert de versión igual o menor no lo resucita.
Un desbloqueo que el servidor autorice con una versión superior puede recuperar
la fila. La aplicación no debe inventar esa versión. El repositorio de escritura
consulta también la marca de borrado para impedir recrear localmente el mismo id.

`retirarLecturas()` se reserva para cambios de derechos o alcance: elimina entidades,
copias oficiales, cursores y derechos descargados en una transacción, conservando
contexto y outbox. Un bootstrap nuevo vuelve a cargar solo lo autorizado. Los datos
anteriores que permanecen en operaciones pendientes solo sirven para revisión;
no se reconstruyen como clientes visibles sin autorización. Si vuelve una fila
que tiene pendientes, su revisión queda por encima de las revisiones de la cola,
para que una confirmación antigua no sobrescriba una edición posterior.
Al revocar o cerrar sesión se usa la limpieza completa de BaseLocal, que también
borra `remotos` y la outbox e invalida los comprobantes de la época anterior.

T3.3b confirma respuestas de push y reconcilia dependencias con la última copia
oficial. T3.3c conecta transporte HTTP, disparadores, coordinación, sesión,
reintentos, persistencia y contador. T3.3d ya incorpora estado, bandeja y E2E real.
El arranque está activo; las capturas del producto se agregan en T4.

## Confirmación de envíos (T3.3b)

`ColaSync.preparar()` selecciona hasta 50 registros independientes en orden de
captura, uno por entidad/id. Una operación dependiente o una predecesora con error
no se adelanta. El comprobante de envío persiste únicamente id y op_id; el cuerpo
sale de las operaciones originales, sin metadatos locales. Reabrir durante un
envío conserva el comprobante y el cuerpo. Cada intento marca sincronizando e
incrementa intentos; el transporte siempre ocurre fuera de la transacción.

`confirmar(envio, respuesta)` comprueba el lote completo: cantidad, orden, op_id,
entidad/id y datos de dominio con empresa y versión oficiales. Un fallo revierte
todo. ok y duplicada retiran la operación y liberan solo su hija inmediata con
la versión confirmada; nunca cambian datos u op_id. Una hija que ya se envió no
puede ser rebajada ni modificada. conflicto/rechazada conservan la operación con
una incidencia y mantienen bloqueadas sus dependencias para revisión.

`AdaptadoresCola` registra validación y reconciliación por dominio. Cliente es el
primer adaptador. Recompone la última copia oficial con los cambios posteriores
que aún están pendientes, conservando campos editados y actualizando versión y
saldos del servidor. Omite la operación rechazada o en conflicto y sus dependientes:
el valor del servidor queda visible y la propuesta local se conserva en la cola.
No reemplaza una copia oficial más nueva con una respuesta vieja ni resucita una
marca de borrado. Cada fase añadirá su adaptador con las reglas de su dominio.

`interrumpir` distingue fallas transitorias de sesión, versión y límite HTTP.
Las transitorias conservan el cuerpo y pasan a revisión tras cuatro intentos;
sesión/426/429 devuelven a pendiente sin agotar intentos ni guardar rechazo
definitivo. El motor de T3.3c decidirá cuándo reintentar y cuánto esperar. Un 500 o
respuesta inválida tampoco se confirma como rechazo del dominio.

Un comprobante ya consumido o cancelado no vuelve a aplicar respuestas.
`retirarLecturas` cancela también el envío en curso y devuelve sus operaciones a
pendiente, conservando sus datos. Así una respuesta tardía no puede restablecer
lecturas retiradas por permisos. Revocar sesión elimina toda la base y cambia la
época. Las pruebas usan dos conexiones, rollback de almacenamiento, datos inválidos,
reapertura, centavos, ediciones durante red, borrados y cadenas causales reales.

Verificación: `pnpm --filter app test --include='src/app/data/*.spec.ts'` cubre
crear/editar/borrar, cola causal, rollback de creación/edición, dos conexiones,
reloj que retrocede, cursor, centavos, persistencia y migración con pendientes,
aislamiento y ciclo de vida de signals. Las pruebas configuran las dependencias
globales de Dexie además de la fábrica por base: `liveQuery` las consulta antes
de ejecutar. No se sustituye la consulta reactiva por un mock.

## Integración pendiente

T3.3c3a añade ProgramadorSync y el adaptador de Web Locks, todavía sin activar en
main. El servicio de Angular de c3b deberá entregar disponibilidad y un ejecutor
que reutilice MotorSync, así como su control de vigencia. `solicitar` recibe
apertura, primer plano, conexión, cambio o manual; los cambios se agrupan durante
dos segundos desde el último, y los demás son inmediatos salvo una espera vigente.
No existe sondeo: solo programa solicitudes, continuaciones o reintentos del motor.
Una petición manual tampoco evita una espera de 429 o de falla transitoria.
Las esperas usan performance.now, independiente de ajustes al reloj del equipo.

`pausar` cancela timer/bloqueo pendiente e invalida la red en vuelo, sin esperarla;
`reanudar` permite volver a solicitar tras comprobar contexto, conservando la
espera mínima. El resultado de un ciclo anterior no publica estado ni programa
trabajo. Sesión/versión/permisos/almacén/sin red/cancelación detienen los reintentos
automáticos. `destruir` impide reactivar. El adaptador de navegador mantiene
`nucleo-sync-v1` exclusivo durante toda la red y exige Web Locks. No guarda ids
ni datos personales en el nombre del bloqueo ni en errores de coordinación.

El enlace de c3b debe pausar al ocultar, perder conexión o cambiar de ámbito;
comprobar disponibilidad otra vez al adquirir el turno; observar nuevas
operaciones sin generar un bucle por actualizar su estado de envío; conservar la
instancia de MotorSync para mantener su secuencia de esperas; y medir los envíos
sin sumar de nuevo las descargas que ya registra Resource Timing. Las pruebas de
ProgramadorSync usan relojes controlados; la concurrencia entre pestañas reales
y la captura contra el API se verifican en el E2E real de T3.3d3.

`DatosSesion` (T3.3c2a) serializa apertura y limpieza, y publica un ámbito local
solo después de confirmar IndexedDB. Un perfil/suscripción validados determinan
la identidad; no se adopta otra cuenta sobre una base existente. La huella
`sync:acceso` contiene únicamente ids, rol, permisos/alcance, capacidades, modo y
máximos; no guarda perfil, nombres, correo, JWT ni refresh. Cambiar solo el consumo
no invalida el ámbito. Cambiar derechos retira lecturas, preserva la cola e
invalida el ámbito anterior antes de publicar uno nuevo.

La limpieza invalida primero el ámbito en memoria y después espera al borrado
atómico de todas las tablas. `BaseLocal.cerrarSesion()` sirve exclusivamente para
cierre/revocación y puede retirar un contexto corrupto sin adoptar otra identidad.
Los repositorios conservan su limpieza con comprobación de contexto. La apertura
que queda detrás de una revocación no puede volver a publicar un ámbito viejo.
`contarPendientes()` cuenta también errores/envíos guardados, aunque todavía no
haya token en memoria, para advertir antes de cambiar de sesión.

SessionService espera `PREPARAR_DATOS_SESION` antes de publicar token y acceso;
un fallo local entrega un error seguro y no abre la sesión. El login consulta
`PERMITIR_CIERRE_SESION` incluso sin JWT en memoria. T3.3c2b2 registra los proveedores
reales en main. DatosDispositivoService comparte una instancia diferida sin
depender de sesión ni de HTTP. La apertura puede reintentarse si falla la carga.

T3.3c2b1 añade `sesion:lectura`: copia mínima de ids, membresía, permisos,
capacidades, modo y fecha de verificación, sin datos de contacto ni credenciales.
Se guarda junto con contexto/derechos en la misma transacción. `restaurarLectura`
valida su esquema estricto, época, identidad, huella y antigüedad menor de 30 días.
Un reloj anterior a la última comprobación tampoco permite abrirla. No crea
contextos ni borra pendientes al rechazar una copia; cerrar/revocar sí la elimina.
La lectura no extiende su vigencia.

El enlace `RESTAURAR_DATOS_SESION` se consulta únicamente tras SIN_CONEXION al
renovar. Un 504 del worker/proxy se clasifica como SIN_CONEXION, conservando el
status: navigator.onLine puede seguir en true aunque no se alcance el servidor.
Otros errores, incluidos 401/403/426/429 y coordinación, no restauran
acceso local. AccesoService mantiene esa lectura separada del perfil autenticado;
SessionService queda en estado local, sin token, y una petición privada sigue
necesitando renovación. Un cierre/revocación concurrente impide publicar una
lectura tardía. La interfaz avisa que es consulta local y Ajustes no inventa perfil.

PendientesService consulta la cola antes de cerrar/cambiar sesión y de recargar
por actualización. Cerrar confirma que se descartarán; recargar conserva todo y
lo explica. Cancelar conserva datos y pantalla, incluso sin JWT. Un aumento de
pendientes mientras se confirma exige volver a revisarlos. Las solicitudes de
aviso se agrupan/serializan y una falla de almacenamiento impide salir. T4 deberá
añadir la revisión de formularios todavía sin guardar.

La PWA precarga el código de datos y del aviso, además de la estructura de acceso;
el modal continúa diferido del JavaScript inicial. Las rutas de negocio mantienen
su caché diferida y deben visitarse con el worker activo para abrirlas sin red.
Verificación: node scripts/verificar-sesion-local.mjs --capturas. Usa build con CSP,
service worker real, API HTTP sintético, IndexedDB real, red cortada y caché HTTP
desactivada. Comprueba actualización A/B, conservación de la cola y borrado al
cerrar en seis vistas. No sustituye el E2E de captura/sync contra el API de T3.3d.

`MotorSync` ejecuta un ciclo finito: bootstrap inicial o su continuación, push
causal y pull hasta completar su intervalo. Agrupa llamadas concurrentes de la
misma instancia. Después de 20 lotes cede al pull y señala que puede continuar;
esto evita posponer descargas indefinidamente mientras se sigue capturando.
Los conflictos/rechazos de una operación quedan en la cola para revisión y no
impiden descargar cambios. Un ciclo completo no significa que todos los pendientes
hayan sido aceptados; la bandeja de T3.3d debe mostrar los errores conservados.

El control del motor comprueba época y vigencia antes y después de esperar red;
una respuesta tardía de otra sesión no se aplica. Sin conexión del dispositivo no
envía peticiones. En lectura omite push, conservando la cola. 401, 426 y 403 detienen
el ciclo para recuperar sesión, actualizar o revisar acceso; 429 indica esperar
60 segundos. Las fallas transitorias calculan 2, 5, 15 y 60 segundos, reiniciando
la secuencia después de completar un ciclo. ProgramadorSync agenda esas esperas; este
núcleo no usa timers ni sondeos. Las operaciones agotadas siguen en revisión.

Un 409 ESTADO_INVALIDO de una descarga con cursor permite retirar lecturas y
rehacer bootstrap una sola vez por descarga. Se conserva la outbox y se invalida
cualquier envío anterior. Ese tratamiento no se aplica indiscriminadamente a
errores de push. Una continuación que repite el cursor de entrada se rechaza
sin avanzar el checkpoint. Los errores de almacenamiento detienen el ciclo.

`TransporteHttpSync` reutiliza ApiClient: mismo origen, sesión e interceptores de
versión/error existentes, validadores compartidos diferidos y peticiones privadas
silenciosas para evitar avisos repetidos. No guarda tokens ni vuelve a implementar
auth. Las pruebas de transporte usan el backend HTTP de Angular y las de motor
usan IndexedDB real con una frontera de red simulada, incluido un corte posterior
a aplicar push. T3.3d3 añade la prueba del flujo sin conexión contra el API real.

SyncService está activo en main después de restaurar sesión. Enlaza apertura,
regreso al primer plano, conexión y nuevas claves de outbox; agrupa cambios durante
dos segundos. La primera lectura de cola precede al primer ciclo y los cambios de
estado/acuses solo actualizan contadores. Pausa al ocultar, perder red o retirar
el ámbito. Reutiliza el motor del mismo ámbito para conservar sus esperas.

En lectura local sin JWT, solo un evento explícito de conexión, primer plano o
acción manual intenta recuperar auth. Un fallo no provoca un bucle al cambiar
signals: onLine puede permanecer verdadero sin servidor. La solicitud de
`navigator.storage.persist()` se hace una vez y no retrasa la primera descarga;
si falla o se niega, la app sigue funcionando. Preferencias y contador se conservan.

La web exige Web Locks durante todo el ciclo. En nativo, si no existe esa API,
una cola en memoria coordina instancias de la misma WebView; la verificación en
dispositivo sigue en T8.3. El runtime del motor y el observador se cargan diferidos
del inicial y se precargan por el service worker. El E2E de acceso comprueba
bootstrap y catálogos en IndexedDB con API/PostgreSQL reales. T3.3d añade estado,
bandeja y captura/reconexión real, descritos a continuación.

T3.3d1 incorpora /sincronizacion desde Más y el menú lateral, con conteos reales,
estado anunciado por aria-live y «Sincronizar ahora». Deriva la presentación de
las señales del motor: completar un ciclo con errores/pendientes no significa
estar al día. Durante red o espera de otra pestaña el botón se deshabilita; en
esperas de reintento sigue usando el mínimo del programador. Sin red no promete
iniciar un envío. El contador de la franja incluye pendientes, envíos y errores.
Los problemas con red tienen un enlace a la pantalla. T3.3d2 incorpora la bandeja.

T3.3d2 añade «Pendientes por revisar» en esa pantalla. RevisionPendientes consulta
solo errores de la empresa/época vigente, en páginas de hasta 50 por clave de orden.
Entrega título de operación, fecha y motivo fijo, sin propuesta, identidad ni
detalle arbitrario del servidor. Móvil usa lista Ionic; escritorio, tabla semántica.
Se conservan todas las propuestas y dependencias en outbox, también ante error de lectura.

Solo una falla transitoria de cliente ofrece reintento, con permiso clientes.editar,
capacidad crm y acceso autenticado de escritura. La transacción comprueba contexto,
vigencia, orden/op_id, estado e inexistencia de un comprobante activo; únicamente
reinicia intentos/estado y retira la incidencia. No modifica ids, contenido,
versiones ni dependencias. Dos solicitudes simultáneas solo preparan un reintento.
Luego se solicita el ciclo manual existente, conservando sus esperas. Conflictos y
rechazos no se vuelven a enviar desde esta acción. La edición de propuestas se
integrará con los formularios de T4.4, sin reutilizar op_id con contenido distinto.

T3.3d3 verifica captura y reconexión con API/PostgreSQL reales. /dev/sync es un
arnés de desarrollo que requiere acceso real de escritura y usa los repositorios,
datos y motor de la app. Se excluye de producción; el E2E compila un build temporal.
En seis vistas, dos pestañas observan el cliente capturado sin red. Se comprueba
ausencia previa en servidor y, después de conectar, una sola fila/comprobante,
copias locales sincronizadas y un máximo de un push simultáneo. T3.4 agrega caos;
T4.4 conserva la UI completa de clientes y las correcciones de propuestas.
Ejecuta `node --test --test-concurrency=1 scripts/sync.e2e.mjs` después del build.
`node scripts/sync.e2e.mjs --capturas` regenera las seis capturas de T3.3d3.

T3.4 agrega `node scripts/sync.e2e.mjs --caos`: pierde la respuesta después de que
el API confirma push y comprueba que el motor repite exactamente el mismo sobre,
sin duplicar cliente ni comprobante. La suite `scripts/sync-push.integration.mjs`
comprueba doble envío concurrente y dos sesiones con relojes de 2000/2099 sobre la
misma versión: conserva el valor del servidor en el conflicto, combina el campo
independiente y conserva resultados/conteos al repetir. Estos casos usan API y
PostgreSQL reales; no reemplazan las pruebas de interacción de cada módulo de T4-T9.

El contador de Ajustes suma descargas observables y cuerpos de push enviados.
Resource Timing sigue siendo la única fuente de descargas: no se vuelve a medir
la respuesta desde HTTP. El interceptor de uso queda después de auth y cuenta el
JSON serializado en UTF-8 una vez por evento Sent de cada intento, incluida la
repetición tras renovar. No guarda cuerpo, cabeceras, rutas ni identidad: solo
mes y bytes, con el formato anterior y la misma cola/Web Lock del contador.

Es una estimación: no mide cabeceras de envío, TLS, otros envíos ni tráfico oculto
por el navegador/worker. Un envío interrumpido puede contar el cuerpo completo,
aunque no haya llegado completo al servidor. Una falla de medición no cambia el
resultado HTTP. Los datos del contador se conservan al cerrar sesión, como las
preferencias del dispositivo; se reinician por mes o al borrar datos del navegador.
Pruebas: uso-sync.interceptor.spec.ts y uso-datos.service.spec.ts; la regresión
de Ajustes genera las seis capturas con `node scripts/verificar-ajustes.mjs --capturas-sync`.

Referencias de medición: [Sent de Angular](https://angular.dev/api/common/http/HttpEventType),
[serialización HTTP](https://angular.dev/api/common/http/HttpRequest) y
[Resource Timing](https://www.w3.org/TR/resource-timing/#dom-performanceresourcetiming-transfersize).

Referencias: [TypeScript en Dexie](https://dexie.org/docs/Typescript),
[transacciones](<https://dexie.org/docs/Dexie/Dexie.transaction()>),
[liveQuery](<https://dexie.org/docs/liveQuery()>) y
[migraciones](<https://dexie.org/docs/Version/Version.upgrade()>).
La versión 2 usa la [ampliación de almacenes](<https://dexie.org/docs/Version/Version.stores()>)
sin trabajo asíncrono externo dentro de las transacciones.
