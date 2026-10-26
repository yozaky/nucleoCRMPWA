# Inventario

T7.4 cubre la API y el verificador; T7.5 añade las vistas y capturas de la app.
El libro existente de movimientos y la emisión/cancelación de ventas se conservan.
La emisión y el cobro sin conexión continúan en T7.6.

Los contratos REST usan UUIDv7, cantidades como texto decimal de tres posiciones,
importes de dos y paginación de 50. Existencias y kardex requieren almacén;
el cursor es por producto o movimiento respectivamente. Las entradas, salidas y
mermas reciben cantidad positiva; el servidor asigna el signo. Ajuste recibe el
conteo físico `cantidad_final`, incluido cero, y calcula la diferencia bajo bloqueo.
Cada comando exige motivo. El reverso solo recibe original y motivo, nunca una
cantidad arbitraria. Empresa, actor, fecha, referencias de venta y claves internas
no se aceptan del cuerpo. La respuesta pública omite claves de idempotencia y
permite retirar costos cuando falta `costos.ver`.

`pnpm e2e:inventario` compila y comprueba existencias, alertas, kardex, capturas,
conteos, reversos y PWA sin red. `pnpm e2e:inventario:compilada` reutiliza el build.
La prueba integral recorre entrada, nota de venta emitida que descuenta y conteo
físico, y contrasta cantidades y libro con PostgreSQL. Las capturas de revisión
viven en `docs/capturas/T7.5*/`. Consulta el alcance de cierre en
[REGRESION_INVENTARIO.md](REGRESION_INVENTARIO.md).

`GET /api/v1/inventario/existencias?almacen_id=...` consulta productos activos
que controlan inventario, incluso sin fila de existencia (cero). Admite `q` literal
sin distinguir acentos, `producto_id`, `cursor` y `limit`. No incluye costos.
Todos los roles con `inventario.ver` pueden consultar con capacidad inventario;
una suscripción vencida conserva consulta. Un almacén ajeno o inactivo da 404.

`GET /inventario/alertas` usa los mismos filtros y pagina después de seleccionar
existencias menores al mínimo o negativas. Sin fila equivale a cero. Igualar el
mínimo no genera alerta; un mínimo nulo no impide alertar una cantidad negativa.
No genera notificaciones ni cambia existencias.

`GET /inventario/movimientos` ofrece kardex por almacén y `producto_id` opcional,
cursor de movimiento, `desde`/`hasta` ISO y búsqueda literal en motivo. El orden
es el de registro en el libro (UUIDv7); conserva `ocurrio_en` como fecha del hecho.
`existencia_resultante` incluye toda la historia previa, aunque se filtre una fecha
o avance el cursor. No retira productos archivados de su historia. Solo dueño y
contador reciben `costo_unitario`; los demás ni siquiera reciben la propiedad.

`GET /inventario/movimientos/:id` devuelve un movimiento con ese mismo acumulado
histórico y proyección de costos, sin claves ni huellas. Exige consulta y capacidad
actuales, RLS y respuesta privada sin caché. Permite consultar la historia aunque
el producto o almacén se hayan archivado; el identificador no habilita capturas ni
reabre esos registros. Nuevos movimientos posteriores no cambian el acumulado
que se muestra para el original.

La identidad manual usa una clave `manual:` derivada de la cabecera y una huella
privada de comando, actor y captura normalizada. Conserva el conteo solicitado en
ajustes, aunque el delta dependa de la existencia vigente. El libro guarda la huella
en una columna privada opcional e inmutable; los movimientos de ventas existentes
conservan su identidad. Ninguna respuesta pública incorpora la huella.

`POST /inventario/entradas` exige `Idempotency-Key`, permiso `inventario.mover`,
capacidad vigente y escritura. Dueño y caja pueden registrar; solo quien tiene
`costos.ver` puede enviar un costo distinto de nulo. La cantidad debe ser positiva.
La captura se serializa con ventas, planes y otros movimientos; movimiento,
existencia y auditoría se confirman juntos. Repetir no vuelve a sumar ni auditar;
misma clave con otro cuerpo responde 409. Cada repetición revalida derechos actuales.

`POST /inventario/salidas` recibe cantidad positiva y guarda su contrario. Exige
motivo y la misma clave estable. No crea notas ni modifica dinero. Un movimiento
nuevo que deje cantidad negativa se rechaza si el negocio no lo permite, sin
conservar movimiento, existencia ni auditoría. Si se permite, aparece en alertas.

