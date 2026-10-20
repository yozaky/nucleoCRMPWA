# Importación de clientes y productos

T4.3 está completa: persistencia, lectura y mapeo, carga autenticada, worker,
reporte, vista previa, aplicación por lotes y plantillas CSV descargables.
El asistente visual T4.6 también está completo: archivo, mapeo/revisión y aplicación.

## Asistente: archivo y plantillas (T4.6a)

/importar aparece en Más y lateral con importar.ejecutar, importar_excel y modo
escritura. Elige clientes/productos y CSV/xlsx de hasta 5 MiB; valida tamaño/extensión
en el dispositivo y contenido real en el servidor. La plantilla CSV se descarga
autenticada, con campos permitidos por el plan y costos.ver. No tiene enlaces públicos.

POST /importaciones/columnas recibe tipo y archivo para inspección efímera. Reutiliza
LectorImportacion y sus límites/controles de CSV y xlsx; devuelve solo formato,
encabezados y cantidad de filas, sin valores, archivo guardado, importación ni trabajo.
Exige también los permisos del dominio y control de frecuencia. La decisión y el costo
de transferir otra vez al guardar con mapeo están en DECISIONES.md. Se conservan los
contratos de T4.3: el archivo definitivo se carga solo con un mapeo válido y el worker
valida sus datos. Los siguientes pasos visuales se incorporan en T4.6b/c.

ApiClient conserva sesión y versión. El cliente revalida identidad y derechos antes
y después de transferir; bloquea sin red y según modo ahorro. No guarda archivos,
muestras ni importaciones en IndexedDB/outbox. Selección y encabezados solo viven en
memoria. `pnpm e2e:importaciones --capturas` usa API/PostgreSQL reales: CSV y xlsx,
plantilla sin fiscales de un plan Inicio, formato falso, red, no persistencia y acceso
denegado con Gratis; seis capturas en docs/capturas/T4.6a y axe.

## Asistente: mapeo y revisión (T4.6b)

Tras inspeccionar se asigna cada encabezado a un campo o se omite. La sugerencia
reconoce nombres canónicos y etiquetas, sin acentos; no asigna dos veces un destino.
Son obligatorios Nombre y, para productos, Precio de venta. Los campos fiscales y
costo solo aparecen con derechos vigentes. Los contratos compartidos vuelven a
comprobar el mapeo antes de cargar; la API conserva la autoridad. Cambiar archivo
reinicia el mapeo, y salir sin enviar pide descartar el archivo seleccionado.

Validar archivo envía el original con mapeo a POST /importaciones. La respuesta
cargada aún no es validada ni aplicada. El identificador se conserva en ?id= para
reabrir o recargar la revisión sin volver a subir. Se liberan archivo y encabezados
del dispositivo después de confirmar. Actualizar revisión es explícito; no hay
polling de la app. Los estados del trabajo distinguen pendiente/procesando/fallido
y los conteos distinguen filas de mensajes de error.

El reporte usa páginas de diez errores (API admite hasta 50); avanzar o volver solo
cambia el cursor al obtener una respuesta válida. La muestra usa hasta veinte filas,
con datos desplegables y avisos de recorte. Filas inválidas no muestran valores
originales. Todo se consulta por ApiClient con contexto/identidad y derechos revisados
antes y después. Modo ahorro limita archivos; permite los reportes JSON. Una URL con
identificador inválido muestra un mensaje directo, sin detalles del validador.

`pnpm e2e:importaciones:revision --capturas` usa autenticación, API, PostgreSQL,
almacenamiento temporal y consumidor pg-boss reales. Mapea, bloquea duplicados,
valida 14 filas con tres válidas/once erróneas, pagina errores, oculta originales y
reabre por URL sin crear clientes. Seis tamaños/temas, axe y doce capturas en T4.6b.
Desde T4.6c se puede continuar a Aplicar; consultar la revisión no agrega registros.

## Asistente: aplicación y resultado (T4.6c)

T4.6 está completa. Continuar a aplicación solo está disponible con filas válidas,
estado validada, conexión y permisos vigentes. La confirmación muestra cuántos
registros se agregarán y cuántas filas se omitirán; el botón dice Aplicar importación.
Usa la versión del reporte revisado y POST /importaciones/:id/aplicar existente.
La API revalida filas/referencias, cuota y permisos; aplica en transacción y repetir
el mismo identificador devuelve el resultado aplicado sin volver a crear registros.

