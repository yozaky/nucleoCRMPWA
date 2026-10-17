# Revisión visual T2.4

Fecha: 2026-10-17. Base visual de T2.4a aprobada por el usuario antes de esta tarea.
Las capturas actuales del layout fueron revisadas por el agente; no representan
una aprobación adicional del usuario.

Dieciocho capturas de Playwright: Ajustes dentro del layout, Clientes sin conexión
y acceso denegado con solo CRM,
a 375x812, 768x1024 y 1280x800, en claro y oscuro. Son datos sintéticos de
/dev/navegacion, una vista excluida de producción.

- Barra inferior con cinco enlaces en móvil y tableta; lateral fijo en escritorio.
- Texto alineado a la izquierda, nombres visibles, iconos outline y selección visible.
- Paletas y tipografía aprobadas; sin gradientes, sombras decorativas ni tarjetas anidadas.
- Radios contenidos, separadores de un píxel y zonas táctiles de al menos 44 px.
- Ajustes conserva el selector de tema; el enlace Más sigue seleccionado en móvil.
- La franja sin conexión admite dos líneas a 375 px sin tapar título ni navegación.
- La falta de capacidad muestra una explicación y un botón para volver al Inicio;
  en móvil solo aparecen tres destinos disponibles, sin ofrecer módulos inaccesibles.
- No se muestra un número de pendientes ficticio. La outbox se conecta en T3.
- Navegación por teclado, salto al contenido, región main única y ausencia de
  desbordamiento horizontal comprobados por pnpm e2e:navegacion.

Regeneración: con pnpm dev:app activo, pnpm e2e:navegacion --capturas.
Las páginas de negocio siguen vacías; se implementan en las fases correspondientes.
