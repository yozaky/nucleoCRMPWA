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
