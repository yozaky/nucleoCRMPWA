# Pedidos: captura y surtido

Doce capturas revisadas a 375x812, 768x1024 y 1280x800, en claro y oscuro.
Los archivos `captura-*` muestran la captura conectada al catálogo; `surtido-*`
muestran el detalle después de entregar 0.125 de 1.500 unidades. El flujo también
comprueba el formulario de surtido, la lista, cancelación y conversión con axe.

Se conserva el diseño de listas y tablas, tokens, tipografía legible, cifras
tabulares y controles grandes. Sin gradientes, ilustraciones ni tarjetas anidadas.
No hay desbordamiento horizontal en los tres tamaños. En escritorio aparecen
tabla y menú lateral; en celular y tableta, lista y navegación inferior.

La revisión usa WCAG 2.2 AA y exige cero incidencias graves o críticas. Si un
control queda cortado por el borde desplazable de Ionic, se vuelve a analizar
completamente a la vista, sin desactivar la regla de tamaño táctil.

Regenerar después de compilar:

```text
node scripts/pedidos-ui.e2e.mjs --capturas
```

Las pruebas usan identidades y datos sintéticos en nucleo_test y servidores
locales efímeros. No envían mensajes ni modifican datos de desarrollo.
