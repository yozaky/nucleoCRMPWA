# Vistas de escritorio y móvil

La misma app conserva rutas, cuenta, empresa, permisos y datos al cambiar de ancho.
Desde 992 px usa el menú lateral de T2.4. Acceso separa encabezado y formulario;
registro distribuye campos y Ajustes organiza secciones en columnas. Los controles
conservan el tamaño táctil mínimo, el texto Normal/Grande y el tema del dispositivo.

## Patrón de datos para los siguientes módulos

La galería `/dev/estilos` demuestra el patrón con datos sintéticos. Las clases de
`apps/app/src/theme/datos-adaptables.css` se importan en el tema global:

- `nu-vista-lista`: representación móvil, visible debajo de 992 px.
- `nu-vista-tabla`: representación de escritorio, visible desde 992 px.
- `nu-tabla-contenedor`: área desplazable con borde y altura limitada.
- `nu-tabla`: tabla semántica con cabecera fija, filas de al menos 44 px y sin cebra.
- `nu-columna-numero`: importes/cantidades alineados a la derecha y cifras tabulares.

Ambas vistas usan una sola colección y el mismo estado de orden, filtros y selección.
Los botones de cabecera actualizan `aria-sort`; el orden se expresa también con texto
y LiveAnnouncer. `compararImportes` de shared usa decimal.js para comparar saldos con
signo sin convertir dinero a number. La representación usa `nu-importe`.

Los ejemplos pequeños de la galería mantienen ambas vistas en el DOM. En listas
largas, las tareas de negocio deben montar solo la vista activa, conservar el estado
fuera de ella y aplicar la lista virtual de CDK. La paginación y el orden deben
corresponder al conjunto consultado, con el contrato del API de cada módulo.
El cambio de ancho no debe provocar otra captura ni una segunda consulta por vista.
Las clases de visibilidad solo eligen la representación; los datos y acciones
permitidos siguen dependiendo del API y de las guardias existentes.

Aplicar este patrón en las tareas pendientes de clientes, productos, CRM, ventas,
cobranza, inventario y panel, conforme se implementen. No se crean datos ni endpoints
de esos módulos para esta demostración.

## Verificación

`pnpm e2e:escritorio --capturas` usa el build de producción con CSP y un API sintético.
Prueba las pantallas actuales a 375/768/1280/1440 px, ambos temas y escalas, teclado
y cambio de ancho sin perder captura, sesión ni preferencias.

`pnpm e2e:datos --capturas` compila una galería de desarrollo en un directorio temporal
propio, con AOT y CSP. Prueba la colección y el orden compartidos, cabecera fija,
teclado, filas e importes; también ejecuta la regresión completa de componentes.
No necesita dev:app, no modifica el build de producción y elimina solo sus temporales.
Las capturas y revisiones quedan en `docs/capturas/T2.9/`. T9.3 verificará el conjunto
de pantallas del producto terminado.
