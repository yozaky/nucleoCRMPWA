# Contrato de sincronización

T4.2 completa clientes, contactos, direcciones, catálogo de etiquetas y sus
asociaciones. La app descarga estas entidades y dispone de repositorios locales
para crear/editar/retirar según las operaciones admitidas; asignar y reactivar un
vínculo son acciones distintas. Las referencias de padres y registro_id son
metadatos locales y nunca salen en HTTP. El motor espera las operaciones de los
padres y conserva propuestas y dependientes cuando hay rechazo o conflicto.

El UUID canónico de una asociación se adopta atómicamente sin cambiar sobres ya
enviados ni op_id. RemotoLocal puede conservar la última referencia de asociación
para una reactivación explícita; esto no conserva contenido personal eliminado de
contactos/direcciones ni modifica delete/datos nulos del protocolo. Una respuesta
push sin marca no revive una baja heredada marcada: pull confirma su visibilidad.
La prueba scripts/cliente-relaciones.e2e.mjs cubre el flujo real sin red, la
convergencia contra REST, una respuesta perdida y la baja/reactivación. Su arnés
/dev/relaciones solo está disponible en desarrollo; la interfaz comercial sigue
en T4.4. Las decisiones y resultados de cierre se registran en PROGRESO.md.

T3.2 se entrega en cuatro partes: contratos/versión, persistencia, push/manejadores
y bootstrap/pull con integración. Los tres endpoints están disponibles: push desde
T3.2c2 y bootstrap/pull desde T3.2d. El motor de la app pertenece a T3.3.

## Versión de aplicación

La app ya envía `X-App-Version`. El API compara componentes enteros
`mayor.menor.parche` contra `MIN_APP_VERSION` (por omisión `0.0.0`). Solo se admiten
versiones estables, sin prefijo, prerelease, metadatos ni ceros iniciales, con hasta
seis cifras por componente. Así `1.10.0` es posterior a `1.9.99`.

El valor enviado sale de la versión de `apps/app/package.json`
(`api-context.ts` la importa; hoy `1.0.0`). Cada despliegue con cambios de
contrato debe subir esa versión; dejarla en `0.0.0` haría que una subida de
`MIN_APP_VERSION` retire el acceso de todos los clientes con 426. La prueba
`apps/app/src/app/core/version-app.spec.ts` evita regresar a `0.0.0`.

La guardia se ejecuta en rutas privadas después de verificar la firma JWT y antes
de abrir la transacción. Una versión anterior o una cabecera inválida produce
426 `ACTUALIZAR_APP`, con Problem Details y texto fijo. La ausencia se interpreta
como `0.0.0`: subir el mínimo retira también clientes antiguos sin cabecera.
Salud y los flujos públicos de acceso/documentos permanecen disponibles.
No se refleja ni registra el valor recibido. Cambiar el mínimo es una operación
de configuración del servidor, no un derecho del plan ni una decisión del cliente.

## Push

Se conserva `syncPushEntradaSchema`: hasta 50 operaciones distintas, en orden,
sin empresa/usuario en el sobre. El manejador valida `datos` con su esquema del
dominio; un JSON válido por sí solo no autoriza una escritura.

`syncPushRespuestaSchema` contiene `resultados` en el mismo orden, sin op_id
repetidos. Cada resultado identifica `op_id`, `entidad` y `entidad_id`:

- `ok` o `duplicada`: `version` oficial y `datos` finales del registro.
- `conflicto`: `code: VERSION_CONFLICT`, versión y copia actual del servidor.
- `rechazada`: `code` y `detail`; admite validación, permiso, registro inexistente,
  capacidad, límite o estado. `LIMITE_DEL_PLAN` exige `limite`, `usado` y `maximo`.
  Un máximo ilimitado no puede producir ese rechazo.

401, 426, 429 y errores internos no son rechazos definitivos por operación.
Interrumpen la petición para conservar los pendientes y permitir recuperar sesión,
actualizar o reintentar. Una respuesta persistida por `(empresa_id, op_id)` se debe
devolver igual al repetir el envío; no cambiar un `ok` ya guardado a `duplicada`.
El estado `duplicada` queda admitido para una resolución explícita del manejador,
sin relajar la exigencia de respuesta idéntica para el mismo op_id.

## Bootstrap y pull

`syncConsultaSchema` acepta únicamente `limit` (texto de 1 a 50; por omisión 50)
y `cursor` opaco de hasta 2048 caracteres. El servidor obtiene la empresa de la
sesión. No acepta un filtro de empresa ni búsqueda libre en este protocolo.

`syncPullRespuestaSchema` conserva `cambios` con `entidad`, `accion`, `id`,
`version` y `datos`. Una página tiene exactamente una de estas salidas:

- Continuación: `siguiente_cursor` no nulo y `cursor: null`.
- Intervalo completo: `siguiente_cursor: null` y `cursor` con el checkpoint final.

Esto permite guardar el checkpoint incluso cuando no hubo cambios y evita
avanzarlo antes de aplicar todas las páginas. La implementación firma y vincula
cursores al contexto comprobado, ordena desde el servidor y mantiene la ventana
de traslape de dos minutos. El reloj del dispositivo no
determina el intervalo ni resuelve conflictos.

