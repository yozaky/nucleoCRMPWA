# Contrato de sincronización

T3.2 se entrega en cuatro partes: contratos/versión, persistencia, push/manejadores
y bootstrap/pull con integración. Este documento describe el contrato preparado;
los endpoints no se consideran disponibles hasta completar esas partes.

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
Las pruebas de idempotencia, RLS, conflictos y páginas contra PostgreSQL forman
parte de las entregas siguientes; estos contratos no las sustituyen.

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
El manejador de c2 debe omitir esas marcas de sus respuestas, respetar el borrado
y avisar cuando no pueda aplicar todo. El orden de triggers está basado en la
[documentación de PostgreSQL 18](https://www.postgresql.org/docs/18/trigger-definition.html).

Límites y consulta de suscripción cuentan los clientes activos reales; no confían
en uso_empresa ni en cantidades del dispositivo. Productos conserva su proyección
hasta activar T4.1. Las pruebas de cupo ahora crean clientes sintéticos en su tabla,
incluidas concurrencia por el último lugar, borrado y reversión de escrituras.