`POST /inventario/ajustes` recibe `cantidad_final` como conteo físico. Calcula el
delta contra la existencia dentro del bloqueo del libro. Cero es un conteo válido;
si ya coincide, responde 409 sin agregar un movimiento vacío. Una repetición de la
misma captura confirma su movimiento original y nunca vuelve a fijar la existencia
si hubo entradas posteriores. El delta y el resultado deben caber en NUMERIC(14,3).

`POST /inventario/mermas` registra un retiro por deterioro o pérdida con motivo
obligatorio. Comparte validación de cantidad y stock con salidas, pero conserva
tipo e identidad propios. Reutilizar una clave de salida para una merma da 409.

`POST /inventario/reversos` recibe `movimiento_id` y motivo. Dueño y caja con
`inventario.mover` pueden compensar un movimiento sin referencia de venta. Copia
producto, almacén y costo y asigna la cantidad contraria con `revierte_a`. Nunca
modifica el original; solo admite un reverso directo y respeta el bloqueo de
negativos. Repetir la clave confirma el mismo reverso. Las salidas y devoluciones
de una nota se corrigen por la cancelación de esa nota, para conservar dinero e historia.

La revisión nocturna usa la agenda técnica `nucleo_jobs.revision_inventario`, sin
nombres ni contactos, y la cola `inventario_verificar` (cinco reintentos). La tabla
`nucleo_jobs.diferencia_inventario` conserva evidencia deduplicada, con RLS forzada,
referencias compuestas y solo INSERT/SELECT para la aplicación. El disparador de
empresa programa altas y cambios de zona o estado; no concede lectura global de
tablas comerciales. Solo el migrador de nucleo_test retira evidencias sintéticas.

El verificador recorre lotes de cien productos, incluidos los archivados y los que
dejaron de controlar inventario. Fija empresa y comparte el bloqueo del libro con
ventas y movimientos. Contrasta cada almacén contra la suma NUMERIC completa;
detecta cantidad distinta, fila faltante, caché sin movimientos y baja lógica.
Guarda observado/esperado y auditoría de sistema sin nombres, contactos ni costos.
La misma diferencia se registra una vez, aun con trabajos concurrentes. Un fallo
de auditoría revierte su evidencia. No cambia cantidades, versiones ni movimientos.

`pnpm worker:api` incorpora el consumidor de inventario al proceso existente.
El despachador revisa hasta 50 marcas al arrancar y cada minuto. Publicación,
próxima fecha y auditoría se confirman juntas. Programa las próximas 03:00 locales,
incluidas jornadas de 23 o 25 horas; una empresa suspendida se difiere y reactivar
despierta su marca. No usa credenciales administrativas ni Redis.

El consumidor valida empresa/cursor, procesa como máximo diez lotes o un minuto
y publica continuación durable antes de terminar. Los reintentos deduplican la
evidencia. Los errores persistidos y logs son generales, sin consultas ni datos.

`pnpm test:inventario:api` compila y ejecuta la batería de inventario; si ya se
compiló, `pnpm test:inventario:api:compilada`. La corrida completa de PostgreSQL
de CI descubre también estas pruebas. Ver resultados y alcance en
[la regresión de inventario](REGRESION_INVENTARIO.md).

La consulta local de existencias une las copias autorizadas de productos, unidades,
almacenes y existencias. Solo incluye productos activos que controlan inventario.
Ordena y pagina por nombre o cantidad exacta, con cincuenta filas por página, y
busca nombre, SKU o código sin distinguir acentos. No publica costos.

Una fila ausente significa cero únicamente después de completar la descarga de
las cuatro entidades. Durante descargas parciales, ante bajas de existencias o
productos nuevos pendientes, conserva cantidad desconocida y pide actualizar.
Revalida usuario, empresa, membresía y capacidad antes de publicar cada lectura.
La observación de IndexedDB no crea movimientos ni operaciones en el outbox.
El formato de cantidades conserva milésimas y valores máximos sin pasar decimales
por `number`.

En `/inventario`, elige almacén, busca productos o cambia el orden de nombre y
existencia. La lista móvil usa desplazamiento virtual; en escritorio aparece una
tabla con cabecera fija y orden accesible. Cada página contiene hasta cincuenta
productos. “Actualizar existencias” solicita la sincronización existente; no
cambia cantidades por su cuenta. Sin conexión permite consultar y buscar las
copias descargadas. Los estados de descarga incompleta y error tienen una acción
para revisar la sincronización; una cantidad desconocida dice “Por actualizar”.

La opción “Alertas” filtra antes de paginar: muestra cantidades menores al mínimo
y cualquier existencia negativa, incluso si no hay mínimo definido. La igualdad
no dispara aviso. Cada fila explica el estado con texto; los negativos llevan
signo y color. El mínimo aparece en la tabla y las cantidades desconocidas siguen
avisando que falta actualizar; una lista incompleta nunca afirma que no hay alertas.

