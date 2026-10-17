# Revisión visual de T2.7b

Se revisaron doce capturas de la ayuda de instalación en Acceso: Android e iPhone,
en 375x812, 768x1024 y 1280x800, con ambos temas. La sección queda alineada con el
formulario, separada por un borde, sin tarjetas decorativas ni otra acción primaria.
Android usa botón de contorno, con foco visible de 2 px y altura táctil mínima.
iPhone muestra tres pasos legibles y ajustados al ancho disponible.

`pnpm e2e:instalacion --capturas` simula plataforma y evento beforeinstallprompt
para comprobar el botón, su consumo único, el rechazo y la ocultación tras instalar.
No se presenta como instalación real en Android/iPhone. `e2e:pwa` comprueba por
separado el criterio real de instalación de Chromium y el service worker.
La actualización reutiliza el toast y los tokens revisados; el cambio entre versiones
reales y sus capturas se completan en T2.7c antes de cerrar T2.7.
