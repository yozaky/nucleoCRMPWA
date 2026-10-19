# Importación de clientes y productos

T4.3 se entrega por partes. T4.3a añade la persistencia; T4.3b añade lectura,
mapeo y validación sin escribir registros de negocio. La subida, el worker,
la consulta del reporte y la aplicación quedan en T4.3c/d. No hay endpoints de
importación disponibles hasta esas partes; el asistente visual corresponde a T4.6.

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
