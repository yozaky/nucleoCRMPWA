# Notas de venta: captura, emisión y consulta

Dieciocho capturas de 375x812, 768x1024 y 1280x800, en claro y oscuro.
`captura-*` muestra cliente, condición de pago y edición; `emitida-*`, el documento
con vencimiento y saldo; `lista-*`, la consulta adaptable con importes y estados.
Las pruebas también revisan cancelación, conversión y captura de origen con axe.

La revisión conserva listas y tablas, tokens, cifras tabulares y controles grandes.
Sin gradientes, ilustraciones ni tarjetas anidadas. No hay desbordamiento horizontal.
La cabecera de la nota aparece antes de la acción de cancelación para priorizar
el documento. En escritorio se usa tabla; en celular y tableta, lista.

Se exige cero incidencias graves o críticas con WCAG 2.2 AA. Los controles cortados
por el borde desplazable de Ionic se vuelven a analizar completamente a la vista,
sin desactivar reglas. Los datos son sintéticos y las pruebas usan `nucleo_test`.

Regenerar después de compilar:

```text
node scripts/notas-venta-ui.e2e.mjs --capturas
```
