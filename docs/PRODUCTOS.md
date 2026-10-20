# Catálogo de productos

T4.5 se divide en a lista local, b formulario en línea, c imagen comprimida,
d categorías y e regresión con API/PostgreSQL reales. T4.5a habilita /productos
desde Más y el menú lateral; el catálogo también existe con CRM, sin exigir el
módulo Inventario. Se requiere inventario.ver y al menos CRM, Ventas o Inventario,
según las decisiones de T4.1. El inventario de existencias conserva su ruta aparte.

La lista lee únicamente IndexedDB. Busca nombre sin acentos, SKU y código de barras;
filtra productos/servicios y activos/inactivos. Ordena nombre o precio en ambos
sentidos, con ID como desempate y comparación decimal exacta. Cada consulta recorre
el índice de empresa, cuenta coincidencias y retiene como máximo 51 resúmenes para
entregar páginas de 50. Móvil/tableta usa lista virtual CDK y escritorio una tabla
semántica con cabecera fija, columnas ordenables y cifras a la derecha.

La lectura valida contrato, empresa/id, contexto vigente, identidad y derechos.
Excluye bajas y revalida antes de publicar. El costo solo se incluye con costos.ver,
aunque hubiese una copia completa anterior en caché; null significa sin capturar,
ausente significa no autorizado. No se inventan existencias. Se muestran precio,
IVA incluido o Más IVA, SKU, tipo y estado con texto.

Buscar, filtrar y paginar no llama al API ni escribe en la cola. La sincronización
existente descarga el catálogo. Los productos se crean y editan en línea en
/productos/nuevo y /productos/:id/editar, con inventario.mover y suscripción en
escritura. El formulario lee unidades, impuestos y categorías locales; exige
conexión para guardar, conserva campos al perderla y confirma el descarte.
Usa los contratos compartidos y ApiClient, manda la versión conocida al editar,
omite campos no capturados para conservar imagen/datos fiscales, y omite costo sin
costos.ver. Ante conflicto pide reabrir sin sobrescribir. Tras éxito solicita
sincronización; no escribe productos en IndexedDB ni en outbox. Los
selectores preparan los recursos técnicos compartidos de Ionic para abrir sin red,
sin descargar módulos de negocio del CRM por ese motivo.

```text
pnpm --filter app build
pnpm e2e:productos
pnpm e2e:productos --capturas
pnpm e2e:productos:formulario --capturas
```

El E2E usa 125 productos sintéticos mediante descargas sobre IndexedDB real. Revisa
páginas, búsquedas fuera de la primera, filtros, orden con centavos, permisos/costos,
vacío y consulta sin conexión en seis tamaños/temas, con axe. Capturas en
docs/capturas/T4.5a. T4.5e añadirá el flujo completo de alta con imagen y API real.
T4.5b prueba alta, edición, importes exactos y versión en PostgreSQL, pérdida de
conexión y axe en los seis tamaños/temas. Capturas en docs/capturas/T4.5b.

La sección de imagen permite seleccionar JPEG/PNG/WebP de hasta 20 MB y 40 millones
de píxeles. Recodifica a JPEG, fondo blanco para transparencia, orientación de la
foto y proporción original; sin ampliar ni copiar metadatos. Reduce calidad y, si
hace falta, dimensiones para cumplir 1024 px de lado mayor y 150 KiB. Libera bitmap,
canvas y URL temporales. Usa [createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap)
y [toBlob](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob).

Primero se guardan los datos; después, Subir imagen manda multipart con imagen y
versión. Si falla, el producto confirmado se conserva y no se repite el alta.
Reemplazar imagen actualiza la versión que usará el formulario. La miniatura de
200 px se consulta mediante ApiClient autenticado, nunca una URL pública. Las fotos
no van a IndexedDB, outbox ni caché del worker. Modo ahorro bloquea transferencias
con red celular o tipo desconocido hasta Wi-Fi/Ethernet o desactivar el ajuste.
La lectura del catálogo sin fotos sigue disponible sin conexión.

`pnpm e2e:productos:imagen --capturas` comprueba selección inválida, compresión
nativa, dimensiones/peso/metadatos, red, subida multipart, vínculo/versionado real,
miniatura tras recarga, 401 anónimo y axe. Usa disco temporal dentro de tmp con
limpieza aislada. Capturas de T4.5c en los seis tamaños/temas.

Categorías está en /productos/categorias. Consulta local con búsqueda sin acentos,
páginas de 50, lista CDK en móvil y tabla en escritorio; lectura sin red y sin
inventario.mover. Alta, edición y eliminación usan REST en línea con versión y
permiso para mover, sin outbox. La confirmación dice Eliminar categoría; el servidor
impide borrar categorías en uso y crear ciclos. El formulario protege cambios al
salir o cambiar de categoría; cerrar permite descartarlos expresamente. Mientras
está abierto no se puede eliminar otra categoría y perder el borrador por accidente.

El selector compartido de categoría/madre muestra hasta 50 coincidencias y la
seleccionada; busca sin acentos y omite la propia al elegir madre. La lista local de
categorías se conserva en memoria para contar/ordenar y alimentar selectores; en DOM
solo hay una página y opciones acotadas. `pnpm e2e:categorias --capturas` verifica
alta/renombrado/jerarquía, ciclo rechazado, descarte, eliminación en uso, baja válida,
consulta sin red y vínculo de un producto en PostgreSQL. Seis capturas y axe en T4.5d.

T4.5 completa: `pnpm e2e:productos:real --capturas` recorre alta con imagen elegida
antes del primer guardado, precio/IVA/costo/stock/control, subida, reapertura,
edición a un centavo conservando imagen, consulta por código sin conexión y roles
reales Vendedor/Caja/Contador. Caja crea sin campo costo, Vendedor y Contador no
abren formulario. Usa API/NestJS/PostgreSQL, disco aislado y autenticación reales.
Nueve casos, axe y 12 capturas finales (imagen y lista) en docs/capturas/T4.5e.
El script comparte el flujo de imagen mediante --completo para evitar dos copias
de las mismas comprobaciones. T4.6 continuará con el asistente de importación.
