# Revisión visual de T7.3b

Se revisaron las capturas de 375x812, 768x1024 y 1280x800 en claro y oscuro,
además del mensaje de cobro en móvil. Lista móvil y tabla de escritorio alineadas,
importes tabulares a la derecha, nombres y estados legibles y acciones táctiles.
Se corrigió la separación entre Actualizar avisos y la etiqueta de búsqueda a 375 px.

La pantalla utiliza Ionic y tokens existentes: sin gradientes, ilustraciones,
tarjetas anidadas, sombras decorativas o colores adicionales. El mensaje usa un
modal con una sola acción primaria y confirmación manual separada del chat.
No hay desbordamiento horizontal. Axe verificó ambos temas y los controles
desplazables sin incidencias graves; el modal también se comprobó para los roles.

Las cuentas, teléfonos y textos son sintéticos. La navegación a WhatsApp se
intercepta antes de cualquier conexión externa. Las capturas se generan con:

```text
node scripts/cobros-hoy-ui.e2e.mjs --capturas
```
