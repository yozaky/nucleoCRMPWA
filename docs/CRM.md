# CRM

## Interfaz del cliente (T5.2a)

La pestaña Notas permite agregar texto con validación y confirmación antes de
descartarlo. Gratis conserva esta captura básica. La misma sección ofrece la
línea de tiempo, ordenada por fecha del evento y paginada de cincuenta en cincuenta.
Ambas vistas observan Dexie y comprueban sesión, empresa y acceso al cliente;
los eventos avanzados conservan sus permisos y alcance. No se interpreta HTML.

En esta etapa el comando requiere conexión y usa el contrato REST compartido.
La respuesta activa el motor de sincronización existente y la vista cambia al
recibir la copia oficial. T5.3 conectará las altas admitidas con outbox. Un error
conserva lo escrito; un cambio de sesión impide aceptar una respuesta anterior.

Verificar con `pnpm build` y `node scripts/crm-ui.e2e.mjs --capturas`. El recorrido
usa API y PostgreSQL reales, guarda una nota, comprueba una sola fila y consulta
el historial; revisa axe y desbordamiento en tres tamaños y dos temas. Las
capturas viven en `docs/capturas/T5.2a/`.

## Tareas (T5.2b)

La ruta diferida `/tareas`, accesible desde Más o el menú de escritorio, exige
`crm.tareas` y `crm_avanzado`. Hoy y Vencidas usan fechas civiles de la empresa;
Mías muestra las pendientes asignadas a la membresía. El vendedor conserva su
alcance propio en todos los filtros. Las referencias a clientes retirados o a
oportunidades fuera de alcance no aparecen. Hay páginas de cincuenta registros,
lista en celular y tabla semántica desde 992 px.

El alta se asigna a la persona actual. Vencimiento y recordatorio opcionales se
capturan en la zona indicada, sin depender de la zona del navegador. Se rechazan
horas inexistentes por cambio de horario y recordatorios posteriores al vencimiento.
Completar manda la versión leída; un conflicto pide actualizar y conserva el
estado oficial. Los avisos de recordatorio se conectarán en T8.2; aquí solo se
guarda el horario y se explica en el formulario. La captura sin red sigue en T5.3.

El recorrido real de `scripts/crm-ui.e2e.mjs` crea y completa una tarea, comprueba
en PostgreSQL el estado y la conversión de zona, y guarda las seis capturas en
`docs/capturas/T5.2b/` con axe y comprobación de desbordamiento.

## Oportunidades (T5.2c)

La ruta diferida `/oportunidades` exige `crm.oportunidades` y `crm_avanzado`.
Muestra cincuenta registros por página agrupados por etapas sincronizadas, con
lista en celular y tabla ordenable en escritorio. Los importes se comparan con
el cálculo decimal compartido. El vendedor conserva oportunidades propias aun
si puede ver todos los clientes; el padre debe seguir visible y vigente.

El alta usa cliente y etapa abierta existentes, con búsqueda local de clientes
y hasta cincuenta opciones. Importe y fecha estimada son opcionales; el servidor
asigna responsable. Cambiar etapa manda la versión de la copia leída, solicita
motivo al perder y conserva el error si hay conflicto. No modifica el catálogo
de etapas ni sus tipos. El vínculo al cliente permite revisar su historial.

El recorrido E2E crea la oportunidad, cambia su etapa y comprueba el evento en
PostgreSQL. Las seis capturas con revisión visual y axe están en
`docs/capturas/T5.2c/`. T5.3 conserva las operaciones sin conexión; no se crea un
segundo protocolo de sincronización.

La API del CRM y su sincronización están implementadas. La UI avanzada y la
captura offline de la app se completan en T5.2/T5.3; este cierre no las adelanta.

## Tareas y actividades por sync

`tarea.crear` y `actividad.crear` conservan el id local y solo agregan.
Actualizar/eliminar/completar por sync se rechazan; las acciones REST siguen
versionadas. Tarea requiere crm_avanzado y crm.tareas; actividad manual usa
clientes.editar y el cliente autorizado. No se pueden falsificar origen, estado
inicial, autor, fecha o eventos automáticos. Un choque con actividad automática
no revela sus datos. Se revalida el registro persistido antes de devolver una
respuesta guardada y se audita el dispositivo sin duplicar la auditoría.

