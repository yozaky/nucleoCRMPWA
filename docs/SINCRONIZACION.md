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
