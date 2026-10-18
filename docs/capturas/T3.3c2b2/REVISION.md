# Revisión visual T3.3c2b2

18 capturas: lectura local, cierre con pendientes y recarga con pendientes, cada
una a 375x812, 768x1024 y 1280x800, en claro y oscuro.

Se revisaron las 18 imágenes y los detalles de móvil/escritorio a tamaño completo.
Interfaz alineada a la izquierda, listas y composición adaptable existentes;
sin gradientes, ilustraciones, tarjetas anidadas, emojis ni paletas ajenas.
La franja identifica la consulta local sin inventar nombre de empresa o perfil.
El aviso usa superficie/borde y los colores del tema; el descarte tiene texto y
borde de peligro, con un verbo específico. Las acciones no dependen solo del color.

Se ajustaron ancho del modal con margen de 16 px, alineación de acciones y tamaño
de 14 px en la franja. Botones de al menos 44 px comprobados por Playwright;
el modal puede operarse con teclado y se enfoca la acción al capturar el cierre.
Cancelar mantiene la pantalla local; la actualización preserva exactamente la
outbox y el cierre confirmado borra cliente, cola y metadatos.

Comando: `node scripts/verificar-sesion-local.mjs --capturas` tras compilar.
Build con CSP y worker real; el API de presentación es sintético. El pendiente
válido se prepara como fixture en IndexedDB; la captura y sincronización real del
cliente se verifican en T3.3d. No se afirma una revisión axe completa (T9.3).