Toca el nombre del producto para abrir su kardex por almacén. Muestra cantidad del
movimiento y acumulado histórico por separado, motivo, fecha en la zona del negocio
y costo solo autorizado. La búsqueda recorre motivos en el servidor y mantiene el
acumulado anterior al filtro. Cada movimiento abre un detalle con motivo completo,
vínculo al original si es reverso y a la nota de venta cuando corresponde. Las
respuestas tardías se descartan al salir, navegar, perder red o cambiar acceso.
Las consultas recientes también se guardan para consultarlas sin conexión.

La captura manual conserva en el dispositivo una intención REST con clave y
comando estricto, ligada al contexto local. Una segunda pestaña recupera esa misma
intención. No se agrega al outbox ni cambia la existencia guardada. Un fallo de
almacenamiento impide preparar el envío; cerrar sesión elimina la intención.

`POST /inventario/comprobar` recibe `{ comando: { tipo, entrada } }` y la misma
cabecera `Idempotency-Key`. Solo consulta: serializa la lectura con el libro,
exige acceso vigente y devuelve el movimiento público de esa membresía junto con
`captura_coincide`. Si no existe responde 404; otra membresía no puede comprobar
esa clave. Permite confirmar con suscripción de solo lectura y sigue ocultando
costos según el permiso actual. No crea movimiento, existencia ni auditoría.

Una corrección conserva la clave. Si termina tarde una solicitud con la captura
anterior, el índice único impide duplicarla y la comprobación devuelve el registro
aceptado con `captura_coincide: false`. La interfaz debe mostrar ese resultado
para revisión, sin afirmar que aplicó el cuerpo corregido ni enviarlo con otra clave.

En “Registrar movimiento”, selecciona entrada, salida o merma, almacén y producto;
busca para encontrar artículos fuera de las primeras cincuenta coincidencias.
Captura cantidad positiva y motivo; el costo opcional solo aparece en entradas
con permiso. Los errores se explican al salir del campo y al registrar. La API
determina si se permite una salida con existencia negativa.

La pantalla persiste antes de enviar y comprueba antes y después de la escritura.
Si se pierde una respuesta, “Revisar captura pendiente” recupera el formulario tras
recargar. “Comprobar registro” solo consulta y funciona con acceso de lectura;
“Corregir captura” comprueba primero y conserva la clave. Sin red o al salir no
anuncia éxito ni retira la intención. Después de confirmar solicita sincronización
y ofrece el movimiento registrado; no altera manualmente la copia de existencia.

“Conteo físico” recibe la cantidad final contada, incluido cero y hasta tres
decimales. Muestra la existencia de la última sincronización como referencia y
aclara que no se captura la diferencia. El servidor calcula el movimiento bajo
bloqueo; la confirmación muestra ese delta oficial. El conteo usa la misma intención
estable y recuperación que las otras capturas, sin costo manual ni cambios locales
de existencia.

El kardex conserva las diez consultas más recientes (listas, filtros, páginas y
detalles), con respuesta y acumulado exactos del servidor. Sin red muestra la fecha
guardada y advierte que puede faltar actividad reciente. Una consulta que nunca se
descargó pide conexión; no se transforma en lista vacía ni recalcula el libro. Las
existencias descargadas sí permiten buscar en todo el catálogo local sin red.

Cada copia está ligada al contexto y a la huella de derechos. Un cambio de permisos
retira físicamente la historia y bloquea escrituras tardías de la huella anterior.
Perder `costos.ver` retira también el costo de la intención pendiente, conservando
su clave; una confirmación posterior puede indicar que se aceptó la captura anterior.
Cerrar sesión borra las copias; otra cuenta no puede reutilizarlas. La PWA puede
recargar y mostrar una captura incierta sin red, pero solo comprueba o envía con
conexión y autorización actuales. No se crean movimientos de inventario en el outbox.

En el detalle del kardex, “Preparar reverso” abre una captura ligada al original.
Muestra producto, almacén, motivo y cantidad contraria, pide motivo y después una
confirmación explícita con “Registrar reverso”. No prepara ni envía antes de esa
confirmación. El original permanece inmutable; el nuevo registro enlaza a él y
conserva recuperación con la misma clave. Dueño y almacén pueden hacerlo con
permiso vigente. Los movimientos de venta indican revisar la nota y no ofrecen
reverso manual; una ruta directa al formulario mantiene ese bloqueo.
