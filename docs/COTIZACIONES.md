# Cotizaciones

## Vistas conectadas

`/ventas` abre la entrada de ventas; `/ventas/cotizaciones` lista por páginas de
50, con búsqueda y estado. `/ventas/cotizaciones/nueva` crea un borrador y
`/ventas/cotizaciones/:id/editar` edita el propio. El detalle en
`/ventas/cotizaciones/:id` muestra las partidas y cifras oficiales; permite marcar
enviada, registrar aceptación o rechazo con confirmación y versión.

Antes de guardar, la captura permanece en el formulario. Salir con cambios pide
confirmar; recargar usa el aviso del navegador. Guardar confirma el documento y su
operación en IndexedDB dentro de una sola transacción, antes de navegar. La lista
y el detalle leen esa copia con filtros y cursores locales, también sin conexión.
Un fallo del almacén conserva los campos y revierte documento y cola por completo.

El borrador tiene UUID estable, folio Borrador local y etiqueta Pendiente de enviar.
Al reconectar, la API reautoriza, recalcula y asigna el folio oficial al mismo
documento. Editar añade una operación completa encadenada, sin cambiar un envío
que ya esté en curso. Una respuesta perdida reenvía la misma operación sin duplicar.
Los conflictos conservan copia oficial y propuesta en Pendientes por revisar.

El Contador consulta sin acciones de escritura. Caja no entra a cotizaciones.
Las rutas comprueban capacidades y permisos antes de descargar sus páginas;
la API vuelve a autorizarlos en cada operación. Cambiar cliente al editar
desvincula la oportunidad, con aviso en el formulario.

PDF, compartir, conversiones y vencimiento automático están integrados. Enviar,
aceptar, rechazar y convertir requieren conexión y una copia oficial sin pendientes.
El PDF del borrador persistido puede generarse tras reabrir la PWA sin red cuando
sus recursos ya están preparados. Se identifica como copia local, omite el folio
oficial, costos y notas internas, y comprueba empresa y cliente antes de entregarse.
La vista sintética `/dev/ventas` solo existe en desarrollo y no escribe datos reales.
El botón directo de WhatsApp del detalle queda pendiente en T6.5o.

Las consultas de lista y detalle incluyen `cliente_nombre`, obtenido dentro del
alcance y la transacción de la empresa. `q` busca folio o nombre de cliente; los
filtros de cliente visible y vendedor se mantienen antes de buscar. La lista usa
cursores por id (máximo 50); la interfaz ordena únicamente la página mostrada.

Estados REST disponibles (T6.1d1): `POST /cotizaciones/:id/enviar`, `/aceptar`
y `/rechazar` reciben exclusivamente `{ "version": 1 }` y devuelven el detalle.
Enviar marca el borrador como enviado; la persona comparte el documento por su
cuenta. No envía correo ni WhatsApp. Solo su autor puede enviarlo; aceptar o
rechazar exige una cotización enviada dentro del alcance autorizado. Se rechaza
una vigencia anterior al día actual en la zona horaria de la empresa. La versión,
el estado, la actividad automática y la auditoría se actualizan en una transacción.
No se puede volver a borrador. El worker revisa cada empresa en su fecha local y
vence enviadas cuya vigencia terminó; actividad y auditoría conservan actor automático.

El orden solicitado el 21 oct 2026 está en PROGRESO.md. Las vistas de cotizaciones
se presentan antes de integrarse; T6.5m incorpora la nueva regresión y capturas.

T6.1 conserva `serie_folio`, creada y sembrada en el registro. Se divide en
persistencia, asignación transaccional de folios, borradores REST, estados/trabajo
de vencimiento y sincronización. El cierre principal requiere todas las partes.

Cotización y partidas tienen RLS forzado, índices por empresa y relaciones
compuestas. La API no elimina físicamente sus filas. Las partidas conservan
descripción, unidad, precio, tasa y condición exenta como copias históricas.
El impuesto admite filas globales o de la misma empresa mediante un trigger.

Importes usan numeric(14,2), cantidades numeric(14,3), tasas numeric(6,4).
El porcentaje de descuento usa numeric(7,4) para admitir 100.0000; es porcentaje
y no la tasa fraccional de IVA. Las restricciones rechazan valores no finitos,
cantidades no positivas y totales inconsistentes. El documento enviado protege
sus datos históricos y sus partidas también desde PostgreSQL.

Verificar persistencia: migrar ambas bases con `pnpm db:migrate` y
`pnpm db:migrate --test`, compilar y ejecutar
`node scripts/cotizaciones-persistencia.integration.mjs`.

`FoliosService.siguiente(tipo)` usa únicamente la empresa del contexto y su serie
canónica ya registrada (COT, PED, NV o REC). Actualiza con `UPDATE ... RETURNING`
en la transacción del documento; un error posterior revierte también el contador.
No crea series ausentes ni reinicia series retiradas o agotadas. Las pruebas de
`node scripts/folios.integration.mjs` cubren veinte transacciones simultáneas,
aislamiento por empresa/tipo, rollback y agotamiento sin pérdida de precisión.

