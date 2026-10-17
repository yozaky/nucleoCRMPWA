# Revisión del patrón de datos (T2.9b)

Se revisaron ocho capturas con texto Grande, en ambos temas, a 375x812, 768x1024,
1280x800 y 1440x900. La lista se muestra debajo de 992 px y la tabla desde ese ancho.
Ambas usan los mismos dos clientes sintéticos, su saldo y el mismo orden.
Los nombres se parten en móvil; los importes mantienen sus centavos, signo y alineación.

La tabla usa encabezados semánticos, cabecera fija, filas de al menos 44 px,
bordes y fondo uniforme. No hay cebra, tarjetas anidadas ni decoración nueva.
Los botones permiten ordenar por nombre o saldo; aria-sort y LiveAnnouncer expresan
el cambio. El ejemplo se integra en la galería previamente existente.

`pnpm e2e:datos --capturas` compila la galería de desarrollo con AOT en tmp/pwa,
la sirve con CSP y un API HTTP sintético, y comprueba 16 combinaciones de ancho,
tema y escala. Cambiar de ancho conserva el orden y la colección. Una prueba de
cabecera duplica filas sintéticas solo en el DOM de su contexto para comprobar el
desplazamiento; no incorpora datos ni módulos de negocio a la app.
También pasa la regresión de seis vistas de la galería, incluido el foco del modal.
Se espera el resultado visible del orden antes de comprobarlo, sin pausas arbitrarias.

La tarea completa conserva las 24 capturas de composición revisadas en REVISIONa.md,
para un total de 32. Los patrones de los siguientes módulos están en docs/ESCRITORIO.md.