Bootstrap extiende la misma página con `suscripcion` validada por el contrato de
derechos vigente y `entidades` descargables, sin duplicados. Cada cambio pertenece
a esa lista. Los manejadores limitarán el historial y descargarán solo catálogos,
clientes y documentos autorizados según la sección 11 de docs/promp.md.
La información de la suscripción no sustituye las comprobaciones del servidor
al aplicar operaciones ni los controles de sesión de docs/DATOS_LOCALES.md.

## Verificación de contratos

`pnpm test` comprueba variantes válidas/invalidas, versión numérica, rechazo HTTP
426, privacidad de errores, límites de lote, cursores y representación OpenAPI.
Las pruebas HTTP de push contra PostgreSQL están en scripts/sync-push.integration.mjs
y scripts/contactos-sync.integration.mjs, scripts/direcciones-sync.integration.mjs
y scripts/etiquetas-sync.integration.mjs.
Las pruebas HTTP de bootstrap/pull contra PostgreSQL están en
scripts/sync-lectura.integration.mjs; OpenAPI se verifica en su suite propia.

## Persistencia preparada en T3.2b

La migración nueva `202610170001_sync_persistencia` añade `cliente` y
`operacion_sync`, sin modificar las ocho anteriores. El manejador inicial necesita
almacenamiento real: se adelanta únicamente la tabla cliente de T4.2 y se conserva
pendiente su API, búsqueda, relaciones de contactos/etiquetas/direcciones y UI.
Los índices de esta parte sirven a contexto, versión y responsable; la búsqueda
por parecido pertenece a T4.2.

Cliente incluye las columnas del modelo, decimales exactos, borrado lógico y el
trigger de versión/fecha del servidor. Creador, editor y responsable usan llaves
compuestas con empresa. La tabla tiene RLS forzada y los índices empiezan por
`empresa_id`. El servidor de T3.2c seguirá validando el esquema compartido, permisos,
capacidad, cupo y alcance; las restricciones SQL no sustituyen esas comprobaciones.

`operacion_sync` usa la llave primaria `(empresa_id, op_id)` y RLS forzada.
`nucleo_app` tiene únicamente INSERT/SELECT; no UPDATE, DELETE ni TRUNCATE.
No hay trigger de versión ni borrado lógico para este libro. Los resultados y
códigos deben ser coherentes, y una copia JSON presente debe corresponder al op_id,
entidad, registro y estado. Se conserva la nulabilidad del modelo; el servicio de
T3.2c debe guardar una respuesta final validada, nunca una reserva sin resultado.
La restricción única prepara la garantía de idempotencia; las pruebas de doble
push y respuesta idéntica pertenecen a T3.2c.

Un dispositivo global solo se puede vincular si pertenece a la persona de la
membresía creadora de la misma empresa. El trigger comprueba esa relación sin
SECURITY DEFINER ni privilegios nuevos para la API. Los futuros manejadores toman
actor/dispositivo de la sesión comprobada; nunca del cuerpo de la operación.

La suite directa de PostgreSQL comprueba dos empresas, ausencia de contexto,
versión oficial, centavos, llaves compuestas, dominio, unicidad, privilegios y
coherencia de resultados. La integración de Prisma también escribe/consulta las
dos tablas y prueba rollback. Todos esos datos son sintéticos y se revierten.
La limpieza de fixtures elimina únicamente las altas de su ejecución; usa migrator
para libros inmutables y nunca otorga DELETE a la API para facilitar las pruebas.

## Marcas por campo y conteo real

La migración `202610170002_cliente_versiones_campos` añade únicamente el metadato
interno `cliente.versiones_campos`, sin cambiar el contrato público. Guarda la
última versión oficial de cada campo editable. El trigger ignora marcas recibidas,
conserva las de campos sin cambio y actualiza las modificadas con la versión del
servidor. Funciona también para escrituras REST futuras, sin conservar otras
copias históricas de información personal. Los registros previos sin marcas se
tratan de forma conservadora a partir de su versión conocida.

