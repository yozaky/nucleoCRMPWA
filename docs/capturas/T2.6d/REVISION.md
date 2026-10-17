# Revisión visual de T2.6d

Se revisaron las seis capturas del mensaje uniforme y la acción Solicitar otro enlace,
en 375x812, 768x1024 y 1280x800, claro y oscuro. Texto, aviso y enlaces quedan a la
izquierda, sin contenedores decorativos. La acción secundaria permite volver al
campo vacío para corregir el correo, sin recargar ni reenviar automáticamente.

`pnpm e2e:enlaces --capturas-respuesta` reproduce esta revisión con HTTP simulado.
El E2E real se ejecutó por separado con `pnpm e2e:acceso:real`: build de producción,
CSP de Caddy, API y PostgreSQL en nucleo_test, con móvil claro y escritorio oscuro.
El correo se captura en memoria y no se envía a destinatarios externos.
