# Inicio operativo

Se revisaron las seis capturas de 375x812, 768x1024 y 1280x800 en claro y oscuro.

- Accesos en lista, sin ilustraciones, gradientes ni tarjetas anidadas.
- Un botón principal de registro; sincronización con acción secundaria.
- Tipografía, contraste, cifras tabulares y bordes desde los tokens existentes.
- En móvil hay desplazamiento vertical y navegación inferior; en escritorio
  lista de trabajo y estado del dispositivo se distribuyen en dos columnas.
- Axe sin incidencias graves. Los controles recortados por el viewport se
  comprobaron otra vez después de llevarlos a la vista; no se omitieron reglas.
- Cuenta y negocio sintéticos. Pruebas de Caja, Contador y consulta sin red aprobadas.

```text
node scripts/inicio-ui.e2e.mjs --capturas
```
