# Plantilla de cotización en PDF

Las dos páginas del ejemplo se renderizaron con PDFium a 110 DPI y se revisaron
completas: acentos, columnas, filas, salto de página, cabecera repetida, totales,
condiciones y numeración. Fondo blanco, monograma N y fuentes incrustadas.

El ejemplo usa doce partidas y datos sintéticos. Subtotal: $2,579.79; IVA: $126.64;
total: $2,706.43. El descuento informativo de $141.80 ya está incluido.
La proyección no contiene costos ni notas internas. El ejemplo PDF se conserva
en `output/pdf/cotizacion-ejemplo.pdf`.

Regenerar después de compilar shared y API:

```text
node scripts/ejemplo-cotizacion-pdf.mjs
python -m pypdfium2_cli render output/pdf/cotizacion-ejemplo.pdf --output docs/capturas/T6.2 --prefix cotizacion --format png --scale 1.527778
```

PDFium (pypdfium2) solo se necesita para revisar las capturas. Poppler 26.07
omitió algunos fragmentos al rasterizar este PDF; se comprobó el texto y sus
coordenadas con pdfplumber y se revisó la imagen completa con PDFium.
La aplicación genera los PDF con pdfmake sin herramientas externas ni red.
