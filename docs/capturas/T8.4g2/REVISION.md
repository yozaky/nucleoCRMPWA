# Detalle de solicitud de datos

27 oct 2026. Se revisaron seis capturas a 375x812, 768x1024 y 1280x800 en ambos
temas. El resumen usa etiquetas y valores alineados, texto largo desplazable y
una línea de historial por movimiento. Conserva tokens, tipografía y navegación.
Sin desbordamiento, gradientes, tarjetas anidadas ni decoración. Axe no encontró
incidencias graves en los seis casos.

Dos E2E con API real comprueban navegación desde la bandeja, detalle e historial,
enlace a privacidad del cliente y retorno a solicitudes. Un 403 retira los datos
anteriores; consultar un identificador inexistente muestra un error sin conservar
nombre, contacto o descripción de otra solicitud. El estado común ya prueba
respuestas tardías al cambiar de ruta o sesión.

La fecha se identifica como orientativa; la identidad se muestra pendiente o
declarada, sin atribuir una verificación automática. El historial indica el límite
de cien movimientos recientes. Consultar o resolver no envía mensajes ni ejecuta
acciones sobre el cliente por omisión.
