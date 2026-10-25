# Consulta local de pagos

Se revisaron las seis capturas de la lista: 375x812, 768x1024 y 1280x800,
en claro y oscuro. El recorrido también verifica accesibilidad del detalle.

- Lista con iniciales en móvil y tabla ordenable en escritorio; importes tabulares
  alineados a la derecha, estados escritos y campos con etiqueta visible.
- Un botón principal; actualizar solicita sync. Las ayudas explican que son copias
  guardadas y la ventana disponible. La franja de descarga puede aparecer mientras
  termina de llegar la página siguiente.
- Tokens y componentes Ionic existentes; sin gradientes, ilustraciones, tarjetas
  anidadas ni desbordamiento horizontal. Axe sin incidencias graves.
- Cuatro E2E nuevos: páginas 50/2, búsqueda sin red, recarga de PWA sin red,
  detalle, cancelación externa al reconectar y consultas de Caja y Contador.
  Se comprueba que lista y detalle no ejecutan GET REST de pagos.
- Doce E2E de regresión de registro, recuperación, cancelación, saldos y PDF
  aprobados. El resumen comprueba métricas por etiqueta para conservar la prueba
  cuando el paso del día hace coincidir el saldo vencido con el total.

Todos los datos son sintéticos de nucleo_test. Capturar y cancelar sin internet
conservan T7.1q6/T7.6; estas vistas permiten consulta sin red.

```text
node scripts/pagos-locales-ui.e2e.mjs --capturas
```
