# Revisión de composición de escritorio (T2.9a)

Se revisaron las 24 capturas de Acceso, Ajustes y Más a 375x812, 768x1024,
1280x800 y 1440x900, en claro y oscuro. Acceso/Ajustes se capturan con texto Grande;
Más con Normal. El E2E comprueba ambos tamaños de texto en las tres pantallas.
Se compararon las vistas completas y hojas de contacto locales de los cuatro anchos.

Desde 992 px, encabezado y formulario de acceso quedan lado a lado, el registro
distribuye campos en columnas y Ajustes usa una rejilla de dos columnas. Más separa
destinos y ayuda de instalación. Se conserva el menú de T2.4; en anchos menores
siguen la barra inferior y las listas, con contenido alineado a la izquierda.
Los contenidos largos se desplazan; cerrar sesión continúa alcanzable.

Se corrigió el anillo de foco de enlaces Ionic y controles dentro de filas.
Más muestra el enlace enfocado por teclado con un anillo interior de 2 px.
No se agregan tarjetas decorativas, gradientes, ilustraciones ni colores nuevos.
El formulario conserva la captura al cambiar de ancho; sesión y preferencias
permanecen en Ajustes. La tabla adaptable y su revisión se completan en T2.9b.

Verificación: `pnpm build` y `pnpm e2e:escritorio --capturas`. El E2E sirve el build
con CSP y un API sintético; la instalación usa un evento simulado y no se presenta
como prueba física en un dispositivo. Las regresiones de PWA/acceso real se ejecutan
por separado.
