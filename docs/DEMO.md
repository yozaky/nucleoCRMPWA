# Datos de demostración de Núcleo

## Cargar el negocio para tu cuenta

Prepara PostgreSQL local con `pnpm db:migrate` y `pnpm db:seed`. Cambia el
correo de la primera línea por el de la cuenta activa y verificada que usará los
datos en `nucleo_dev`. Repite el comando con otro correo para darle su propio
negocio de demostración.

```powershell
pnpm db:seed:demo --correo tu.cuenta@example.test
```

Si todavía no tienes una cuenta local, crea una con un correo de práctica.
Guarda la clave que aparece al terminar la primera carga.

```powershell
pnpm db:seed:demo --correo demo.nucleo@example.test --crear-cuenta
```

La consola muestra el correo destinatario antes de la carga y el identificador
del negocio al terminar. Si ese correo ya tiene una demostración, agrega la
ampliación reciente una sola vez y conserva los cambios hechos en ella. Los negocios, perfiles
y sesiones de la cuenta existente se conservan. La carga usa una transacción
en `nucleo_dev` y el plan Crece se asigna localmente al negocio ficticio.

## Recorrido de cinco minutos

1. Inicia sesión con el correo elegido y selecciona **Suministros Horizonte
   (demo)**. Abre **Resumen** y revisa ventas de este mes y del anterior, saldo
   vencido, cotizaciones abiertas, productos bajo mínimo y las tareas de hoy.
2. En **Clientes**, busca **Taller Faro**. Abre su ficha y revisa contactos,
   dirección, etiquetas, notas y actividad. En **Posibles ventas** puedes
   ver los artículos de la última cotización asociada y mover la oportunidad.
   En **Tareas** revisa la agenda.
3. En **Ventas**, sigue **COT-000001** hasta **PED-000001** y **NV-000001**.
   Abre el PDF y compara los artículos y el total. También hay una cotización
   abierta y un pedido con surtido pendiente para practicar.
4. En **Cobros**, revisa el abono de **Taller Brisa**, la nota vencida de
   **Taller Mirador** y el anticipo sin aplicar de **Taller Alameda**. Los
   recordatorios iniciales aparecen en la agenda del día de la carga y en la
   bandeja de avisos.
5. En **Inventario**, filtra los productos bajo el mínimo. Abre el historial
   de **Caja de cartón · modelo 1** y localiza la entrada inicial y la salida
   por venta. En **Ajustes** revisa **Equipo**, **Plan y uso**, la solicitud de
   privacidad de Taller Faro y la bitácora.

La carga completa deja 62 clientes, 92 productos y servicios, dos almacenes con
existencias, oportunidades, tareas, documentos de venta con distintos
estados, pagos, un anticipo y una cancelación con reversa de inventario.
Los teléfonos de ejemplo están en el rango reservado para ficción de
[NANPA](https://www.nanpa.com/numbering/555-line-numbers).

Una demo nueva recibe 83 artículos con foto y nueve con el fondo de prueba.
Las variantes comparten la foto de su artículo base. Ejecutar el mismo
comando sobre una demo anterior agrega las fotos una vez y conserva las que
ya tenga. [Origen de las fotos](../apps/api/assets/demo/README.md).

La carga incluye seis cotizaciones vinculadas a **Posibles ventas**. Si la demo
se creó antes de que existieran los vínculos, ejecuta de nuevo el comando para
asociar las cotizaciones originales que falten. Las relaciones que ya existen
se conservan. Usa **Cotizar productos** en cualquier oportunidad sin cotización
para elegir artículos con miniaturas y dejar el borrador vinculado.

La ampliación agrega 44 registros principales por negocio de práctica.
Incluye 12 clientes, 12 productos, 12 notas fechadas dentro de los últimos ocho
días y ocho tareas alrededor del día de ejecución. También incluye sus pagos y
movimientos de inventario. Busca **DEMO-REPARTO** en el catálogo para ver los
nuevos productos.

Para una instalación de producción, sigue el [procedimiento de Dokploy](../infra/README.md#cargar-la-demostración-desde-dokploy).

## Pruebas adicionales en la app

- **Importación**. Sube el [CSV de práctica](demo-clientes.csv) en la pantalla
  de importación de clientes para revisar y aplicar dos altas.
- **Archivos y exportación**. Genera el estado de cuenta en PDF de Taller
  Brisa o inicia una exportación desde el negocio de demostración.
- **Sin conexión**. Espera la sincronización inicial, pon el dispositivo
  sin conexión, edita una nota de cliente y vuelve a conectarte. Revisa
  el envío desde el centro de sincronización.

## Correr la prueba de integración

```powershell
pnpm db:migrate --test
pnpm db:seed --test
pnpm db:generate
pnpm --filter api build
node --test scripts/db-seed-demo.integration.mjs
```
