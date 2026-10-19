# Revisión visual de T4.2d4c

Fecha: 2026-10-19. Arnés de desarrollo `/dev/relaciones`, con registros sintéticos
creados mediante los repositorios locales y la conexión apagada. La interfaz
comercial de clientes permanece pendiente en T4.4.

| Tamaño | Claro | Oscuro |
| --- | --- | --- |
| 375x812 | relaciones-375-light.png | relaciones-375-dark.png |
| 768x1024 | relaciones-768-light.png | relaciones-768-dark.png |
| 1280x800 | relaciones-1280-light.png | relaciones-1280-dark.png |

Se revisaron las seis capturas después del recorrido completo contra API real:

- Contenido alineado a la izquierda, campo con etiqueta visible y controles Ionic.
- Una acción primaria; acciones secundarias de contorno y retirada en peligro.
  La retirada requiere confirmación con el verbo específico.
- Lista separada por filas en móvil/tableta y tabla semántica con cabecera fija
  en escritorio. La vista muestra el caso actual para facilitar su comprobación.
- Temas claro y oscuro con tokens existentes, foco y tamaños táctiles heredados.
  Los estados incluyen texto y la franja informa conexión y número de pendientes.
- Sin gradientes, ilustraciones, sombras de color, tarjetas anidadas ni emojis.
  El icono de conexión reutiliza Ionicons del componente existente.
- Playwright verificó ausencia de desbordamiento horizontal en los seis casos.
  En móvil el contenido adicional se recorre con el desplazamiento de ion-content.

La prueba comprueba además los registros en PostgreSQL, la pérdida de respuesta,
el reenvío idéntico y una sola asociación con baja y reactivación. Las capturas
quedan como evidencia visual; el resultado funcional se registra en PROGRESO.md.
