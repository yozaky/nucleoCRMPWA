# Diagnostico y solucion: parpadeo y recarga constante del visor de PDF

## 1. Causas raiz identificadas

El analisis detallado del perfil de rendimiento y del codigo fuente revelo tres causas interconectadas que provocaban el bucle infinito de renderizado, layout shifts y recargas:

1. **Bucle de retroalimentacion en `LectorPdfComponent` (Causa principal):**
   - El componente observaba el ancho de `#contenedor` (`div.papel`) mediante un `ResizeObserver` sin debouncing ni tolerancia suficiente (`Math.abs(actual - ancho) > 1`).
   - Cada llamada a `dibujar()` establecia `cargando.set(true)` y `listo.set(false)`. Esto ocultaba el `<canvas>` con `display: none` e insertaba un `<ion-skeleton-text>` de 240 px antes de `#contenedor`.
   - Al ocultarse el lienzo (cuya altura real en una pagina A4 es de ~1131 px), la altura del contenido dentro de `ion-content` caia por debajo del alto del modal (~700 px), haciendo desaparecer la barra de desplazamiento vertical.
   - Al desaparecer la barra de desplazamiento vertical, el ancho disponible en `ion-content` aumentaba inmediatamente en ~17 px (el ancho de la scrollbar).
   - El `ResizeObserver` detectaba este aumento y volvia a encolar `dibujar()`.
   - Cuando el renderizado de PDF.js finalizaba en el worker (`On message`), se establecia `listo.set(true)` y `cargando.set(false)`. Esto retiraba el skeleton y mostraba el canvas de 1131 px, reapareciendo la barra de desplazamiento vertical y reduciendo el ancho en 17 px.
   - El `ResizeObserver` detectaba la reduccion de 17 px y disparaba `dibujar()` de nuevo, reiniciando el ciclo cada pocos milisegundos en un bucle infinito que saturaba el hilo principal con Animation Frame, Microtasks y Layout Shifts consecutivos.

2. **Falta de reutilizacion/cache y fuga potencial de Blob URLs en `BotonPdfComponent`:**
   - Cada apertura del modal volvia a invocar la funcion `cargar()` (descarga HTTP o generacion local con pdfmake), creando nuevos objetos Blob y regenerando el documento desde cero aunque la version no hubiera cambiado.
   - Al cerrar la vista (`cerrarVista`), se descartaba el archivo completo (`archivo.set(null)`), impidiendo la reutilizacion del binario ya procesado.
   - No se realizaba revocacion explicita de las URLs de objeto (`URL.revokeObjectURL`) asociadas al visor al cambiar la version o destruir el componente.

3. **Re-emisiones no deduplicadas desde Dexie (`liveQuery`) y rebote de senales:**
   - En `pedidos-locales.ts` (y analogamente en cotizaciones y notas de venta), la consulta `cargar(id)` se ejecutaba dentro de una transaccion sobre `base.tables`.
   - Cualquier escritura en Dexie (incluyendo avances del cursor de sincronizacion `sync:cursor`, actualizaciones de metadatos o escrituras en la outbox) hacia que `liveQuery` volviera a evaluar y emitir la ficha completa.
   - En `PedidoPage`, un efecto observaba `sync.resultado()`, provocando cancelaciones y re-suscripciones frecuentes a Dexie. Ademas, el efecto de preparacion de PDF (`prepararPdfLocal`) ejecutaba `pdfPreparado.set(false)` incondicionalmente en cada emision, provocando un parpadeo visual del estado "PDF disponible sin conexion" y del estado deshabilitado del boton.

## 2. Correcciones aplicadas

1. **Estabilizacion de geometria y altura reservada en `LectorPdfComponent`:**
   - Se aplico `scrollbar-gutter: stable` en `.visor` para impedir que la aparicion o desaparicion de la barra de desplazamiento altere el ancho util.
   - Se establecio una altura minima reservada de 480 px en `.papel` y en el estado de carga (`.carga-inicial`, `.esqueleto`).
   - El esqueleto de carga se reubico dentro del contenedor `.papel`, mostrandose unicamente durante la carga inicial (`cargando() && !listo()`).
   - En redibujados posteriores (cambios de zoom, cambios de pagina o redimension de ventana), el lienzo previo se mantiene visible y no se oculta (`listo` no se reinicia a `false`), eliminando por completo los layout shifts y parpadeos.
   - El `ResizeObserver` fue dotado de un umbral de tolerancia (> 4 px) y debouncing con `requestAnimationFrame` (`cancelAnimationFrame` en limpieza), evitando invocaciones redundantes durante ciclos de renderizado.

2. **Cache estable y ciclo de vida de URLs en `BotonPdfComponent`:**
   - Se anadio una cache en memoria indexada por la clave de version (`referencia`).
   - Si el usuario vuelve a abrir el PDF del mismo pedido (misma `referencia`), se reutiliza el archivo en memoria sin llamar de nuevo a `cargar()`.
   - Se crea y enlaza la URL de objeto (`URL.createObjectURL(archivo.contenido)`), y se garantiza su liberacion con `URL.revokeObjectURL` al cambiar de referencia o destruir el componente (`onDestroy`).
   - `cerrarVista()` oculta el modal sin destruir la cache valida.

