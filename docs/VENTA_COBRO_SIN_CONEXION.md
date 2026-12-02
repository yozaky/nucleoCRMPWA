# Venta y cobro sin conexión

T7.6a-o conecta los borradores de notas y los pagos con la cola persistente del
dispositivo. El servidor confirma los folios, el dinero y las existencias al
sincronizar. Los recibos locales no confirman que un pago ya esté aplicado.

## Preparación

Inicia sesión con internet y deja terminar la sincronización antes de salir.
Necesitas los clientes, productos y notas descargados, el catálogo de métodos de
pago guardado y derechos locales de escritura. La capacidad requerida es `ventas`.
Emitir exige permiso de ventas; cobrar exige además los permisos de consulta de
clientes, ventas y cobranza y el permiso de cobro. Contador conserva solo consulta.
El servidor vuelve a comprobar plan, permisos y alcance al recibir cada operación.

La PWA prepara **Cobros**, los estados de cuenta, el historial, el formulario y
el detalle del recibo al conectarte con permiso de consulta. Deja terminar una
sincronización tras instalar o actualizar la app para guardar el primer corte.
Luego puedes abrir Cobros por primera vez sin internet, buscar un cliente,
consultar sus notas vencidas y abrir su estado de cuenta. Las fechas filtran el
historial guardado sin cambiar el saldo del corte. Se conservan las notas con
saldo, los cobros sin aplicar y los movimientos recientes que se hayan
sincronizado. La cobertura depende de los permisos y clientes descargados.

Al recuperar la conexión, la pantalla abierta consulta el saldo vigente y vuelve
a cargar si la sincronización aplica cambios. Los importes de capturas pendientes
se incorporan cuando el servidor los confirma. El PDF del estado de cuenta y
**Cobros de hoy** requieren conexión.

## Emitir y cobrar

1. En Ventas, crea o abre tu borrador y guarda sus partidas. Puede conservar el
   título **Borrador local** mientras todavía no tiene folio oficial.
2. Toca **Emitir nota de venta** y confirma. La vista muestra **Emisión pendiente
   de enviar** y bloquea editar ese borrador. El saldo y el stock siguen pendientes
   de confirmación del servidor.
3. Desde la nota, toca **Registrar pago**. También puedes abrirlo desde Cobranza
   y elegir un cliente descargado. Captura monto, fecha, método y referencia;
   distribuye el abono entre las notas o usa la sugerencia de aplicación.
4. Guarda. Se conservan juntos la captura y su operación de envío. Si falla el
   almacenamiento, los campos permanecen y puedes volver a guardar.
5. El detalle muestra **Recibo local**, **Captura local** y **Pendiente de enviar**.
   Las aplicaciones e importes por confirmar no cambian el estado de cuenta oficial.
6. Al recuperar internet, mantén la app abierta y sincroniza. La cola envía primero
   los registros necesarios, después la emisión y finalmente el pago. Los detalles
   adoptan el folio y los saldos oficiales sin crear otro documento.

Una nota con emisión pendiente puede recibir una captura de abono dependiente.
Las capturas anteriores reservan su importe para no ofrecerlo otra vez como
disponible en el dispositivo. El servidor recalcula todo con los saldos actuales.
La recarga de la PWA conserva los comandos guardados y sus identidades.

## Pendientes por revisar

Abre **Sincronización** o el enlace **Revisar cambios pendientes** del recibo.
Se conservan la propuesta y el motivo del rechazo o conflicto. Si una emisión
falla por existencias, el abono dependiente no se envía y también pide revisión.
Un cambio de cliente del borrador en otro dispositivo se presenta como conflicto.

**Volver a intentar** solo aparece para errores transitorios y conserva el mismo
comando. Los rechazos definitivos y conflictos no se reenvían automáticamente ni
se sobrescriben desde esta bandeja. Revisa el documento y los saldos oficiales
antes de hacer otra captura. Esta entrega no incorpora edición ni descarte de
comandos de dinero rechazados.

## Operaciones que requieren conexión

La captura en línea conserva su intención REST y clave de idempotencia. Si su
respuesta fue incierta, la app recupera y comprueba ese mismo intento al volver
a conectar; no lo transforma en un pago nuevo de la cola sin red.

Cancelar notas o pagos, subir o descargar comprobantes y consultar el resumen
de cobranza y los estados de cuenta requieren conexión. Los recibos pendientes
no ofrecen cancelación ni descarga de adjunto oficial. Los movimientos manuales
de inventario conservan su intención REST y requieren conexión.

Para resolver un pendiente, sincroniza y revisa el estado oficial. Cerrar sesión
borra los datos del dispositivo, incluidos los intentos locales. Una pérdida de
acceso retira las lecturas según los derechos actuales; no convierte una captura
en un pago válido.

## Persistencia y protocolo

No hay migraciones nuevas. Se reutilizan las tablas de lectura, `meta` y `outbox`
de Dexie. El pago local tiene UUID estable y `version_servidor: null`; una copia
oficial reemplaza esa proyección después del acuse validado. Las aplicaciones
usan los cálculos decimales compartidos, sin adelantar el saldo del cliente.

`nota_venta.emitir` contiene `base_version` y `datos: {}`; no recibe importes.
`pago.registrar` conserva captura e identidad. Las referencias locales ordenan
cliente, creación y edición de nota, emisión y pago. Un rechazo de un padre
bloquea el dependiente. Los reintentos conservan `op_id`, `entidad_id` y contenido.
El servidor usa huellas privadas y claves internas estables para evitar efectos
duplicados, incluso si la respuesta se perdió o llega otro `op_id`.

## Verificación

```text
pnpm build
pnpm test
pnpm test:dinero:api:compilada
pnpm e2e:dinero:compilada
pnpm e2e:pagos:compilada
pnpm e2e:notas-venta:sinred:compilada
pnpm e2e:inventario:compilada
pnpm lint
pnpm typecheck
pnpm check:emoji
```

Las variantes `pnpm test:dinero:api` y `pnpm e2e:dinero` incluyen el build. No
recompiles ni ejecutes typecheck mientras corren las pruebas que usan `dist` o
sirven `www`. Todas las cuentas y operaciones de prueba son sintéticas en
`nucleo_test`; no se contacta a personas ni servicios de mensajería.

Después del build, `node scripts/dinero-conflicto-cliente.e2e.mjs --capturas`
regenera las seis vistas de revisión de T7.6n. Los otros estados y los resultados
completos están en [la regresión](REGRESION_DINERO_SIN_CONEXION.md).