Un lote puede crear cliente -> nota -> tarea -> actividad usando los mismos IDs
locales. Un error interno revierte datos, auditoría e historial completos; un
rechazo de negocio no invalida otras operaciones válidas. El reenvío del lote no
duplica entidades. Prueba: `scripts/crm-agregados-sync.integration.mjs`.

Regresión de API/contratos: `pnpm test`, `pnpm typecheck`, `pnpm lint`,
`pnpm check:emoji`. Regresión real completa: `pnpm test:db` (incluye build y
todos los archivos `scripts/*.integration.mjs`). No se usan datos reales ni
bases distintas a nucleo_dev/nucleo_test.

## Oportunidades por sync

`oportunidad.crear/actualizar/mover/eliminar` reutilizan los permisos, referencias,
asignación y transacciones REST. El alta conserva id local y audita dispositivo.
Actualizar mezcla solo campos no cambiados desde base_version; el servidor gana
en el mismo campo y la respuesta conflicto conserva la versión canónica completa.
Dinero se compara sin perder centavos. Padre y campos internos no se reciben al editar.

Mover es un comando separado: etapa y motivo se validan como grupo para evitar
transiciones parciales, con su evento automático. Repetir no genera otra actividad.
La baja gana sobre una edición antigua y no se resucita. Repetir la baja confirma
el mismo resultado; repetir un alta/edición tras perder alcance o ser retirada
la oportunidad no entrega la copia privada antigua. Prueba: `scripts/oportunidades-sync.integration.mjs`.

## Altas de notas por sync

`nota.crear` usa el id del sobre y contrato de nota con cliente_id. Se revalidan
padre, permiso, plan, vínculos y actores dentro de la transacción existente.
Repetir op_id devuelve la respuesta conservada sin repetir nota ni auditoría;
reenviar datos distintos no cambia el padre. Antes de entregar esa respuesta se
comprueban el padre persistido y su alcance actual, y que la nota siga vigente.
Otra alta con el mismo id devuelve conflicto canónico. Notas solo se agregan por
sync: actualizar/eliminar se rechazan; sus comandos REST siguen disponibles.
Prueba: `scripts/notas-sync.integration.mjs`.

## Descarga de CRM

Bootstrap/pull incluyen notas y actividades con crm/clientes.ver (sin Caja).
Etapas/oportunidades exigen crm_avanzado y crm.oportunidades, tareas crm.tareas
y plantillas clientes.editar además de la capacidad. Las proyecciones usan los
contratos canónicos; nunca incluyen versiones_campos ni marcas privadas SQL.

Los hijos solo se descargan para clientes incluidos en el presupuesto inicial.
Tareas generales sin cliente conservan el alcance de asignación. Las marcas
combinan cambios del hijo y padre; actividad incluye cambios de oportunidad para
retirar eventos que pierden visibilidad. La baja/bloqueo/anonimización del cliente
produce tombstones sin contenido. Microsegundos y desempate por id se comparan
en PostgreSQL. Reasignar oportunidades o tareas invalida checkpoints propios,
incluso con clientes todos; el protocolo existente exige bootstrap nuevo y limpia
la caché anterior. Plan y permisos forman parte del contexto firmado del cursor.
Prueba: `scripts/crm-lectura.integration.mjs` y regresión `scripts/sync-lectura.integration.mjs`.

## Plantillas

GET/POST `/plantillas-mensaje`, PATCH `/plantillas-mensaje/{id}` y POST
`/plantillas-mensaje/{id}/render` exigen crm_avanzado y clientes.ver/editar.
Vendedor consulta y renderiza para sus clientes; solo dueño configura. Clave y
canal son inmutables; duplicado por clave/canal responde 409 y PATCH exige versión.
Se conservan las tres plantillas de WhatsApp sembradas; puede agregarse correo.

Variables permitidas: cliente, empresa, folio, saldo y vencimiento. Solo texto
plano, sin evaluación ni sustitución recursiva. Render exige cliente_id; nombre y
empresa salen de la base. No se aceptan saldos, folios, fechas o datos de otra
empresa enviados por el cliente. Si faltan variables documentales, responde
VALIDACION; T6.1/T7.2 usarán renderizarPlantilla con el documento autorizado.
El seguimiento funciona con los datos actuales del CRM. Plantilla inactiva y
oposición al contacto se rechazan; sin teléfono se devuelve enlace nulo.
La respuesta contiene texto, canal y enlace wa.me opcional: no envía mensajes
ni registra un envío. Prueba: `scripts/plantillas.integration.mjs`.