Mientras aplica se bloquea salir y no se generan comandos locales. Ante conflicto,
cuota o resultado incierto, se exige actualizar la revisión antes de volver a aplicar.
Una respuesta perdida se resuelve leyendo el estado oficial; no se declara éxito
por enviar el POST. La respuesta aplicada conserva conteos oficiales y solicita sync,
incluso al recuperar por reporte. Ver clientes/Ver productos abre la lista local.
Una recarga mantiene resultado y errores sin volver a subir ni aplicar el archivo.

`pnpm e2e:importaciones:real --capturas` recorre CSV de 200 filas con 10 errores en los seis
tamaños/temas. Comprueba confirmación/cancelación, red, 190 clientes con origen
importacion sin nombres duplicados, petición repetida, respuesta perdida, cuota de 189
rechazada sin filas creadas y ajuste a 190 aplicado, recarga y consulta local. Otros
casos deniegan Vendedor/Caja/Contador, bloquean cero filas válidas e importan un
producto de 0.01 conservando SKU 00001. API, pg-boss, PostgreSQL y disco temporal reales;
seis capturas y axe en docs/capturas/T4.6c. Los flujos específicos de archivo y revisión
siguen disponibles y en CI. No se añadieron parsers, dependencias o migraciones.

La tabla importacion referencia un archivo y una membresía de la misma empresa.
Conserva tipo, estado, conteos y mapeo de cabecera a campo. importacion_error
guarda fila, campo opcional y mensaje. Todas las filas llevan empresa_id, RLS
forzada y versión oficial; el rol de la API no puede borrar físicamente.

Los estados son cargada, validada, aplicada y fallida. Los contadores nunca
exceden total_filas; validada/aplicada exigen que filas_ok + filas_error sea igual
al total. Una fila puede tener varios mensajes, pero cuenta una sola vez como
errónea. La fila se identifica por su posición en el archivo, incluyendo cabecera.
No se guardan filas originales ni datos personales dentro del texto del error.

El archivo original se conserva mientras una importación lo referencia, aun si
alguna fila se retiró lógicamente. La limpieza de objetos huérfanos considera esa
relación. Los errores y el mapeo se consultarán siempre dentro de una transacción
con empresa fijada desde sesión o trabajo autorizado, nunca desde el cuerpo HTTP.

Para verificar la estructura: pnpm db:migrate --test, pnpm db:validate y, tras
pnpm build, node --test --test-concurrency=1 scripts/db.integration.mjs
scripts/archivos-mantenimiento.integration.mjs. Las pruebas crean datos sintéticos
en nucleo_test y cubren RLS, referencias ajenas, conteos, versiones y conservación.

## Lectura y validación (T4.3b)

LectorImportacion y ProcesadorImportacion trabajan sobre Buffer. No escriben en
la base ni en disco. Admiten CSV UTF-8 (con o sin BOM) con coma, punto y coma o
tabulador y libros xlsx con una sola hoja visible. La cabecera debe estar en la
primera fila y no repetirse. Los archivos con cabeceras ambiguas se rechazan.
No se admiten xls, xlsm, PDF ni archivos con UTF-8 inválido.

Límites: 5 MiB de archivo, 10,000 filas, 50 columnas, 200 caracteres por cabecera
y 10,000 por celda. El preflight de xlsx recorre el ZIP con tamaños comprobados:
256 entradas, 8 MiB por entrada y 25 MiB total. No extrae archivos. Duplicados,
cifrado, macros, objetos incrustados, vínculos externos de libro y definiciones
XML no se admiten. Fórmulas, fechas, hipervínculos, texto complejo y celdas
ocultas o combinadas se reportan como datos no admitidos, sin evaluar su contenido.

El mapeo tiene dirección cabecera a campo. Un campo solo se asigna una vez.
Por ejemplo, para clientes: {"Nombre":"nombre","Correo":"correo"}; productos
requiere también precio_venta. Campos no mapeados se ignoran, salvo celdas Excel
de tipo no admitido. No se permite mapear empresa_id, origen, saldo_cache, versión
ni actores. Las filas cortas o largas se reportan sin descartar las demás.

Clientes usa por omisión tipo persona, ciclo cliente, cero días de crédito y
acepta_contacto verdadero. Las celdas vacías conservan las opciones por omisión
o quedan ausentes. Booleanos: si/sí/true/1 y no/false/0. Teléfono y WhatsApp se
normalizan con shared; CP, RFC, códigos y teléfonos de Excel deben ser texto.
El origen importacion lo asignará exclusivamente el servidor al aplicar.