Esta información permite comparar cada campo con base_version: aplicar cambios
independientes y conservar el valor del servidor en los que entran en conflicto.
El manejador de c2 omite esas marcas de sus respuestas, respeta el borrado
y avisa cuando no puede aplicar todo. El orden de triggers está basado en la
[documentación de PostgreSQL 18](https://www.postgresql.org/docs/18/trigger-definition.html).

Límites y consulta de suscripción cuentan los clientes activos reales; no confían
en uso_empresa ni en cantidades del dispositivo. Productos conserva su proyección
hasta activar T4.1. Las pruebas de cupo ahora crean clientes sintéticos en su tabla,
incluidas concurrencia por el último lugar, borrado y reversión de escrituras.

## Aplicación del push en T3.2c2

POST /api/v1/sync/push requiere JWT; la app envía X-App-Version. Devuelve HTTP 200 y
Cache-Control: no-store con un resultado por operación. El lote admite de 1 a 50
operaciones distintas; datos del dominio inválidos generan un rechazo por
operación, mientras que un sobre inválido produce HTTP 400 sin aplicar nada.

ManejadoresSync registra cada entidad una sola vez. ClienteSyncService admite
cliente.crear (base_version nula), cliente.actualizar (campos parciales sin version)
y cliente.eliminar (datos vacíos). Actualizar/eliminar requieren una versión
positiva. Son las mismas acciones de la outbox de T3.1. T4.2d1 registra también
contactos, T4.2d2 direcciones y T4.2d3a el catálogo de etiquetas, según los contratos
siguientes. Los demás dominios y
acciones producen ESTADO_INVALIDO hasta incorporar su manejador en la fase
correspondiente; no se simulan documentos, folios ni movimientos de dinero.

Cada operación de clientes exige clientes.editar, clientes.ver, capacidad crm y
suscripción con escritura. Consulta el alcance vigente de la membresía; vendedores
con propios solo pueden ver/escribir sus clientes y no pueden reasignarlos a otra
persona. El responsable debe ser una membresía activa de la misma empresa.
Empresa, actor y dispositivo salen de la sesión comprobada. Los campos internos,
saldo, autoría y datos de identidad no se aceptan dentro de datos.

El servidor adquiere primero un bloqueo compartido del usuario y luego el bloqueo
transaccional de empresa/cupos. Revalida sesión y membresía después de esperar;
procesa el lote en orden dentro de la transacción CLS/RLS original. Cada resultado
final validado se inserta junto con el cambio y su auditoría. No hay reservas
incompletas. Una falla interna o de sesión revierte también las operaciones
anteriores del lote. Cada manejador debe validar rechazos definitivos antes de
escribir. Los reintentos no consumen cupo ni agregan auditorías.

Si op_id ya existe con la misma acción, entidad y registro, se devuelve la copia
guardada incluso si se reenvían otros datos o base_version. Cambiar cualquiera de
esas tres referencias con el mismo op_id genera 409 ESTADO_INVALIDO y revierte
el lote. Una clave se puede usar independientemente en otra empresa. Un rechazo
de cupo continúa rechazado aunque se amplíe el plan: se revisa el pendiente y se
crea una nueva operación para volver a intentar el cambio.

Antes de repetir un resultado con datos se comprueban permisos, suscripción,
alcance y estado actual del cliente. Perder acceso o bloquear/anonimizar el registro
impide entregar su copia histórica; se responde 403 global sin alterar el libro.
Los rechazos guardados no contienen datos del cliente. La política de conservación
y eliminación de estos libros durante ARCO se completa en T8.4.

Las ediciones se comparan campo por campo con las marcas internas del servidor.
Un campo con marca posterior a base_version conserva el valor del servidor; los
otros cambios se aplican. Si hay mezcla, el resultado es conflicto con la versión
y copia finales, incluidos los campos que sí se guardaron. Valores equivalentes,
incluidos importes decimales, no generan una versión ni auditoría adicional. Una
versión futura devuelve conflicto sin escribir. El borrado lógico gana sobre una
edición atrasada, se puede repetir sin otra escritura y nunca resucita el cliente.
La app deberá aplicar resultados y luego descargar cambios cuando T3.3 esté listo.

Verificación focalizada, después de pnpm build:
node --test --test-concurrency=1 scripts/sync-push.integration.mjs scripts/openapi.integration.mjs.
La suite usa HTTP y PostgreSQL reales con datos sintéticos: doble envío concurrente,
último lugar del plan, conflictos parciales, borrado, permisos, aislamiento,
dispositivo, revocación durante espera, errores transitorios y lotes de 50.

## Push de contactos en T4.2d1

El registro admite estas operaciones, con identidad del contacto en entidad_id:

- contacto.crear: base_version nula y datos con cliente_id, nombre, es_principal
  y opcionalmente puesto, correo, telefono y whatsapp.
- contacto.actualizar: base_version positiva y al menos un campo de contenido;
  no acepta cliente_id ni version dentro de datos.
- contacto.eliminar: base_version positiva y datos vacíos.

Los esquemas compartidos contactoSyncCrearSchema, contactoSyncActualizarSchema y
contactoSyncEliminarSchema son estrictos y normalizan correo y teléfonos. Los
resultados con datos usan contactoRespuestaSchema, sin versiones_campos internas.
Se puede crear el cliente y después sus contactos en el mismo lote de hasta 50.
El plan limita las altas de clientes; no existe una cuota adicional de contactos.

Cada operación exige crm, clientes.ver, clientes.editar y suscripción de escritura.
Solo se opera sobre un padre vigente, dentro del alcance por responsable. Contador
y caja no escriben contactos. El servidor deduce el padre de las ediciones y bajas
desde la fila existente, y valida su acceso antes de recuperar los datos personales.
Se conservan los bloqueos, RLS y transacción de la petición, compartidos con REST.

Los campos modificados después de base_version conservan el valor del servidor;
los demás cambios se aplican juntos. Un conflicto parcial devuelve VERSION_CONFLICT
con la copia final. Valores iguales no aumentan versión ni generan auditoría. Una
versión futura no modifica nada. Una baja gana sobre una edición atrasada, y una
edición posterior o un alta con otra op_id no resucita la identidad retirada.
REST sigue exigiendo coincidencia exacta de versión, sin combinación parcial.

Un reenvío de op_id devuelve el mismo resultado sin repetir efectos. Antes de
entregar datos históricos se revalida el acceso usando el padre persistido;
modificar cliente_id en el reenvío no evade esa comprobación. Si el padre dejó de
ser accesible, se devuelve 403 sin exponer la copia. Una identidad usada bajo otro
padre se rechaza sin filtrar datos. Los fallos internos revierten todo el lote,
incluidos cambios previos, respuestas guardadas y auditoría.

La app todavía no encola contactos: T4.2d4 incorpora sus adaptadores y lectores,
con las bajas heredadas del padre y la retirada de caché al cambiar el alcance.
Verificación después de compilar: node --test scripts/contactos-sync.integration.mjs.

## Push de direcciones en T4.2d2

El registro admite direccion.crear, direccion.actualizar y direccion.eliminar.
entidad_id identifica la dirección creada sin conexión. El alta requiere
base_version nula y datos con cliente_id, tipo fiscal/entrega y calle; admite
num_exterior, num_interior, colonia, municipio, estado, cp y referencias opcionales.
La edición exige base_version positiva y al menos un campo de contenido; no
acepta cliente_id ni version dentro de datos. La baja exige base_version positiva
y datos vacíos. Los contratos compartidos direccionSyncCrearSchema,
direccionSyncActualizarSchema y direccionSyncEliminarSchema son estrictos.

El código postal y los números de domicilio son texto: se conservan ceros iniciales,
S/N y sufijos; los opcionales se pueden limpiar con null. La salida usa
direccionSchema, sin versiones_campos. Se admiten varias direcciones del mismo tipo
y no existe una cuota propia de direcciones. Un lote puede crear primero al cliente,
después sus contactos y direcciones, respetando el máximo de 50 operaciones.

Las operaciones requieren crm, clientes.ver, clientes.editar, suscripción con
escritura y acceso vigente al padre. Cada edición o baja localiza cliente_id desde
la fila existente y comprueba el padre y el alcance antes de recuperar el domicilio.
Los vendedores con alcance propio escriben solo sobre sus clientes. Contador y
caja no escriben direcciones. Se comparte autorización y persistencia con REST,
dentro de la transacción CLS/RLS existente; REST exige versión exacta.

Sync combina cambios por campo usando las marcas de PostgreSQL. Los campos
modificados desde base_version conservan el servidor y la respuesta de conflicto
incluye la copia final. Valores equivalentes no producen versión ni auditoría nuevas.
Una versión futura no escribe; un borrado con versión antigua gana sobre ediciones
y no se revierte mediante un alta con otra op_id. Repetir op_id conserva el resultado
idéntico y revalida el acceso al padre persistido, sin aceptar otro cliente_id del
reenvío. Perder ese acceso impide recibir el domicilio histórico.

Los errores internos revierten cambios, resultados y auditoría del lote completo.
Los lectores, las bajas heredadas y los adaptadores de cola local siguen en T4.2d4.
Verificación después de compilar: node --test scripts/direcciones-sync.integration.mjs.

## Push del catálogo de etiquetas en T4.2d3a

etiqueta.crear recibe base_version nula y nombre con color opcional; null indica
ausencia de color. etiqueta.actualizar requiere base_version positiva y uno o ambos
campos. etiqueta.eliminar requiere base_version positiva y datos vacíos. La identidad
va en entidad_id y no se aceptan empresa, autores ni version dentro de datos.
Los contratos compartidos etiquetaSyncCrearSchema, etiquetaSyncActualizarSchema y
etiquetaSyncEliminarSchema son estrictos; la salida usa etiquetaSchema público.

Todas las operaciones necesitan clientes.ver, clientes.editar con alcance todos,
capacidad crm y suscripción con escritura. El catálogo es compartido: vendedor
con propios no puede modificarlo. Las asociaciones de una etiqueta con clientes
se incorporan por separado en T4.2d3b con el alcance de cada cliente.

Se combinan campos independientes y se conserva el servidor donde hubo cambios
desde base_version; VERSION_CONFLICT incluye la copia final. Valores equivalentes
no aumentan versión ni generan auditoría. Una versión futura no escribe y un borrado
vence a una edición atrasada; repetir el alta con otra op_id no resucita esa identidad.

El nombre se compara exactamente tras trim y queda reservado incluso después de
una baja. Un duplicado devuelve ESTADO_INVALIDO sin guardar ningún campo de esa
operación y permite procesar las otras del lote. Si un nombre se descartó por
conflicto, no se valida como si se hubiera aplicado; el color independiente sí puede
guardarse. REST comparte estas reglas, conservando coincidencia exacta de versión.

Repetir op_id devuelve el mismo resultado y revalida permisos, alcance y suscripción
antes de entregar datos históricos. Un error interno o una reutilización incompatible
de op_id revierte el lote, incluidos cambios previos, resultados y auditoría.
Lectores y adaptadores locales siguen en T4.2d4.
Verificación después de compilar: node --test scripts/etiquetas-sync.integration.mjs.

## Push de asociaciones de etiquetas implementado en T4.2d3b

| Operación                  | base_version                    | datos                   |
| -------------------------- | ------------------------------- | ----------------------- |
| cliente_etiqueta.asignar   | null                            | cliente_id, etiqueta_id |
| cliente_etiqueta.reactivar | Entero positivo, versión exacta | Objeto vacío            |
| cliente_etiqueta.eliminar  | Entero positivo                 | Objeto vacío            |

Los contratos son estrictos y las referencias no se editan. Requieren permisos
clientes.ver/editar, crm, suscripción de escritura y cliente vigente dentro del
alcance actual. Vendedor propio asigna/retira en sus clientes sin poder administrar
el catálogo. Asignar/reactivar requieren etiqueta vigente; retirar permite una
etiqueta ya retirada. Empresa, actores y dispositivo proceden de la sesión.

El par empresa/cliente/etiqueta conserva una sola identidad. La primera asignación
crea con entidad_id; una asignación equivalente devuelve la fila oficial sin otra
versión ni auditoría. En ese caso entidad_id del resultado sigue siendo el propuesto
para correlacionar el envío, pero datos.id puede ser distinto: es el UUID oficial.
El adaptador de T4.2d4 debe validar el par, adoptar ese UUID y conciliar pendientes
dependientes de forma atómica antes de enviarlos. Esto solo aplica a asociaciones;
el resto de los manejadores conserva igualdad entre entidad_id y datos.id.
La app todavía no habilita comandos de relaciones; se completan con d4.

Si el par está retirado, asignar devuelve conflicto con la copia oficial sin
resucitarlo. Reactivar exige su UUID/versión exactos y conserva identidad/autoría
inicial. Versiones futuras no escriben; la baja prevalece sobre versiones anteriores.
Una baja repetida no agrega versión. Un UUID ocupado por otro par se rechaza sin
exponerlo; el lote continúa. REST conserva versiones exactas y las mismas reglas
de persistencia bajo usuario -> cupos -> cliente -> etiqueta -> asociación.

La op_id conserva idéntico resultado, incluso después de una baja/reactivación.
Antes de entregarlo se comprueba el cliente de la asociación oficial guardada en
el resultado; falsificar otro padre en el reenvío no amplía acceso. Pérdida de
alcance, baja, bloqueo o anonimización del cliente impiden recuperar esa copia.
Una etiqueta retirada impide recuperar asignaciones/reactivaciones históricas;
la confirmación de una baja sigue permitida para ese vínculo conocido.
La bitácora registra solo acciones efectivas; fallos internos revierten el lote
completo, incluidos resultados y auditorías anteriores de esa petición.

Verificación después de compilar:
node --test scripts/cliente-etiquetas-sync.integration.mjs.

## Descarga implementada en T3.2d

T4.2d4a añade contacto, direccion, etiqueta y cliente_etiqueta después de los
lectores del catálogo. Requieren crm y clientes.ver, con exclusión de caja por
su proyección mínima. El vendedor filtra relaciones por su alcance de clientes;
las etiquetas son un catálogo compartido. Contador consulta sin poder modificar.
Bootstrap omite bajas propias y heredadas y solo descarga hijos de los clientes
incluidos por su cupo inicial. Pull conserva todos los cambios permitidos.

Estas cuatro entidades añaden marca al sobre de cada cambio, opcional en el
contrato general: fecha UTC con seis microsegundos, por ejemplo
2026-10-19T12:00:00.000001Z. Es la mayor fecha de actualización de la relación y
sus padres y ordena también las páginas. Si un cliente se elimina, bloquea o
anonimiza, o si se retira una etiqueta, sus relaciones afectadas producen delete
con datos nulos aunque el hijo no haya cambiado. No se expone información privada
ni se inventa otra versión del hijo. Las reasignaciones conservan la invalidación
del cursor propio y la renovación de bootstrap con outbox preservada.

La caché guarda marca en la copia oficial. Con igual versión descarta marcas
anteriores y permite restaurar tras delete solo con una marca estrictamente
posterior. En empate gana delete; sin marcas se mantiene la regla anterior.
Una versión de fila inferior sigue siendo obsoleta. La lista nueva de lectores
invalida cursores previos por su huella de contexto. Comandos locales de relaciones
y conciliación de identidad canónica siguen en T4.2d4b.

Verificación: node --test scripts/cliente-relaciones-lectura.integration.mjs.

GET /api/v1/sync/bootstrap y GET /api/v1/sync/pull requieren sesión vigente,
X-App-Version admitida y devuelven Cache-Control: no-store. Ambas consultas se
ejecutan en la transacción CLS/RLS existente. La suscripción vencida permite
lectura; la cancelada solo permite exportación y recibe 403 al sincronizar.

LectoresSync registra por entidad su disponibilidad y selección de datos. Esta
fase incorporó unidad_medida, impuesto y cliente, en ese orden. Solo anuncia los
lectores autorizados por capacidades y permisos vigentes; no simula documentos ni
tablas futuras. Las fases T4 a T7 añadirán catálogo, relaciones y documentos,
incluidos los abiertos, los últimos 90 días y notas con saldo en bootstrap.
Metodo_pago usa clave de texto y no pertenece a ENTIDADES_SYNC: su consulta se
incorporará con pagos en T7.1, sin inventarle UUID ni una tabla local.

T4.1f añade, en ese orden, categoria_producto, almacen, producto y existencia.
Los tres primeros requieren inventario.ver y disponibilidad del catálogo; existencia
requiere además el módulo inventario. El catálogo incluye inactivos y permanece
consultable al reducir el límite de creación. Las existencias conservan saldos
positivos, negativos y cero, también si sus referencias fueron retiradas.

El producto usa el contrato público con costo opcional: sin costos.ver el servidor
no selecciona ni envía ese campo. IndexedDB valida y reemplaza el registro y su
copia oficial completos, de modo que no retiene un costo anterior. No descarga
rutas privadas ni imágenes; solo su referencia. Las imágenes y las mutaciones del
catálogo requieren conexión. Los lectores nuevos usan timestamps de PostgreSQL
con microsegundos y borrados lógicos versionados, con la misma ventana y paginación.
Un cursor anterior a estos lectores se invalida por el contexto firmado y requiere
otra descarga inicial. No cambia la versión de IndexedDB.

Las unidades globales no tienen versión ni fecha de modificación: se consultan por
UUID y vuelven a entregarse en cada intervalo con versión 1. Los impuestos conservan
su contrato de siete campos; desde T4.1c3b usan su versión real en el sobre y las
retiradas se entregan como delete. Este catálogo pequeño también se recorre completo
por UUID en cada intervalo. La aplicación aplica ambos de forma idempotente.

Para clientes, el orden es actualizado_en e id, comparados en PostgreSQL con sus
seis decimales de segundo. El límite superior se fija con clock_timestamp() al
empezar el intervalo. Las continuaciones conservan ese límite; un cambio posterior
se recupera al siguiente pull. El checkpoint final conserva el límite inicial,
no la hora de la última página. El siguiente intervalo empieza dos minutos antes
de ese checkpoint, de forma inclusiva. Sin cursor, pull consulta desde el inicio.
No se mantienen transacciones ni snapshots abiertos entre peticiones HTTP.
La ventana cubre las transacciones del API (máximo 15 segundos); un escritor
externo que mantuviera transacciones mayores de dos minutos con fechas antiguas
necesitaría coordinación o una nueva descarga completa.

Bootstrap omite clientes eliminados y limita el total de clientes entre todas sus
páginas al máximo efectivo del plan, incluso si es cero o ilimitado. Esto es un
recorte de descarga inicial; no elimina datos del servidor. Pull no trunca cambios
por ese cupo, para preservar registros al bajar de plan. Una baja de plan nunca
borra clientes existentes. Los clientes bloqueados o anonimizados y los borrados
en pull producen delete con datos nulos, sin copias de información personal.
Vendedor con propios filtra responsable_id por su membresía; caja solo recibe id,
nombre, telefono y saldo_cache dentro de datos. La versión permanece en el sobre.
T3.3 debe admitir esa proyección reducida al guardar la lectura local y mantenerla
fuera de los comandos de edición; no rellenar campos privados con datos ficticios.

El cursor es opaco para el consumidor, firmado con HMAC-SHA-256 y un prefijo de
dominio separado del JWT. Usa la llave configurada del servidor, sin añadir secretos
al repositorio. Solo contiene protocolo, huella del contexto, tipo de descarga,
intervalo y posición; nunca datos de contacto. El contexto vincula persona,
empresa, membresía, rol, permisos, alcance, capacidades, modo, máximos y lista de
lectores. No incluye el consumo del plan ni el id del refresh: crear datos y renovar
la sesión no invalidan una descarga. Alterar la firma, cambiar contexto/ruta o rotar
la llave produce 409 ESTADO_INVALIDO con texto fijo, sin reflejar el cursor.

Para alcance propio se añade una huella de las marcas de reasignación de responsable.
Así una fila que deja de ser propia invalida también un checkpoint antiguo sin
revelar identificadores ajenos. Un cambio de contexto obliga al motor de T3.3 a
retirar las lecturas anteriores y hacer bootstrap; debe conservar la outbox separada
para revisar sus operaciones con los permisos actuales. No basta con ignorar el 409
o conservar las filas que dejaron de aparecer.

Comando focalizado después de pnpm build:
node --test --test-concurrency=1 scripts/sync-lectura.integration.mjs scripts/sync-push.integration.mjs scripts/openapi.integration.mjs.
Las pruebas cubren páginas, repetición, microsegundos, traslape, cambios entre
páginas, cuatro roles, reasignación, dos empresas, impuestos mixtos, cupos, derechos,
sesión, versión, firma y documentación. El motor y las pruebas sin conexión de la
app siguen en T3.3/T3.4; esta tarea no cambia pantallas ni requiere capturas nuevas.

Referencias oficiales consultadas:
[criptografía de Node 22](https://nodejs.org/docs/latest-v22.x/api/crypto.html),
[fechas de PostgreSQL 18](https://www.postgresql.org/docs/18/functions-datetime.html)
y [comparación de filas](https://www.postgresql.org/docs/18/functions-comparisons.html).

## Pedidos

pedido.crear admite una captura completa de borrador con UUID local y base_version
nula. El servidor asigna folio, recalcula importes y revalida autor, permisos,
capacidad y referencias dentro de la transacción RLS existente. Repetir op_id
no crea otro pedido ni otras partidas; la respuesta histórica exige acceso vigente.
Las partidas se confirman como parte de la copia completa del pedido.
pedido.actualizar exige una captura completa y la versión oficial conocida.
Una versión anterior devuelve conflicto con la copia autorizada actual. Solo
el autor puede editar su borrador; un pedido confirmado no admite cambios de
captura. Confirmar, surtir, cancelar y convertir conservan sus comandos REST en línea.

Bootstrap y pull entregan cabecera, partidas, cantidades surtidas y nota vinculada
en una sola copia. Se conservan abiertos y los últimos noventa días locales.
Al perder acceso o vencer la ventana histórica llega delete sin datos personales;
una reasignación de vendedor/cliente puede exigir rehacer bootstrap. La revisión
interna que firma el alcance nunca se exporta al dispositivo.

Verificación específica: pnpm test:pedidos:sync. pnpm test:pedidos:api incluye
también la regresión de borradores, estados, surtidos y persistencia de pedidos.

## Emisión de notas y registro local de pagos (T7.6)

`nota_venta.emitir` exige identidad, versión conocida y cuerpo vacío. La app lo
guarda detrás de crear o editar el borrador y congela su revisión. La nota local
sigue siendo borrador hasta el acuse; no se generan saldos ni stock provisionales.
La API reutiliza la emisión existente y una clave interna derivada de la nota.
Dentro de la transacción RLS usa un savepoint para revertir todas las salidas
antes de conservar un rechazo de negocio. Un fallo de infraestructura revierte
el lote completo. Las huellas privadas impiden cambiar el comando de un `op_id`.

El adaptador comprueba identidad, empresa, autor y versión de la respuesta. Un
conflicto puede traer otro cliente del borrador, ya autorizado por el servidor;
se conserva esa copia y la propuesta original para revisión. No se trata como
un fallo de conexión ni se cambia la versión congelada para reenviar.

`pago.registrar` se guarda atómicamente con un **Recibo local**. Las referencias
al cliente y las notas bloquean el envío mientras tengan operaciones anteriores,
incluida la emisión. Las capturas pendientes reservan aplicaciones disponibles
locales, sin cambiar los saldos oficiales. El adaptador valida identidad, captura
e importes antes de adoptar el recibo confirmado. Una respuesta perdida reutiliza
la misma identidad y no aplica dinero dos veces.

Solo los errores transitorios ofrecen reintento, con los permisos actuales y el
comando intacto. No se vuelve a validar el saldo local para reenviar un pago
incierto: el primer envío puede haberse aplicado ya. El servidor vuelve a
autorizar y confirma su resultado. Rechazos y conflictos permanecen en revisión;
los hijos no se envían. La cancelación desde la app conserva su flujo en línea.

Los métodos de pago descargados están ligados a la huella de acceso. Retirar
lecturas retira ese catálogo y los lectores locales vuelven a comprobar empresa,
membresía, alcance y cliente. Un intento REST incierto impide una segunda captura
por outbox. No se copian binarios ni claves privadas al dispositivo.

Uso y restricciones: [VENTA_COBRO_SIN_CONEXION.md](VENTA_COBRO_SIN_CONEXION.md).
Pruebas, comandos y capturas: [REGRESION_DINERO_SIN_CONEXION.md](REGRESION_DINERO_SIN_CONEXION.md).

## Avance de la descarga

En **Sincronización**, un paquete equivale a una página de la API de hasta
25 registros. El contador aumenta cuando IndexedDB confirma la página. La
primera descarga incluye una revisión de cambios posterior para alcanzar
el estado más reciente del negocio.

Mientras hay páginas pendientes, la cabecera `X-Sync-Progreso` aproxima el
avance con los grupos de datos recorridos por el cursor. La aplicación indica
qué porcentaje y conteos son estimados. Cuando confirma el cursor final,
muestra el total real, 100 % y cero paquetes pendientes. Con una API anterior
puede mostrar el conteo confirmado desde el primer paquete y el total al final.
La estimación se obtiene con las filas que ya leyó la API.

Se guardan el avance y el cursor en la misma transacción local. Al volver a
abrir la PWA o tras un error temporal, la página pendiente se solicita de nuevo
y el contador retoma lo que ya confirmó. Cambiar el contexto de permisos puede
requerir una descarga nueva.

## Diagnóstico en producción (2026-11-13)

En producción (Cloudflare Pages con proxy a `api.y-labs.site`, Dokploy y Supabase
con Supavisor) el bootstrap con cursor respondía 500 de forma determinista y el
push de la outbox nunca salía sin el botón manual. Diagnóstico cerrado con
evidencia reproducida desde fuera:

1. **500 en páginas continuadas del bootstrap.** La caminata paginada con
   cursores decodificados (limit 5 y limit 2) ubicó el fallo en el lector 17,
   `cotizacion`, en su primera consulta, con dos contextos distintos. La API
   genera el 500 (Problem Details `ERROR_INTERNO`, cabeceras propias); el
   detalle REST de las mismas cotizaciones responde 200.
   **Causa raíz:** `CotizacionLecturaSyncService` construye la copia con
   `copiaCotizacionSync()`, que valida `cotizacionCopiaSyncSchema`. Ese esquema
   recomputa los totales desde las partidas y rechaza la fila cuando la cabecera
   no coincide; el ZodError no se captura y revienta la página. El dataset sembrado
   en producción por `scripts/sembrar-demo-irving.mjs` tiene cabeceras
   inconsistentes con sus partidas: COT-0001 descuadra 200.00, COT-0003 230.00 y
   PED-0001 200.00 (mismas cifras en la base local). En desarrollo el mismo lector
   devolvía cero filas porque los documentos del seed local quedan fuera de la
   ventana de noventa días, y por eso nunca falló. Los lectores de `pedido`,
   `nota_venta` y `pago` comparten el patrón y fallarían igual con una fila
   descuadrada: la corrección debe cubrir los cuatro.
2. **El bloqueo del push es estructural.** `MotorSync.ejecutar()` corre
   bootstrap antes del push y cualquier fallo de descarga aborta el ciclo; la
   outbox depende de una descarga que no es su prerequisito. Además, desde
   T8.7, un 500 en página continuada reinicia la descarga completa una sola vez
   por ciclo: con el 500 persistente cada ciclo re-descarga desde cero sin
   avanzar. Corrección acordada: push antes de la descarga, con fallo de
   descarga tolerado y reintentos con tope y espera creciente.
3. **El sync automático se detiene por sesión.** El disparador `cambio` de la
   cola se descarta cuando la sesión no está `activa` y el programador queda
   `detenido` tras resultados `sesion`, `sin-permiso`, `almacen`, `sin-conexion`,
   `actualizar` o `cancelado`. La recuperación de sesión (renovar) solo corre en
   eventos explícitos, incluido el botón manual, y por eso el botón revivía la
   app mientras el automático no. Corrección acordada: intentar la recuperación
   desde el disparador automático con la misma promesa de un solo vuelo.
4. **Versión de aplicación.** El cliente enviaba `0.0.0` porque
   `apps/app/package.json` estaba en esa versión; corregido a `1.0.0` con prueba
   de regresión. La guardia 426 funciona con un mínimo configurado
   (`version-app.guard.spec.ts`).
5. **Sin conexión real del proxy.** El Worker de Pages transmite el JSON de la
   API sin alterarlo y `health` responde en menos de un segundo; el service
   worker no cachea `/api` (`dataGroups` vacío y `navigationUrls` excluido), así
   que las entradas duplicadas de DevTools son el paso a través normal.

Pendiente de la fase de corrección: desacoplar push de la descarga, recuperación
automática de sesión, espera con `AbortController`, tolerancia por fila a copias
inválidas (registro del incidente sin datos personales, sin 500), corrección de
los totales del seed y reparación puntual de las filas ya sembradas en Supabase.

## Correcciones aplicadas (2026-11-14)

1. **Push antes de la descarga** (`motor-sync.ts`): el ciclo ejecuta push
   primero; un fallo de bootstrap/pull produce el resultado correspondiente
   (sesion/actualizar/sin-permiso/limitado/fallo) sin deshacer lo ya
   confirmado, y el ciclo siguiente reintenta solo la descarga. Reiniciar
   bootstrap desde cero sigue reservado al 409.
2. **Recuperación automática de sesión** (`sync.service.ts`): si la cola
   detecta un cambio y la sesión está `local`, intenta `renovar()` (promesa de
   un solo vuelo) antes de programar; sin sesión activa el aviso se descarta
   como antes. El agrupado de 2 s se conserva en la ruta normal.
3. **Techo de espera por petición** (`transporte-sync.ts`): 45 s inyectables
   (`ESPERA_SYNC_MS`); un corte de espera se trata como `SIN_CONEXION` para que
   el motor reintente y el servidor decida por `op_id`.
4. **Tolerancia por fila en los cuatro lectores de documentos**: una copia que
   viola el esquema compartido se omite con registro de error y la página
   continúa (ver `docs/DECISIONES.md`). El dispositivo conserva su copia
   anterior de la fila omitida.
5. **Datos**: `scripts/sembrar-demo-irving.mjs` calcula los totales de cabecera
   desde sus partidas (nunca a mano); `scripts/reparar-totales-documentos.mjs`
   corrige documentos ya sembrados, con `--aplicar` y `--forzar` documentados.
   La base local `nucleo_dev` quedó reparada y sin descuadres; **Supabase
   requiere ejecutar el mismo script** con la cadena de producción:
   `node scripts/reparar-totales-documentos.mjs --aplicar --forzar --url '<cadena>'`.

Hallazgo preexistente de la rama (fuera de este alcance): las integraciones
HTTP que registran cuentas (`auth-fixture.mjs`) fallan porque `registro` responde
202 sin persistir usuario ni token, y `verificar-correo` responde 500; verificado
con los cambios de sync apartados (stash). Requiere su propia sesión de
diagnóstico con los logs del API.
