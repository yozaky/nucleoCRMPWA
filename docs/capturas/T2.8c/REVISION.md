# Revisión de T2.8c

Se revisaron 18 capturas en 375x812, 768x1024 y 1280x800, con ambos temas:
cuenta y tema con texto Normal, datos con texto Grande y aviso de privacidad.
Las secciones usan listas y separadores, sin tarjetas decorativas, gradientes ni
imágenes. Los campos del perfil y documentos permiten partir textos largos.
La navegación queda fija; el contenido se desplaza para alcanzar todos los controles.
El escritorio conserva su menú lateral; T2.9 ampliará el aprovechamiento del espacio.

`pnpm e2e:ajustes --capturas` prueba teclado con flechas y espacio, recarga,
persistencia, sincronización con otra pestaña, ausencia de desbordamiento de página,
lectura de ambos documentos, reintento y cierre. El texto semejante a HTML se muestra
literalmente. No se usa un documento jurídico real ni se considera revisado legalmente.
La página de datos explica el alcance parcial del contador; el valor de las imágenes
procede del tráfico de esa ejecución, no de un indicador inventado.

Se sirve el build con CSP y un API HTTP sintético en puertos efímeros, con worker
desactivado en el contexto de estas pruebas de presentación. La PWA y el acceso con
PostgreSQL real se verifican por separado. Las capturas contienen datos sintéticos.
