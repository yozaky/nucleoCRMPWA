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