## Borradores REST

- `GET /api/v1/cotizaciones?limit=50&cursor=...&estado=borrador&cliente_id=...&q=...`:
  cabeceras paginadas; q busca por folio o nombre del cliente autorizado.
- `GET /api/v1/cotizaciones/{id}`: cabecera y partidas activas, con lectura
  consistente dentro de la transacción empresarial.
- `POST /api/v1/cotizaciones`: crea un borrador, asigna folio y calcula importes.
- `PATCH /api/v1/cotizaciones/{id}`: exige version; únicamente quien creó el
  borrador puede editarlo. Una versión anterior responde VERSION_CONFLICT.

Consultar exige ventas.ver, clientes.ver y capacidad ventas. Guardar exige además
ventas.cotizar y suscripción en escritura; se vuelven a comprobar después de
esperar el bloqueo empresarial. Vendedor conserva alcance propio del documento
y del cliente. Contador consulta, Caja no accede a cotizaciones y Gratis no tiene
ventas. Un cliente bloqueado, anonimizado o fuera del alcance no se revela.

Los identificadores, estado, folio, empresa y totales no se reciben en el cuerpo.
Las partidas llevan orden único y un máximo de 100. Cantidad, precio, descuento
y tasa viajan como texto decimal. El precio y la condición de IVA son los elegidos
al cotizar; con producto, nombre y unidad se toman del catálogo autorizado del
servidor. Si se selecciona impuesto, tasa y condición exenta deben corresponder
al catálogo. Exento se guarda de manera explícita junto a la tasa cero.

Cambiar el catálogo no modifica partidas anteriores. Reemplazar partidas de un
borrador conserva las anteriores con baja lógica, calcula las nuevas y aumenta la
versión del documento en la misma transacción. Un fallo, incluida la auditoría o
serialización, revierte también el folio. Toda respuesta es privada y no-store.

Después de compilar, `node scripts/cotizaciones.integration.mjs` prueba los cuatro
tratamientos de IVA con centavos, permisos, capacidad, aislamiento, versiones,
datos históricos, veinte altas HTTP simultáneas y reversión completa por error.

## Sincronización y acceso local

`cotizacion.crear` y `cotizacion.actualizar` viajan por `/sync/push` como
`datos: { captura: ... }`. Crear usa base_version null; editar, la versión oficial
conocida. No se envían folios, estados, importes calculados ni identidad en la captura.
Bootstrap y pull entregan una copia atómica con cabecera, partidas y nombre del cliente.
Incluyen documentos abiertos y noventa días de cerrados dentro del alcance autorizado.
Reasignaciones, bajas y bloqueos retiran las copias que dejan de ser accesibles.

Cada captura se limita a 128 KiB de JSON UTF-8, con hasta cien partidas; los lotes
se acotan a 200 KiB y cincuenta operaciones. Se esperan las confirmaciones del
cliente y de la oportunidad creados localmente antes de enviar su cotización.
Solo los fallos transitorios admiten reintento, tras revalidar derechos y referencias.
Los conflictos y rechazos conservan la propuesta para revisión, sin sobrescribirla.

El acceso local restaurado permite consultar y capturar cotizaciones durante un
máximo de treinta días desde su comprobación. La escritura HTTP continúa bloqueada
hasta autenticar la misma identidad. Un cambio de acceso limpia la vista; una
actualización normal de sync mantiene la copia validada hasta recibir la nueva.

## Verificación del flujo conectado (T6.5m)

`pnpm test:cotizaciones:api` cubre borradores, snapshots, estados, auditoría,
RLS, roles y planes, folios y concurrencia con PostgreSQL real. La prueba de
estados también fuerza un fallo de auditoría y comprueba su reversión completa.

`pnpm e2e:cotizaciones` crea, edita, envía y acepta con cliente y
producto reales sintéticos, compara el importe con PostgreSQL y recorre lista y
búsqueda a 375x812, 768x1024 y 1280x800 en claro y oscuro. También prueba conflicto,
salida confirmada, roles, guardado local sin red, cursores, filtros sin solicitudes
REST y pérdida de respuesta de sync. Axe revisa formulario, editor, detalle y lista.
Las capturas de la presentación anterior se conservan en `capturas/T6.5m/`.

`pnpm e2e:cotizaciones:sinred` cubre creación, PDF, reinicio, edición del borrador
persistido, reconexión y conversión a pedido o nota con PWA real. Inyecta además
un fallo del almacén, comprueba rollback completo y recuperación sin recapturar.
Después de compilar, `node scripts/cotizaciones-offline.e2e.mjs --capturas` genera
las seis vistas en claro/oscuro de T6.5n11a y T6.5n11b. CI ejecuta ambos recorridos.

La regresión unitaria del cliente REST cubre convertir el límite numérico al
texto que espera el esquema HTTP y entregar errores como promesas rechazadas,
para que una consulta inválida no interrumpa el montaje de Ionic. También impide
incorporar respuestas posteriores al cierre de sesión.
