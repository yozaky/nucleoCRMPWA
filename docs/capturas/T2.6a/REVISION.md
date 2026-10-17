# Revisión visual de T2.6a

Se revisaron las seis capturas de login a 375x812, 768x1024 y 1280x800, en claro
y oscuro. El contenido queda a la izquierda, con ancho de lectura limitado,
monograma tipográfico, etiquetas visibles y una sola acción primaria.
Los campos y el botón mantienen las alturas mínimas. No hay gradientes, sombras,
ilustraciones ni tarjetas decorativas; se conservan los tokens aprobados.

`pnpm e2e:acceso --capturas` comprueba además la validación al enviar, el envío con
Enter, el error del servidor y el reintento habilitado. Estas comprobaciones usan
HTTP simulado; el ciclo de registro y acceso contra PostgreSQL corresponde a T2.6d.
Los enlaces a registro y recuperación se incorporarán cuando sus pantallas existan.
