# Bandeja y captura de solicitudes

27 oct 2026. Seis capturas revisadas a 375x812, 768x1024 y 1280x800,
en claro y oscuro. Se reutilizan tokens y navegación: lista en celular, tabla
semántica en escritorio, campos etiquetados, botones de 44 px y foco visible.
Sin desbordamiento, gradientes, decoración ni tarjetas anidadas. Axe sin
incidencias graves en los seis casos; alta confirmada también con teclado.

La fecha se identifica como orientativa y el formulario pide revisar días no
laborables. La consulta no lleva nombres ni contactos en la URL; la búsqueda
de clientes filtra en memoria solo los nombres ya cargados, con páginas de 50.
No se guardan capturas o respuestas de privacidad en Dexie.

Se prueban solicitudes de cliente y usuario propio, filtro de estado, suscripción
vencida y acceso rechazado al vendedor. Una respuesta perdida conserva el mismo
intento para reintentar sin duplicar; sin conexión la captura permanece en memoria.
Las pruebas del estado de vista verifican retiro por 403, otra ruta o nueva sesión,
cancelación de confirmación y bloqueo de escritura hasta consultar tras un fallo.
