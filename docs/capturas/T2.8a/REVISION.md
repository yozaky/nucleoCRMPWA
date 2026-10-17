# Revisión de T2.8a

Se revisaron las seis capturas del acceso con texto Grande a 375x812, 768x1024 y
1280x800, en ambos temas. El tamaño raíz es 18.4 px, un 15 % mayor; título, ayuda,
campos, botón y enlaces se mantienen legibles, alineados y sin recortes.
No se agregaron tarjetas, colores ni decoración. La pantalla de Ajustes se amplía
en T2.8c; aquí se comprueba el efecto de las preferencias sobre la app existente.

`pnpm e2e:tema --produccion --capturas-texto` usa el build y la CSP de Caddy,
comprueba ambos tamaños incluso sin cargar Angular, y genera estas capturas.
La sesión de captura recibe un 401 sintético; no usa datos reales ni prueba login.
