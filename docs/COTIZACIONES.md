# Cotizaciones

## Vistas conectadas

`/ventas` abre la entrada de ventas; `/ventas/cotizaciones` lista por páginas de
50, con búsqueda y estado. `/ventas/cotizaciones/nueva` crea un borrador y
`/ventas/cotizaciones/:id/editar` edita el propio. El detalle en
`/ventas/cotizaciones/:id` muestra las partidas y cifras oficiales; permite marcar
enviada, registrar aceptación o rechazo con confirmación y versión.

La captura permanece en memoria hasta guardar. Salir con cambios pide confirmar;
recargar el navegador usa su aviso de salida. Un conflicto conserva los campos
y exige confirmar la recarga. Una respuesta de guardado incierta bloquea repetir
la captura y pide revisar el documento. Estas pantallas requieren conexión para
consultar y guardar; la cola offline documental sigue pendiente en T6.1e.

El Contador consulta sin acciones de escritura. Caja no entra a cotizaciones.
Las rutas comprueban capacidades y permisos antes de descargar sus páginas;
la API vuelve a autorizarlos en cada operación. Cambiar cliente al editar
desvincula la oportunidad, con aviso en el formulario.

PDF, compartir, conversiones y vencimiento automático conservan sus tareas. La
vista sintética `/dev/ventas` solo existe en desarrollo y no escribe datos reales.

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
No se puede volver a borrador. El vencimiento automático queda en T6.1d2.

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
  cabeceras paginadas; q busca por folio.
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

Pendiente: T6.1d2 para vencimiento diario; conversiones con T6.3/T6.4 y lectura/push
en T6.1e. PDF y compartir siguen en T6.2; la interfaz conectada de este lote no
anuncia todavía captura sin red. T6.1 y T6.5 conservan estos entregables abiertos.

## Verificación del flujo conectado (T6.5m)

`pnpm test:cotizaciones:api` cubre borradores, snapshots, estados, auditoría,
RLS, roles y planes, folios y concurrencia con PostgreSQL real. La prueba de
estados también fuerza un fallo de auditoría y comprueba su reversión completa.

`pnpm e2e:cotizaciones --capturas` crea, edita, envía y acepta con cliente y
producto reales sintéticos, compara el importe con PostgreSQL y recorre lista y
búsqueda a 375x812, 768x1024 y 1280x800 en claro y oscuro. También prueba conflicto,
recarga confirmada, salida con cambios, roles, bloqueo de guardado sin red,
cursores, respuestas antiguas y pérdida de respuesta después de guardar. Axe
revisa formulario, editor, detalle y lista; las capturas están en `capturas/T6.5m/`.

La regresión unitaria del cliente REST cubre convertir el límite numérico al
texto que espera el esquema HTTP y entregar errores como promesas rechazadas,
para que una consulta inválida no interrumpa el montaje de Ionic. También impide
incorporar respuestas posteriores al cierre de sesión.