Productos usa tipo producto, IVA no incluido, sin control de inventario y activo.
Unidad por omisión H87 e impuesto iva_16; se pueden mapear unidad_clave e
impuesto_clave. El caller debe suministrar catálogos vigentes de la empresa;
el parser no los acepta del archivo ni consulta otra empresa. Una clave ausente
o ambigua genera error. Categoria_id y responsable_id, si se incluyen, requieren
la validación de pertenencia posterior en c/d.

Importes: texto decimal con punto, sin signo, separadores de miles ni moneda, y
hasta dos decimales; cantidades hasta tres. No hay cálculo con number ni redondeo.
Las celdas numéricas de xlsx se convierten a texto antes de validar. Si ya tienen
precisión incompatible, se rechazan; los códigos numéricos requieren corregir
la celda a texto en el archivo original para conservar su forma exacta.

El resultado incluye conteos, filas válidas, errores por campo y muestra de hasta
20 filas. Las erróneas tienen datos nulos; el mensaje no copia valores ni errores
internos de las bibliotecas. Filas vacías se omiten, pero conservan posición:
en CSV es el ordinal de registro (un salto dentro de comillas sigue en el mismo
registro) y en xlsx es el número de fila de la hoja. La cabecera ocupa la fila 1.

plantillaImportacion genera plantillas sintéticas con BOM y protección de fórmulas,
listas para validar con su mapeo. La descarga y la aplicación siguen pendientes.
Para probar esta parte: pnpm test y, después de pnpm build,
node --test scripts/importaciones-lectura.integration.mjs. La prueba compilada
usa la detección real de file-type y 200 filas con diez errores tanto CSV como xlsx.
No sustituye la prueba de aplicación y límites del plan pendiente en T4.3d.