## Actividades y línea de tiempo

GET `/clientes/{id}/linea-de-tiempo` exige crm/clientes.ver y padre vigente.
POST `/clientes/{id}/actividades` exige además clientes.editar; solo acepta tipo
llamada/whatsapp/correo/visita y resumen. El servidor fija autor y fecha. No hay
edición o baja: actividad es de solo agregado. Caja no accede a contenido y
Contador consulta. El cursor cronológico conserva microsegundos e id.

Los cambios de etapa se filtran por crm_avanzado, permiso y responsable de la
oportunidad, además del cliente. Los eventos de documentos requieren ventas.ver
y ventas; con alcance propio se filtran por actor. ActividadesService.documento
es un puerto interno para T6.1/T6.3/T6.4: esas fases lo invocarán dentro del
comando autorizado y adaptarán el filtro al vendedor del documento cuando sus
tablas estén implementadas. No hay endpoint para falsificar un evento automático.
Los eventos y el documento se confirman o revierten juntos; el registro no envía
WhatsApp ni correo. Prueba: `scripts/actividades.integration.mjs`.

## Tareas

GET/POST `/tareas`, GET/PATCH `/tareas/{id}` y POST `/tareas/{id}/completar`
usan `crm.tareas` y `crm_avanzado`, conforme a la función de tareas con
recordatorio desde Inicio. Caja y Contador no reciben este permiso. Vendedor
solo ve las asignadas a su membresía, incluso con clientes todos o mias=false.
El alta deriva cliente desde oportunidad cuando corresponde; referencias
cruzadas y clientes retirados se rechazan. Cliente/oportunidad son inmutables.

La lista admite cursor y hasta 50, mias=true/false, vence=hoy/vencidas y estado.
Los intervalos usan medianoche en la zona de empresa, no la máquina/API; con
vence y sin estado se consultan pendientes. Completar fija completada_en en el
servidor y reabrir la limpia. Toda edición/completar exige versión exacta.
Recordar_en queda preparado para notificaciones de T8.2; este endpoint no envía
mensajes ni crea notificaciones anticipadas. Origen y actores vienen del servidor.
Prueba: `scripts/tareas.integration.mjs`.

## Movimiento de oportunidades

POST `/oportunidades/{id}/mover` recibe version, etapa_id y motivo_perdida opcional.
Perdida exige motivo; ganada y perdida fijan cerrada_en, reabrir limpia cierre y
motivo. La etapa destino debe estar vigente y pertenecer a la empresa. Transición
y actividad cambio_etapa se confirman juntas. Misma etapa no genera evento;
concurrencia con la misma versión confirma una transición y devuelve 409 a la otra.
Prueba: `scripts/oportunidades-mover.integration.mjs`.

## Oportunidades

GET/POST `/oportunidades`, GET/PATCH `/oportunidades/{id}` exigen CRM avanzado y
`crm.oportunidades`. La lista pagina por id, hasta 50, con filtros de cliente,
etapa, responsable y título. Cada filtro se intersecta con el alcance propio y
con clientes vigentes y autorizados. El cliente no se cambia por PATCH.
Crear requiere etapa abierta y responsable vigente; el responsable por omisión
es quien crea. Solo el dueño puede asignar a otra persona. Se conservan importes
decimales como texto, fechas y autores de sesión, versión exacta y auditoría
sin título o importes. Las transiciones usan el comando mover descrito arriba.

Prueba: `node --test --test-concurrency=1 scripts/oportunidades.integration.mjs`.

## Etapas

GET/PATCH `/pipeline/etapas` exige `crm`, `crm_avanzado` y `crm.oportunidades`.
El vendedor consulta; solo el dueño configura. PATCH recibe `etapas` con id,
version, nombre, orden y probabilidad (0-100), hasta 50 identidades distintas.
Conserva el tipo y las etapas sembradas. Un conflicto o una referencia ajena
revierte todo el lote; no se reemplaza el catálogo ni se reciben empresa/actores.
La actualización se audita sin nombres ni contenido. Respuestas no-store.

Prueba: `node --test --test-concurrency=1 scripts/pipeline.integration.mjs`
después de compilar la API y shared.

## Entregas

