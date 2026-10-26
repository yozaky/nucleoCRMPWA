# Regresión de venta y cobro sin conexión

Fecha: 26 oct 2026. Sesión 61, T7.6n. Verificación local aprobada.

## Alcance

La emisión reutiliza la transacción de ventas e inventario y conserva su versión
e identidad. Un savepoint evita salidas parciales al registrar un rechazo de
negocio. La cola local ordena cliente, borrador, edición, emisión y pago; el
servidor conserva la autoridad de folios, saldos y existencias.

La captura de pagos conserva recibo y operación juntos, reserva los abonos
pendientes y bloquea otra captura si existe un intento REST incierto. Lista y
detalle distinguen la captura local del recibo confirmado. Los derechos guardados
permiten capturar; el servidor vuelve a comprobar los derechos al recibirla.

El flujo PWA crea una venta de 156.60 y un abono de 56.60 sin red. Después pierde
respuestas de emisión y pago, recarga y reconecta: conserva una nota, un pago,
una aplicación y una salida de inventario de -1.500. El saldo final de la nota y
del cliente es 100.00. Se comprueba en ambos temas y se observan las repeticiones
en el proxy real de pruebas, con las mismas identidades.

La falta de stock deja la emisión en Pendientes por revisar y bloquea el pago
dependiente. No produce salidas, cobros ni saldo. Los rechazos definitivos no se
reenvían; los errores transitorios conservan el mismo comando al reintentar.

## Resultados

| Verificación            | Resultado                                                  |
| ----------------------- | ---------------------------------------------------------- |
| Build del monorepo      | Aprobado; transferencia inicial estimada de 186.81 kB      |
| Pruebas generales       | 2447 aprobadas: 1073 shared, 931 app, 419 API y 24 scripts |
| PostgreSQL seleccionado | 283 aprobadas, sin omisiones ni fallos                     |
| E2E de dinero           | 7 aprobados                                                |
| E2E de cobranza         | 28 aprobados                                               |
| E2E de inventario       | 24 aprobados                                               |
| E2E de notas            | 18 aprobados                                               |

Los cuatro lotes E2E suman 77 casos aprobados, sin fallos ni omisiones.

La corrida general inicial aprobó 2446 casos. La revisión agregó un caso que
reprodujo un conflicto de emisión mal interpretado como error de conexión al
cambiar el cliente del borrador en otro dispositivo. Se corrigió el adaptador
para aceptar la copia autorizada del conflicto, conservando los controles de
identidad y empresa. Después pasaron las 931 pruebas de la app, incluido ese caso.

El E2E del conflicto cambia el cliente entre la confirmación del borrador y su
emisión: comprueba el aviso, la ausencia de reintento automático y cero pagos.
Se revisaron seis capturas de esa pantalla en los tres tamaños y ambos temas.

La prueba de comprobantes ahora confirma el 404 de descarga y acepta el aviso
de la página cuando el pull ya retiró el recibo del cliente eliminado. Antes
exigía que siguiera montado el componente del adjunto, aunque el retiro local
por privacidad ya hubiera terminado. No se cambió esa protección.

Las pruebas anteriores de notas reconocen ahora la acción de emitir sin red.
El detalle usa el mismo verificador de accesibilidad que cobranza: desplaza a
la vista los controles que axe encontró parcialmente fuera del área visible
y vuelve a analizarlos con las mismas reglas, sin omitir `target-size`.
La comprobación de avisos espera la actualización local mediante una aserción
de Playwright; terminar las peticiones HTTP no implica terminar la escritura Dexie.

## Comandos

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

`pnpm test:dinero:api` y `pnpm e2e:dinero` incluyen la compilación. La selección
PostgreSQL cubre emisión, notas, pagos, saldos, inventario, sync, aislamiento,
permisos y suscripción. No representa una corrida completa de todas las
integraciones del repositorio. Solo usa datos sintéticos en nucleo_test.

La CI descubre las integraciones nuevas y ejecuta la suite E2E de dinero después
del build. Las capturas revisadas de las vistas están en `docs/capturas/T7.6i/`,
`T7.6j/`, `T7.6k/`, `T7.6l/` y `T7.6n/`, con los tres tamaños y ambos temas.
Incluyen axe y estados de captura, error de almacenamiento, pendientes, rechazo
y conflicto de cliente.

No se agregaron dependencias ni migraciones PostgreSQL. No hubo push, publicación
ni despliegue.
