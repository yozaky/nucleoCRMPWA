# Revisión visual de T2.7c

Se revisaron seis capturas de una actualización real: 375x812, 768x1024 y 1280x800,
en claro y oscuro. El aviso de Ionic usa los tokens y un borde, sin sombras ni
decoración. El texto ocupa el ancho disponible y las dos acciones van debajo;
se corrigió la disposición inicial que comprimía el mensaje en celular.
Recargar tiene foco visible y ambas acciones conservan una zona táctil de 44 px.
No hay texto cortado ni desbordamiento horizontal.

`pnpm e2e:pwa:actualizacion --capturas` sirve A, espera una navegación controlada
por su service worker y luego sirve B desde el mismo origen. B se genera con el
Generator público de Angular sobre una copia temporal, con un marcador inerte
en el HTML. No se simula VERSION_READY ni se modifican hashes a mano.
Las seis vistas conservan A hasta confirmar; una comprueba Más tarde y las otras
cinco comprueban que Recargar abre B. Los temporales se limitan a `tmp/pwa`.

`e2e:pwa` comprueba por separado instalación en Chromium, apertura sin red y API
fuera de CacheStorage. La instalación física en Android/iPhone no se afirma aquí.
