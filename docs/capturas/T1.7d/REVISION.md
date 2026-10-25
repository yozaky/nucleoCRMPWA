# Equipo e invitaciones

Se revisaron las seis capturas de 375x812, 768x1024 y 1280x800 en claro y oscuro.
También se inspeccionaron los formularios de acceso e invitación en las imágenes
temporales de `tmp/equipo-*.png`, generadas por el mismo recorrido.

- Lista con iniciales y separadores en móvil; tabla semántica y orden por página
  en escritorio. Correo largo se ajusta sin desbordar la pantalla.
- Un botón principal por vista, campos con etiqueta visible y confirmaciones con
  verbos específicos para suspender, dar de baja o descartar.
- Tokens, bordes y tipografía existentes; sin gradientes, ilustraciones ni tarjetas anidadas.
- Axe sin incidencias graves en las seis capturas y los formularios revisados.
  Los controles recortados se comprobaron otra vez al llevarlos a la vista.
- Cinco E2E aprobados con API y PostgreSQL reales: invitación, rol, alcance, cobro,
  suspensión, conflicto de versión, último dueño, cupo, consulta, red y permisos.
- El cambio de rol propio fuerza la rotación de sesión antes de volver a Inicio.
  Una prueba unitaria comprueba que cerrar sesión retira datos y propuestas y
  cancela la publicación de respuestas tardías.

Todos los datos son sintéticos de nucleo_test; el correo de pruebas se captura en memoria.

```text
node scripts/equipo-ui.e2e.mjs --capturas
```
