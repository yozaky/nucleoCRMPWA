# Datos locales y repositorios

T3.1 prepara la capa local. T3.2 implementará el API y T3.3 activará el motor y la
integración con sesión. Las pantallas actuales todavía no crean datos de negocio.

## Esquema y contexto

`BaseLocal` usa Dexie 4.4.6 sobre IndexedDB (`nu-datos`). La primera versión contiene
las 25 entidades de `ENTIDADES_SYNC`, `outbox` y `meta`. No almacena credenciales,
sesiones, invitaciones, MFA ni la bitácora. Los datos de catálogos globales se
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
Una versión posterior añade `version(2).stores(...).upgrade(...)`, conservando la
declaración anterior y transformando datos dentro de la transacción de Dexie.
Nunca borrar/recrear la base para migrar: podría perder operaciones pendientes.
Las pruebas con fake-indexeddb 6.2.6 verifican apertura, reapertura, aislamiento,
limpieza y una evolución v1 a v2 solo de prueba que conserva los metadatos.

## Lecturas y escrituras

`RepositorioLocal(base, contexto, entidad)` lee cualquiera de las entidades del
contrato. `listar({ limite, despues_de })` devuelve hasta 50 registros por UUID,
excluyendo borrados; el último `id` sirve como cursor de la página siguiente.
`obtener(id)` devuelve el sobre y sus datos del dominio, o `undefined`.
Cada consulta comprueba identidad y lee dentro de la misma transacción.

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

## Consumo futuro de la cola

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

Verificación: `pnpm --filter app test --include='src/app/data/*.spec.ts'` cubre
crear/editar/borrar, cola causal, rollback de creación/edición, dos conexiones,
reloj que retrocede, cursor, centavos, persistencia y migración con pendientes,
aislamiento y ciclo de vida de signals. Las pruebas configuran las dependencias
globales de Dexie además de la fábrica por base: `liveQuery` las consulta antes
de ejecutar. No se sustituye la consulta reactiva por un mock.

## Integración pendiente

En T3.3: conectar `LIMPIAR_DATOS_SESION`, `PERMITIR_CIERRE_SESION` y
`PERMITIR_RECARGA_PWA`; resolver pendientes antes de cambiar de identidad, esperar
la limpieza al revocar y solicitar `navigator.storage.persist()` sin impedir el
uso si se niega. Conservar preferencias, tema y contador del dispositivo.
No activar escrituras de negocio antes de estos enlaces.

Referencias: [TypeScript en Dexie](https://dexie.org/docs/Typescript),
[transacciones](<https://dexie.org/docs/Dexie/Dexie.transaction()>),
[liveQuery](<https://dexie.org/docs/liveQuery()>) y
[migraciones](<https://dexie.org/docs/Version/Version.upgrade()>).
