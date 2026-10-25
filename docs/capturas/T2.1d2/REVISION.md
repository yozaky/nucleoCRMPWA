# Revisión de T2.1d2

Se revisaron 375x812, 768x1024 y 1280x800 en claro y oscuro.
La cuenta es sintética, la contraseña permanece enmascarada y el fallo de
almacenamiento se limita al contexto del navegador de prueba.

- Formularios Ionic con etiquetas visibles, botón y error legibles.
- El código de diagnóstico cabe en el bloque de error sin desbordamiento horizontal.
- En móvil el contenido conserva desplazamiento vertical; el aviso inferior se
  puede cerrar. Los campos mantienen el valor al reintentar.
- En escritorio se conserva la disposición existente del acceso, alineada y sin
  tarjetas anidadas, gradientes ni elementos decorativos.
- Temas y tokens existentes; contraste y controles accesibles verificados por axe,
  sin incidencias graves en los seis estados capturados.
- Después de las capturas, la misma prueba vuelve a habilitar el almacenamiento
  del contexto sintético y completa login, recarga, Clientes y cierre.

Generar con API compilado:

```text
node scripts/desarrollo-origen.e2e.mjs --aislado --capturas
```
