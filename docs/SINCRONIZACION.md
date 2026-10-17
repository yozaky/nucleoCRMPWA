# Contrato de sincronización

T3.2 se entrega en cuatro partes: contratos/versión, persistencia, push/manejadores
y bootstrap/pull con integración. POST /sync/push está disponible desde T3.2c2;
bootstrap y pull siguen pendientes de T3.2d. El motor de la app pertenece a T3.3.

## Versión de aplicación

La app ya envía `X-App-Version`. El API compara componentes enteros
`mayor.menor.parche` contra `MIN_APP_VERSION` (por omisión `0.0.0`). Solo se admiten
versiones estables, sin prefijo, prerelease, metadatos ni ceros iniciales, con hasta
seis cifras por componente. Así `1.10.0` es posterior a `1.9.99`.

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
avanzarlo antes de aplicar todas las páginas. La futura implementación debe
firmar y vincular cursores al contexto comprobado, ordenar desde el servidor y
mantener la ventana de traslape de dos minutos. El reloj del dispositivo no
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
Las pruebas HTTP de push contra PostgreSQL están en scripts/sync-push.integration.mjs.
La paginación de bootstrap/pull se verificará en T3.2d; los contratos no sustituyen
esa implementación.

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
positiva. Son las mismas acciones de la outbox de T3.1. Los demás dominios y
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