3. **Deduplicacion en las consultas reactivas de Dexie (`observar`):**
   - En `pedidos-locales.ts`, `cotizaciones-locales.ts` y `notas-venta-locales.ts`, el metodo `observar` compara la huella de la ficha (`id`, `version`, `revision_local`, `pendiente`, `revisar`, `folio_local`, `detalle`) antes de emitir, descartando notificaciones identicas provocadas por operaciones de sincronizacion de fondo.

4. **Estabilizacion de senales en pantallas de venta:**
   - En `PedidoPage`, `CotizacionPage` y `NotaVentaPage`, el efecto de precarga de PDF local solo altera `pdfPreparado` cuando faltan los datos o no hay permiso; si ya esta preparado, no alterna entre `false` y `true`.
   - Se anadio comparador de igualdad `{ equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) }` a `CotizacionPage.datos`.

## 3. Archivos modificados

- `apps/app/src/app/features/ventas/archivo-pdf.ts`: definicion de propiedad opcional `url?: string` en `ArchivoPdf`.
- `apps/app/src/app/features/ventas/boton-pdf.component.ts`: cache por referencia, generacion unica, reutilizacion, y revocacion de URLs con `URL.revokeObjectURL`.
- `apps/app/src/app/features/ventas/boton-pdf.component.spec.ts`: pruebas unitarias de no-regeneracion por version identica, invalidacion y revocacion de URL.
- `apps/app/src/app/features/ventas/lector-pdf.component.ts`: altura reservada en `.papel`, esqueleto interno, preservacion de lienzo en redibujados y debouncing de `ResizeObserver`.
- `apps/app/src/app/data/pedidos-locales.ts`: deduplicacion de emisiones en `observar`.
- `apps/app/src/app/data/pedidos-locales.spec.ts`: prueba unitaria de deduplicacion ante escrituras ajenas en Dexie.
- `apps/app/src/app/data/cotizaciones-locales.ts`: deduplicacion de emisiones en `observar`.
- `apps/app/src/app/data/notas-venta-locales.ts`: deduplicacion de emisiones en `observar`.
- `apps/app/src/app/features/ventas/pedido.page.ts`: proteccion contra alternancia espuria en `pdfPreparado`.
- `apps/app/src/app/features/ventas/cotizacion.page.ts`: comparador de igualdad en `datos` y proteccion en `pdfPreparado`.
- `apps/app/src/app/features/ventas/nota-venta.page.ts`: proteccion contra alternancia espuria en `pdfPreparado`.

## 4. Como verificar

1. **Pruebas automatizadas:**
   - `pnpm --filter app test`: 117 suites y 1,082 pruebas verdes.
   - `pnpm lint`: validacion de ESLint y Prettier sin errores.
   - `pnpm check:emoji`: cero emojis en el repositorio.
   - `pnpm --filter app typecheck`: chequeo de tipos estricto con `ngc` sin errores.
   - `pnpm test`: suite completa del monorepo (shared, app, api) verde.

2. **Comprobacion en el navegador (PWA y Android):**
   - Abrir un pedido en `/ventas/pedidos/:id`.
   - Pulsar "Ver PDF": el modal se abre de forma inmediata, muestra el contenedor con altura reservada y el lienzo se pinta una sola vez sin parpadeos ni ciclos continuos.
   - Comprobar en DevTools Performance: cuando la vista esta estatica, el hilo principal permanece inactivo sin rafagas de Animation frame ni Layout shifts.
   - Cerrar el visor y volver a pulsar "Ver PDF": la apertura es instantanea y no se genera una nueva peticion ni un nuevo Blob.
   - Probar redimensionando la ventana: el visor se adapta de forma fluida con `requestAnimationFrame` sin bucles infinitos.

## 5. Riesgos detectados en otras pantallas que muestran documentos

1. **Cotizaciones (`/ventas/cotizaciones/:id`):**
   - Compartia el mismo `BotonPdfComponent` y `LectorPdfComponent`. Ademas, su senal `datos` no deduplicaba objetos por valor y su efecto `pdfPreparado` alternaba a `false` en cada refresco. Ambas situaciones quedaron resueltas con esta intervencion.

2. **Notas de venta (`/ventas/notas-venta/:id`):**
   - Compartia el mismo visor e intercambiaba `pdfPreparado.set(false)`. Quedo protegido con los mismos criterios.

3. **Detalle ARCO en Ajustes (`/ajustes/privacidad/:id`):**
   - Emplea `BotonPdfComponent` con `ambito="privacidad"` y `referenciaPdf()`. Gracias a las mejoras en `BotonPdfComponent` y `LectorPdfComponent`, se beneficia directamente de la cache de URLs, la revocacion limpia y la eliminacion de layout shifts en el visor.