T5.1 se completó por partes: persistencia (a), notas REST (b), etapas y
oportunidades (c), tareas (d), actividades y línea de tiempo (e), plantillas (f)
y sincronización/cierre (g). Las vistas locales de notas de T4.4 no implican que
ya existiera una API de notas.

## Persistencia

La migración `202610200001_crm` añade `nota`, `tarea`, `oportunidad` y
`actividad`. Conserva `pipeline_etapa` y `plantilla_mensaje`, incluidos sus datos
iniciales de registro. Todas las relaciones de negocio y de actor usan
`(empresa_id, id)`; RLS está habilitado y forzado, incluso para el propietario.

Notas, tareas y oportunidades tienen baja lógica, versión automática y marcas
de campos para la sincronización posterior. Actividad es de solo agregado:
`nucleo_app` únicamente puede consultar y agregar; no actualizar ni eliminar.
No se conceden bajas físicas al rol API sobre ninguna de estas tablas. Los
índices comienzan por empresa e incluyen agenda, línea de tiempo y referencias.
Los importes se conservan como `NUMERIC(14,2)`; los contratos compartidos de
entidad existentes siguen siendo la fuente de verdad.

La migración incremental `202610200002_crm_indices_activos` completa los
índices parciales de notas, tareas y oportunidades vigentes, siguiendo el patrón
de las demás entidades con baja lógica. Se conserva la primera migración aplicada.

Aplicar y verificar, sin bases adicionales:

```text
pnpm db:migrate --test
pnpm db:migrate --dev
pnpm db:migrate --test
pnpm build
node --test --test-concurrency=1 scripts/crm-persistencia.integration.mjs
```

La prueba usa cuentas sintéticas y limpia únicamente sus empresas en
`nucleo_test`. Comprueba RLS sin contexto y entre dos empresas, claves cruzadas,
privilegios, restricciones, versiones, marcas y conservación de la siembra.
La persistencia se completó en T5.1a y las rutas/sync se describen arriba.
La interfaz avanzada y sus escrituras locales siguen en T5.2/T5.3.

## Notas de clientes

Las rutas usan `/api/v1/clientes/{cliente_id}/notas` (GET/POST) y
`/api/v1/clientes/{cliente_id}/notas/{id}` (GET/PATCH/DELETE). Exigen sesión,
`crm` y `clientes.ver`; escribir también `clientes.editar` y suscripción con
escritura. Dueño y vendedor pueden editar, Contador consulta y Caja no accede
al contenido. Se comprueban cliente vigente, alcance actual y pertenencia en
cada solicitud. Gratis conserva las notas básicas.

POST recibe `contenido`, `fijada` y, opcionalmente, `oportunidad_id`. El cliente
se toma de la ruta y el autor de la sesión. No se aceptan empresa, autor, ID,
versiones por campo ni fechas del cuerpo. PATCH permite esos mismos campos
editables y exige `version`; DELETE recibe solo `version`. La discrepancia
responde 409 `VERSION_CONFLICT`; la baja es lógica y conserva historia.

Asignar una oportunidad exige `crm_avanzado`, `crm.oportunidades` y una
oportunidad vigente del mismo cliente y empresa, dentro del alcance de ese
permiso. El permiso configurable de clientes no amplía oportunidades.
Después de bajar de plan se conservan las notas existentes: es posible editar
su texto o retirar el vínculo sin volver a usar funciones avanzadas.

La lista admite `q` literal sin acentos, `limit` de 1 a 50 (50 por omisión) y
cursor UUIDv7, con orden ascendente por ID. Devuelve `datos` y
`siguiente_cursor`; no incluye contenido de otros clientes ni marcas internas.
Todas las respuestas llevan `Cache-Control: no-store`.

Las escrituras mantienen usuario -> cupos -> cliente y revalidan sesión,
permisos, plan y padre después de esperar. La lectura mantiene el bloqueo
compartido del cliente hasta recuperar sus notas. Mutación y auditoría se
confirman juntas; la bitácora registra acción/identidad, sin el contenido.

```text
pnpm build
node --test --test-concurrency=1 scripts/notas.integration.mjs
```

OpenAPI documenta las cinco rutas y sus contratos Zod. La integración cubre
roles, dos empresas, padres cruzados, alcance, planes, versiones concurrentes,
validación, rollback de auditoría y cambios de estado durante la espera.
Las notas ya se publican por sync; su captura offline en la app se incorpora
en T5.3. La ficha existente de T4.4 continúa leyendo su base local.
