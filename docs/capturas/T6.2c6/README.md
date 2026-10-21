# PDF de cotización: vista previa y compartir

Siete E2E aprobados con API y PostgreSQL reales: seis combinaciones de 375x812,
768x1024 y 1280x800 en claro y oscuro, más recuperación ante una respuesta inválida.
Se revisaron las seis capturas: diseño sobrio, PDF siempre en claro, acciones
visibles en el pie, controles de 44 px y sin desbordamiento de la aplicación.
Axe no encontró violaciones graves ni críticas. Se comprobaron dos páginas,
texto accesible, zoom, descarga completa con folio y regreso del foco al cerrar.
El worker se carga desde el propio origen solo después de abrir el PDF.

Repetir después de compilar: node scripts/cotizaciones-pdf-ui.e2e.mjs --capturas.