Documentación oficial consultada: [Papa Parse](https://www.papaparse.com/docs),
[ExcelJS](https://github.com/exceljs/exceljs#reading-xlsx) y
[yauzl](https://github.com/thejoshwolfe/yauzl#readme).

## Carga y consulta autenticadas (T4.3c1)

`POST /api/v1/importaciones` recibe multipart/form-data con exactamente un archivo
en `archivo` y dos campos de texto: `tipo` (clientes o productos) y `mapeo_columnas`
(objeto JSON de cabecera a campo, hasta 32 KiB). Por ejemplo, tipo clientes y
mapeo `{"Nombre":"nombre","Correo":"correo"}`. No se aceptan empresa, autores,
archivo_id, catálogos ni campos adicionales. La sesión selecciona la empresa.

Solo admite CSV UTF-8 y xlsx según su contenido real; ignora nombre y MIME
declarados. El mismo lector acotado de T4.3b comprueba tamaño, estructura,
cabeceras y que el mapeo corresponda al archivo. Esta lectura no valida ni aplica
las filas de negocio. El servidor guarda nombre fijo importacion.csv/xlsx y una
clave privada nueva; no conserva el nombre que envió el dispositivo.

La carga requiere importar.ejecutar, importar_excel, suscripción de escritura y
los permisos del dominio: clientes.ver/editar o inventario.ver/mover. Clientes
requiere crm; productos sigue la disponibilidad del catálogo (crm, ventas o
inventario). Mapear costo requiere costos.ver. Mapear rfc, regimen_fiscal,
cp_fiscal, uso_cfdi_defecto o clave_prod_serv_sat requiere datos_cfdi, incluso
si alguna celda viene vacía. Retira esas columnas del mapeo si no se usarán.

El máximo es 5 MiB exactos por archivo y 12 cargas por minuto por IP/manejador,
además del límite por usuario existente. La cuota archivos_mb se cuenta con bytes
verificados dentro del bloqueo transaccional por empresa. Después de esperar el
bloqueo se comprueban otra vez membresía, permisos y derechos. Dos cargas que
compiten por el último cupo no pueden sobrepasarlo.

La respuesta 201 contiene metadatos de importacion: estado cargada, total de
filas de datos y cero filas validadas. Archivo, importación y evento de auditoría
se confirman juntos. Un fallo posterior, incluso de serialización, revierte
registros y cuota; un objeto de disco sin referencia lo recoge el mantenimiento
conservador tras al menos 24 horas. No se borran objetos dentro de un rollback.

`GET /api/v1/importaciones/{id}` devuelve esos metadatos con importar.ejecutar e
importar_excel, bajo RLS. Una importación ajena, retirada o inexistente devuelve 404. Ambas rutas usan Cache-Control: no-store y figuran en OpenAPI. No exponen
filas originales, ruta, nombre del dispositivo, hash, ni lectura pública del archivo.

Desde T4.3c2a la carga encola la validación dentro de la misma transacción. Los
registros permanecen cargada hasta que el worker valida el archivo; la consulta
HTTP de errores y vista previa está disponible desde T4.3c2c. No se debe confundir 201 con una
importación validada o aplicada. Los cupos de clientes/productos y las referencias
vigentes se comprueban al aplicar desde T4.3d1; cargar consume únicamente archivo.

Verificación, en orden: pnpm lint, pnpm typecheck, pnpm test, pnpm build,
pnpm check:emoji y node --test --test-concurrency=1
scripts/importaciones-carga.integration.mjs scripts/importaciones-lectura.integration.mjs
scripts/archivos-mantenimiento.integration.mjs scripts/db.integration.mjs
scripts/openapi.integration.mjs. Las integraciones usan HTTP y PostgreSQL reales
en nucleo_test y archivos sintéticos privados dentro de tmp del repositorio.

## Cola de validación (T4.3c2a)

pg-boss 12.38.0 usa el esquema técnico nucleo_jobs instalado por pnpm db:migrate
con nucleo_migrator. La API no crea tablas, esquemas o colas. El trabajo guarda
solo empresa_id/importacion_id y su id coincide con la importación. Su publicación
usa fromPrisma sobre la transacción de TenantContext: archivo, metadatos, bitácora
y trabajo se confirman o revierten juntos. El cierre de la API conserva los trabajos.
Todavía no se aplica ningún cliente o producto. No hay conexiones con roles
privilegiados en los procesos de ejecución.

## Worker de validación (T4.3c2b)

Ejecuta `pnpm worker:api` además de `pnpm dev:api`. El worker consume la cola sin
abrir un puerto HTTP y usa DATABASE_URL como nucleo_app. Antes aplica las
migraciones con el migrador. Su supervisor revisa trabajos vencidos cada 30 segundos;
un trabajo activo por más de 120 segundos se recupera según su política de reintentos.
No hay cron, DDL, reindexado o migraciones automáticas desde la API/worker.

La identidad se recupera de importacion y membresia bajo RLS y se vuelve a comprobar
con los permisos y derechos actuales. El worker comprueba tamaño y SHA-256 del
original y valida con los catálogos de la empresa. Responsables ajenos/inactivos y
categorías ajenas/retiradas son errores por fila. Una categoría o persona que cambie
después deberá comprobarse otra vez al aplicar; validar no reserva referencias.

La validación guarda conteos y errores sin valores originales y cambia a validada
en una sola transacción, junto con auditoría. Repetir el trabajo no aumenta versiones
ni duplica mensajes. Un fallo de auditoría revierte también reporte y estado.
Los errores definitivos de archivo/acceso dejan fallida y un mensaje general con
fila 1. Los transitorios se reintentan sin guardar mensajes internos; agotada la
lectura dejan fallida. Un fallo de base que impida guardar el resultado conserva el
registro anterior y pg-boss administra el reintento/fallo del trabajo.

Las integraciones de importaciones-carga incluyen arranque del contexto NestJS real,
consumo de la cola, recuperación tras interrupción y validación CSV/xlsx de 200 filas
con diez errores, sin crear todavía registros de clientes o productos.

## Reporte y muestra (T4.3c2c)

`GET /api/v1/importaciones/{id}/reporte?limit=50&cursor=...` devuelve importacion,
trabajo, errores y siguiente_cursor. Los errores se ordenan por fila e id; el
cursor es el id de un error de esa importación. Cincuenta mensajes es el máximo
por página; una fila puede tener varios. No admite filtros de empresa ni cursores
de otra importación. Los mensajes describen el formato y nunca copian celdas.

trabajo puede ser pendiente, procesando, terminado, fallido o no_disponible. Un
fallo técnico del trabajo se muestra aunque la base no haya permitido guardar
estado fallida. El reporte no entrega output, trazas o errores internos de pg-boss.

`GET /api/v1/importaciones/{id}/vista-previa` requiere estado validada o aplicada.
Devuelve importacion_id, muestra y muestra_recortada. Cada fila incluye número,
valores de texto por campo mapeado, tiene_errores y campos_recortados. Las filas
inválidas llevan valores null. La muestra describe lo capturado: no convierte
una vista previa en reserva de cuota o garantía de referencias futuras.

Máximos: veinte filas, doscientos caracteres UTF-16 por valor y 16,000 bytes UTF-8
para el contenido de muestra. Se informa si se recortó texto o filas. Se verifica
el hash del archivo otra vez y no se entrega una ruta o descarga pública. No se
duplica la muestra en otra tabla; solo se reconstruye cuando la persona la solicita.

Ambas rutas requieren importar.ejecutar/importar_excel y los derechos actuales del
dominio. Si se mapearon campos fiscales o costo, conserva datos_cfdi/costos.ver.
El modo de solo lectura permite consultar; una suscripción cancelada no. Cada
vista previa queda auditada sin valores. Ambas rutas usan no-store y OpenAPI.

## Aplicación por lotes (T4.3d1)

`POST /api/v1/importaciones/{id}/aplicar` recibe JSON `{"version":2}` con la versión
del reporte validado. Devuelve metadatos con estado aplicada y conteos finales.
Antes de validar responde 409 ESTADO_INVALIDO; una versión anterior o futura de una
importación aún validada responde 409 VERSION_CONFLICT. No acepta empresa, actores,
filas, importes recalculados ni cambios al mapeo. Todos proceden del servidor/original.

Se revalidan derechos, archivo y referencias actuales. Solo se crean las filas válidas,
en lotes de doscientas, dentro de la misma transacción del endpoint. La cuota total de
altas válidas se comprueba bajo el bloqueo de empresa. Si se supera, responde 403
LIMITE_DEL_PLAN y conserva validada sin altas parciales; se puede ampliar el cupo y
reintentar esa importación. Los campos fiscales y costos mantienen sus controles.

Cliente.origen lo fija el servidor como importacion. Su saldo empieza en cero, el
responsable por omisión es quien aplica y los actores/UUID se asignan en el servidor.
Los importes conservan centavos y el stock mínimo milésimas, sin cálculo con number.
Importar productos no genera movimientos o existencias de inventario.

El reporte se actualiza con la validación final: por ejemplo, una categoría retirada
desde el worker vuelve inválida esa fila. Los errores anteriores se retiran lógicamente
y se conservan los nuevos sin celdas originales. Si todas las filas son inválidas, la
importación cierra aplicada con cero altas y sus errores; para corregirlas carga otro
archivo. La importación crea registros, sin sobrescribir por nombre, SKU o código.

Repetir la aplicación de la misma importación devuelve el resultado confirmado y no
duplica datos, versiones o auditoría, incluso si la primera respuesta se perdió tras
COMMIT. Dos llamadas concurrentes aplican una sola vez. Una importación distinta es
una operación distinta, aunque el archivo sea igual. Un fallo antes de confirmar,
incluso de serialización, revierte datos, reporte y bitácora. Las rutas mantienen RLS,
no-store, permisos actuales y OpenAPI.

## Plantillas descargables

GET /api/v1/importaciones/plantillas/clientes y /plantillas/productos devuelven CSV
UTF-8 con BOM, cabeceras que corresponden a los campos del mapeo y una fila sintética
de ejemplo. Sustituye ese ejemplo por tus datos antes de importar. Conserva como texto
los códigos y teléfonos para no perder sus ceros iniciales.

La descarga exige sesión, importar.ejecutar, importar_excel y permisos del dominio.
Solo incluye columnas fiscales cuando está disponible datos_cfdi y costo cuando hay
costos.ver; así se puede mapear la plantilla completa con los derechos actuales.
Revisa de nuevo los derechos al cargar: una descarga no reserva el plan ni el cupo.
Se permite descargar en modo de solo lectura; la aplicación exige escritura.
El nombre de descarga es fijo, el contenido no lleva datos del negocio y la respuesta
usa Content-Disposition attachment, Content-Length, no-store y nosniff.

La regresión integral de T4.3d2 recorre HTTP y pg-boss real con 200 filas y diez errores
tanto en CSV como en xlsx. Comprueba el reporte paginado y la muestra, rechaza el lote
con cupo de 189, conserva cero altas y permite crear las 190 válidas tras ampliar el
cupo. Repetir no duplica; el reporte final conserva los diez errores. El asistente
visual para estos endpoints corresponde a T4.6.
