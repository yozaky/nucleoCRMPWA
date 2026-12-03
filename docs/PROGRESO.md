# Progreso de Núcleo

## Punto de retoma (2026-12-03)

- T9.8f HECHA. El acceso con contraseña y `/me` funcionan mientras se aplica la migración de la foto de Google. En `nucleo_test` se reprodujo el error `P2022` con la columna ausente y se comprobó HTTP 200 en el acceso, el perfil y la apertura directa de `/inicio` con sesión. Al restaurar la columna, `/me` devolvió la foto. Pasaron 18 pruebas de acceso, foto y recuperación. Commit local en `git log -1 --grep=T9.8f`. Falta comprobar la cuenta de evaluación tras publicar la API y actualizar la evidencia del documento.
- T-NEG.4a HECHA. Ajustes muestra los datos y el logo en paneles adaptables. Cobros y captura de ventas usan campos tonales con foco visible. Pasaron 1158 pruebas de app y nueve recorridos de Playwright, incluidos el cambio de moneda, el logo y la reconexión de Cobros. Se revisaron [30 capturas](capturas/T-NEG.4a/) con axe. Commit local en `git log -1 --grep=T-NEG.4a`.
- T-NEG.4b HECHA. Ventas y Cobros distinguen las acciones de PDF, descarga, compartir, imagen, copiar y WhatsApp con Ionicons y etiquetas. La cotización conserva el folio en una línea y muestra WhatsApp junto a Ver PDF. Pasaron los recorridos de descarga y compartir, de WhatsApp y de Cobros. Se revisaron [24 capturas](capturas/T-NEG.4b/) con axe. Commit local en `git log -1 --grep=T-NEG.4b`.
- Punto de retoma. Los cambios de interfaz e iconos están en `main`. Con la app y la API compiladas, ejecuta `node scripts/negocio-ajustes.e2e.mjs`, `node scripts/cotizaciones-whatsapp-ui.e2e.mjs` y `node scripts/cotizaciones-pdf-ui.e2e.mjs` para repetir los recorridos. La acción Compartir PDF aparece cuando el sistema permite compartir archivos. Se verificó con una simulación del menú del sistema en Chromium.
- T-NEG.2f HECHA. El Panel y los totales locales usan una sola moneda. Chromium verificó en el Panel y el corte del día un total de USD 65.20 al coexistir con una nota en MXN; se revisaron [seis capturas del Panel](capturas/T-NEG.2f/) con axe. Las integraciones de cobranza confirmaron que al cambiar de EUR a MXN cada consulta trae sus propios saldos. Commit local en `git log -1 --grep=T-NEG.2f`.
- T-NEG.2g HECHA. Los avisos, el texto preparado para WhatsApp y el registro de cobro conservan la moneda de la nota. Chromium verificó una nota en USD en un negocio configurado en MXN y se revisaron [seis capturas](capturas/T-NEG.2g/) con axe. Pasaron 27 integraciones de Panel y Cobros, incluidas las de privilegios al restaurar los permisos mínimos en la base local `nucleo_test`. Commit local en `git log -1 --grep=T-NEG.2g`.
- T-NEG.2h HECHA. El catálogo y la ficha muestran la moneda correspondiente a precios, saldos y documentos. Chromium comprobó un precio de EUR 120.50 desde su captura hasta el catálogo. Se corrigió el contraste del selector de vista y se revisaron [seis capturas](capturas/T-NEG.2h/) con axe. Pasaron 1158 pruebas de app, 514 de API y 1147 compartidas. Commit local en `git log -1 --grep=T-NEG.2h`.
- T-NEG.2e HECHA. Se puede elegir MXN, USD o EUR en Datos y logo del negocio. Chromium comprobó que una venta nueva tomó USD y una anterior conservó MXN, con estados de cuenta separados. Se revisaron [seis capturas](capturas/T-NEG.2e/) con axe. Pasaron 1158 pruebas de app y 32 pruebas HTTP. Commit local en `git log -1 --grep=T-NEG.2e`.
- Punto de retoma. Perfil del negocio, logo, moneda y foto de Google listos en `main`. Para publicar esta revisión, aplica las migraciones `202612020001_foto_google`, `202612020002_moneda_documentos` y `202612020003_moneda_pagos`, y despliega la API y la PWA. Las migraciones se verificaron en `nucleo_test`. Para repetir los recorridos de moneda, ejecuta `node scripts/moneda-negocio.e2e.mjs` y `node scripts/moneda-catalogo.e2e.mjs` con la app y la API compiladas. Los recorridos de Cobros, incluido el de reconexión, pasaron sus 12 pruebas.

## Punto de retoma (2026-12-02)

- T-NEG.2d2 HECHA. Listas, detalle, PDF y comprobantes muestran la moneda del documento. Pasaron 1147 pruebas compartidas, incluida una nota en USD con centavos exactos, y se revisaron [24 capturas](capturas/T-NEG.2d/) con axe. Commit local en `git log -1 --grep=T-NEG.2d2`.
- T-NEG.2d1 HECHA. Los formularios y la copia local conservan la moneda de la captura. Pasaron seis recorridos de nota de venta. Commit local en `git log -1 --grep=T-NEG.2d1`.
- T-NEG.2c HECHA. Cobros y estado de cuenta filtran los movimientos y saldos por moneda, también sin internet. Se verificó un corte local con dos monedas, el recorrido offline y [doce capturas](capturas/T-NEG.2c/) con axe. Pasaron 72 pruebas de app. Commit local en `git log -1 --grep=T-NEG.2c`.
- T-NEG.2b HECHA. La API separa los saldos por moneda y protege las aplicaciones de pago con una validación en PostgreSQL. Una prueba verificó que un abono en MXN actualiza únicamente el saldo en MXN al coexistir con USD. Pasaron 21 integraciones, incluidas cobranza, cancelación, panel y verificación de saldos. Las dos comprobaciones de privilegios adicionales se validaron en T-NEG.2g. Commit local en `git log -1 --grep=T-NEG.2b`.
- T-NEG.2a HECHA. La API asigna la moneda del negocio a nuevas cotizaciones, pedidos y notas. Las ediciones y conversiones conservan la moneda original. Pasaron 40 integraciones de ventas, incluida una cotización nueva en USD con un historial en MXN. Migración comprobada en `nucleo_test`. Commit local en `git log -1 --grep=T-NEG.2a`.
- T-NEG.1 HECHA. Ajustes permite editar el perfil y el logo del negocio activo. Playwright verificó el guardado, la recarga, el aislamiento entre empresas y la consulta de vendedor. Se revisaron [seis capturas](capturas/T-NEG.1/). Commit local en `git log -1 --grep=T-NEG.1`. Para repetir la prueba con la API y la app compiladas, ejecuta `node scripts/negocio-ajustes.e2e.mjs --capturas`.
- T-NEG.3 HECHA. La sesión de Google guarda la foto de un origen admitido. Ajustes y el menú lateral la muestran y usan iniciales si no carga. Pasaron nueve pruebas de autenticación y el recorrido Chromium con foto sintética. Se revisaron [seis capturas](capturas/T-NEG.3/). Migración comprobada en `nucleo_test`. Commit local en `git log -1 --grep=T-NEG.3`.
- T7.6q HECHA. El resumen de Cobros, las notas vencidas y los estados de cuenta usan el último corte completo guardado en el dispositivo. Al reconectar se consultan los saldos vigentes y se vuelven a cargar cuando la sincronización aplica cambios. Chromium verificó la primera apertura sin red, los filtros y el cambio de $60.06 a $20.02 al confirmar un solo abono. Pasaron 1158 pruebas de la app, 54 de scripts y nueve E2E de Cobros. Se revisaron [doce capturas](capturas/T7.6q/) con axe sin incidencias graves. Commit local en `git log -1 --grep=T7.6q`.
- T7.6p HECHA. La PWA prepara Cobros para cuentas autorizadas. Chromium abrió por primera vez el módulo y el historial sin red, eligió un cliente, guardó un recibo local y confirmó un solo cobro al reconectar. Pasaron nueve E2E, 1155 pruebas de la app y 54 de scripts. Se revisaron [seis capturas](capturas/T7.6p/) con axe sin incidencias graves. El commit local se localiza con `git log -1 --grep=T7.6p`.
- Punto de retoma. Tras publicar la PWA, completa una sincronización con una cuenta autorizada y corta internet para verificar el resumen y un estado de cuenta. En local, compila con `pnpm --filter app build` y ejecuta `node --test --test-concurrency=1 scripts/cobranza-ui.e2e.mjs scripts/pago-local-formulario.e2e.mjs scripts/pagos-locales-ui.e2e.mjs` con la API compilada y `nucleo_test` preparado.
- T9.8c HECHA. Los dos Dockerfiles informan el avance estimado por etapa. `pnpm docker:build` confirmó el 100 % después de cargar la imagen principal, también al reutilizar la capa de dependencias. Un builder inexistente devolvió error sin anunciar éxito. Pasaron lint, tipos, detector y 54 pruebas de scripts. BuildKit validó el Dockerfile de Compose y `docker compose config` pasó. La prueba de construcción de Compose llegó al empaquetado y se canceló tras quedar detenida en Docker Desktop. El commit local se localiza con `git log -1 --grep=T9.8c`. Falta comprobar los registros en Dokploy tras publicar esta revisión. [Instrucciones](../infra/README.md#avance-al-construir-la-imagen-de-la-api).
- T3.3f HECHA. Bootstrap y pull reúnen cabeceras, partidas y aplicaciones por lote. El tope subió de cinco a 25 registros por página. Pasaron 96 integraciones con PostgreSQL y 513 pruebas de la API. El commit local se localiza con `git log -1 --grep=T3.3f`. Falta medir la revisión en Dokploy después de desplegarla.
- T3.3g HECHA. La descarga inicial terminó en 20 de 20 dispositivos locales con p95 de 1.20 s. En la ráfaga de 40 desde una IP, las descargas iniciales encontraron el límite HTTP 429. La descarga incremental de una página terminó en 40 de 40 con p95 de 0.48 s. El commit se localiza con `git log -1 --grep=T3.3g`. La capacidad del servidor desplegado sigue por medir con cuentas sintéticas. [Procedimiento](../infra/README.md#medir-la-capacidad-de-sincronización).
- T3.3h HECHA. Estado de guardado muestra el porcentaje estimado, los paquetes confirmados y los que faltan. Chromium confirmó la reanudación tras cerrar la PWA, el reintento HTTP 500 y el 100 % con cero paquetes pendientes. Se revisaron [seis capturas](capturas/T3.3h/) en tres tamaños y dos temas, con axe sin incidencias graves. Pasaron 1155 pruebas de la app, 513 de la API y 17 integraciones de lectura. El commit se localiza con `git log -1 --grep=T3.3h`.
- Punto de retoma. API y PWA listas en commits locales de `main`. Después de desplegar ambas, compara los tiempos y mide la capacidad del servidor con el procedimiento de T3.3g. Los tiempos locales sirven como referencia.

## Punto de retoma (2026-12-01)

- T9.7g HECHA. La terminal muestra avance estimado por etapa y pasos procesados cada 15 segundos. El 100 % se emite tras la confirmación de PostgreSQL. El commit local se identifica con `git log -1 --grep=T9.7g`.
- Verificación y retoma de T9.7g. Pasaron siete integraciones con cargas nuevas, actualizaciones, repeticiones, espera sin respuesta y confirmación pendiente. Lint, tipos, detector y compilación aprobados. Para ver el porcentaje en Dokploy queda pendiente desplegar la API y ejecutar el mismo comando. [Instrucciones de carga](../infra/README.md#cargar-la-demostración-desde-dokploy).

- T9.7f HECHA. El diagnóstico en Dokploy pasó para la cuenta y su base. La carga en curso terminó cerca del límite de diez minutos sin que apareciera la demo. La transacción ahora tiene hasta 25 minutos y el CLI muestra el tiempo transcurrido cada 15 segundos. El commit se localiza con `git log -1 --grep=T9.7f`.
- Verificación y retoma de T9.7f. Pasaron lint, tipos, detector, compilación y seis integraciones, incluida una conexión sin respuesta con la etapa visible y salida acotada. Falta desplegar el commit y repetir la carga en el contenedor de la API. Para verificar en local tras compilar, ejecuta `node --test --test-concurrency=2 scripts/db-seed-demo.integration.mjs scripts/db-seed-demo-cli.integration.mjs`.

- T9.7e HECHA en `79c3848`. La carga de demostración informa cada etapa, ofrece `--diagnostico` de solo lectura y limita las esperas.
- Verificación de T9.7e. Pasaron 514 pruebas de la API y cinco integraciones de la demo. Una conexión de prueba que dejó de responder después de aceptar la sesión reprodujo la espera de la versión anterior. El diagnóstico nuevo terminó con un error y mostró la etapa en 26 segundos. Repite las integraciones con `node --test --test-concurrency=1 scripts/db-seed-demo.integration.mjs scripts/db-seed-demo-cli.integration.mjs` tras compilar la API.
- T9.7e se verificó por SSH en el contenedor web de Dokploy. La API tenía el comando actualizado y `--diagnostico` pasó. El resultado de la carga en curso quedó registrado en T9.7f. [Instrucciones de carga](../infra/README.md#cargar-la-demostración-desde-dokploy).

- T-SUS.8f HECHA. La PWA confirma el pago al regresar de Stripe y actualiza el plan y los módulos al renovar la sesión. El commit local está en `main` y se localiza con `git log -1 main -- apps/app/src/app/features/ajustes/pago-suscripcion.component.ts`. Para usar el cambio en la demo pública queda pendiente desplegar la PWA en Dokploy.

- T3.3e HECHA en `f1ab574`. La sincronización web sigue en una pestaña oculta mientras el navegador la ejecuta. Chrome conserva las páginas confirmadas al cerrar y reabrir. Un HTTP 500 reintenta la página pendiente con el mismo cursor.
- Verificación de T3.3e. Pasaron la compilación de la app y la API, `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`, 1154 pruebas de la app, 17 integraciones de lectura y dos recorridos con la API real. Repite el cierre y la reapertura con `node --test scripts/sync-continuidad.e2e.mjs` tras compilar. La corrección queda lista para verificar en el despliegue.

- T9.8a EN CURSO. Versión, revisión y fecha de compilación de la API en salud y arranque. La comprobación HTTP del artefacto compilado devolvió los tres datos y `Cache-Control: no-store`.
- T9.8b EN CURSO. Ajustes → Ayuda muestra la versión, la revisión y la fecha de compilación de la app. Pasaron `pnpm typecheck`, las 17 pruebas de salud y versión, las seis combinaciones de Playwright con [capturas revisadas](capturas/T9.8/) y la generación del manifiesto Android de depuración con `versionName` 1.0.0. Docker Compose transmite la revisión. Falta construir la imagen con el motor Docker activo. El lint global solo reportó el formato de `qodana.yaml`, que ya estaba pendiente. Los cambios quedan sin commit a solicitud del usuario.

- T0.6a HECHA. La plantilla de pull requests tiene una sección opcional para adjuntar imágenes y una indicación para revisar la vista previa. El commit local está en `main` y se localiza con `git log -1 main -- .github/pull_request_template.md`. GitHub usará la plantilla cuando el cambio llegue a su rama predeterminada. Sigue T9.1 en el plan de producto.

- T9.7d HECHA en `48749fc`. El mismo comando de Dokploy completa fotos y vínculos de cotizaciones de la carga original. En la demo local se asociaron seis cotizaciones y una segunda ejecución reportó cero cambios. Pasaron 17 integraciones de demo y cotizaciones, tipos y lint con la exclusión previa de Qodana.
- Punto de retoma de T9.7d. Los cambios están en la rama local `codex/actualizar-demo-existente`. Para habilitarlos en producción, aplica la migración `202612010001_vinculos_demo_existente`, despliega la API y usa el correo original de la demo. Dos comprobaciones históricas de permisos `DELETE` en la base de pruebas fallan debido al permiso amplio del entorno local. La migración nueva no cambia permisos sobre tablas.

- T9.7c HECHA en `859fac7`. El comando de demostración carga fotos en 83 artículos y deja nueve fondos de prueba en una demo nueva. Pasaron tres integraciones y el comando de producción contra PostgreSQL aislado. La demo local recibió las fotos una sola vez.
- T-UX.13a HECHA en `5139629`. Nuevo producto prioriza nombre y precio, muestra el stock mínimo al activar el control y permite guardar una foto en la misma captura. Para verificar, compila la app y ejecuta `node scripts/nuevo-producto-ui.e2e.mjs --capturas`. Se revisaron las seis capturas en claro y oscuro.
- T-UX.13b HECHA en `cf18362`. El selector de productos muestra foto, SKU, unidad y precio para cotizaciones, pedidos y notas de venta. Se revisaron seis capturas en claro y oscuro.
- T-UX.13c HECHA en `80dc131`. Posibles ventas muestra los artículos de la última cotización asociada y precarga el cliente al cotizar desde el tablero. Las demos nuevas incluyen seis cotizaciones vinculadas.
- Para verificar, compila la app y la API y ejecuta `node scripts/posibles-ventas-productos.e2e.mjs --capturas`. Pasaron el recorrido de cotización con foto y fondo de prueba, la revisión en tres tamaños y dos temas del tablero y del selector, los seis recorridos de oportunidades sin conexión, las tres integraciones de la demo, 39 pruebas unitarias y los recorridos de catálogo, inventario y alta con foto.
- T-UX.12a HECHA en `3a04c57`. Productos presenta una galería inicial y una vista de lista o tabla. Pasaron la carga privada desde teclado, la recuperación de miniaturas, búsqueda, orden, paginación, lectura sin conexión y revisión de seis capturas con axe.
- T-UX.12b HECHA en `69bbcf1`. Inventario usa una galería con fotos compartidas con Productos, existencias y alertas. La vista Lista conserva la tabla de escritorio y el historial se abre desde el nombre del producto.
- Para verificar ambas vistas, compila la app y ejecuta `node scripts/catalogo-galeria.e2e.mjs --capturas`. Se revisaron doce capturas en claro y oscuro. Pasaron las pruebas de fotos privadas, búsqueda, paginación, almacenes, roles, consulta sin conexión y el flujo de entrada, venta y conteo. Pasaron 35 pruebas unitarias de catálogo e inventario y la verificación de tipos.
- Punto de retoma. Sigue T9.1. Quedan los cambios locales previos de `.github/workflows/deploy-prod.yml` y `qodana.yaml`. El lint pasó con la exclusión local de formato de `qodana.yaml`.
- T9.7b HECHA en `eefd901`. El paquete de la API incluye `node /app/dist/demo/cargar-produccion.js --correo 'cuenta@example.test'`. La cuenta verificada recibe un negocio separado o, si ya tiene una demo, una ampliación única de 44 registros principales con ventas recientes. [Instrucciones de Dokploy](../infra/README.md#cargar-la-demostración-desde-dokploy).
- Se validó el paquete de producción con PostgreSQL aislado. Dos ejecuciones concurrentes devolvieron la misma empresa y la cuenta y el negocio previo conservaron sus datos. La demo local recibió la ampliación y conservó el mismo identificador al repetir el comando. Pasaron las tres integraciones de la demo, 509 pruebas de la API, tipos y lint con la exclusión local de `qodana.yaml`.
- Pendiente operativo de T9.7b. El comando quedará disponible en Dokploy al desplegar la revisión que lo incluye. Los archivos locales de despliegue y Qodana que ya tenían cambios siguen fuera de los commits. La tarea de producto siguiente es T9.1.
- T9.7 HECHA en `30e3b76`. `pnpm db:seed:demo --correo demo.nucleo@example.test` identifica el negocio de práctica cargado en `nucleo_dev`. Cambia el correo para cargar otra cuenta verificada. Consulta [DEMO.md](DEMO.md) para el recorrido y el CSV de ejemplo.
- Se comprobó con la cuenta de práctica el inicio de sesión, el panel, un PDF real y la sincronización inicial. Pasaron 22 integraciones y 509 pruebas de API. La carga conserva los negocios existentes y se revierte completa si falla.
- Cambios locales previos fuera de T9.7. `.github/workflows/deploy-prod.yml` y `qodana.yaml`. Para verificar el formato del repositorio se excluyó `qodana.yaml`, que Prettier marcó.
- Sigue T9.1, pruebas transversales. La carga de demostración está disponible en el commit local de `main`.

Última actualización: 2026-11-28 · 5 componentes de retención integrados en páginas existentes (rama `feat/one-ui-9`)

## Estado actual

- Rama de trabajo: `feat/one-ui-9` (creada desde `main` `fe181c2`).
- Alcance completado en One UI 9:
  - Tokens `--oui-*` y paletas AA claro/oscuro + tema **AMOLED** en `apps/app/src/theme/tokens.css`, `apps/app/src/global.css`, `apps/app/src/app/core/tema.service.ts` e `index.html` (con hash CSP actualizado en `infra/Caddyfile` y recursos nativos Android regenerados).
  - Fondo de los módulos configurable entre **Punteado** (por defecto) y **Glass** desde `TemaService`, `index.html` y `/ajustes/tema`.
  - Utilidades `ejecutarFlip` y `[nuRipple]` en `apps/app/src/app/shared/motion-ui.ts` y transición opaca entre módulos sin mostrar la vista anterior.
  - Layout y navegación (`layout.component.ts` / `.css`) con efecto `.oui-glass`, barra inferior móvil con píldora y salto `--oui-spring`, y soporte AMOLED.
  - Sub-módulo dedicado `/ajustes/tema` (`tema.page.ts`) con personalización One UI 9 en 2 columnas, sliders corregidos y **Vista previa en vivo** en móvil y escritorio + galería en `/dev/estilos`.
  - Inicio (`inicio.page.ts`) con tarjeta **Tareas de hoy** estilo One UI 9 (`tareas-inicio.component.ts`) en la columna derecha, reloj y contador regresivo en vivo, **cruceta (`+`)** para crear tareas (`nueva-tarea-modal.component.ts`), persistencia de vista preferida (`Mi jornada` o `Resumen del mes`) en `localStorage` y atajos de teclado (`/` buscador, `Alt+V` venta rápida, `Alt+R` cambiar vista). El **Calendario de tareas** (`calendario-tareas.component.ts`) permanece en Resumen.
  - Formularios de tareas (`nueva-tarea-modal.component.ts` y `tareas.page.html`) con botones segmentados en píldora para prioridad (`prioridad-botones.component.ts`) y selector de fecha y hora One UI 9 con `ion-datetime` (`fecha-hora-campo.component.ts`).
  - Gráfica de ventas en Resumen (`ventas-panel.component.ts` / `.css`) mejorada con curva suavizada, degradado, selector Curva/Barras, tooltip interactivo por día y tarjetas de promedio diario, mejor día y días con venta.
  - Modal de Nuevo Cliente (`cliente-formulario.page.*`) rediseñado estilo One UI 9 en dos pestañas compactas con botones segmentados para Tipo/Etapa y pie fijo `.nu-modal-pie`.
  - Mejoras y 10 acciones de retención en CRM, Ventas, Productos, Cobranza e Inventario:
    1. **Productos más vendidos (Top 5)** (`top-productos-panel.component.ts`) en Inicio y Resumen del mes.
    2. **Clientes frecuentes (Top 5)** (`top-clientes-crm.component.ts`) en Clientes y Resumen del mes.
    3. **Copiar texto estructurado para WhatsApp** (`boton-texto-whatsapp.component.ts`) en cotizaciones y notas de venta, complementando al comprobante visual PNG (`comprobante-visual.ts` / `boton-comprobante-visual.component.ts`).
    4. **Calculadora rápida de margen e IVA (16 % / 8 % / Exento)** (`calculadora-precio.component.ts`) en Productos.
    5. **Venta rápida directa desde Ficha de cliente** (`venta-rapida-modal.component.ts` con `clienteInicialId` en `cliente-detalle.page.*`).
    6. **Exportación a CSV compatible con Excel (UTF-8 con BOM)** (`exportar-csv.ts`) en Productos, Clientes, Notas de venta y Cobranza, respetando el permiso `datos.exportar`.
    7. **Semáforo y tramos de antigüedad de saldos** (`Con vencido`, `Al corriente`, `Saldo a favor`, `1 a 15`, `16 a 30` y `+30` días) en `cobranza.page.ts`.
    8. **Lista de resurtido rápido** (`resurtido-modal.component.ts`) en `existencias.page.*` para productos bajo el mínimo, con ajuste de piezas, descarga CSV y copia para WhatsApp.
    9. **Corte del día imprimible y compartible** (`corte-dia-modal.component.ts`) desde `resumen-dia-inicio.component.ts`, con desglose de ventas y cobros por método de pago.
    10. **Atajos rápidos de teclado y persistencia de vista preferida** en `inicio.page.ts` y `buscador-inicio.component.ts`.
  - Módulos Panel, Ventas, Cobranza, CRM, Inventario, Productos, Importaciones, Notificaciones, Ajustes y Acceso adaptados al sistema visual One UI 9 conservando el 100 % de las etiquetas `<ion-*>` y cero emojis.
  - Sincronización (`motor-sync.ts`, `sync.service.ts`, `sync.page.ts`): stepper visual de 3 etapas, barra de progreso determinada con porcentaje al subir cambios y contadores en vivo por página/registros al descargar.
  - Documentación principal (`README.md`) actualizada con los flujos One UI 9, herramientas de retención y versiones reales del stack (Angular 21, Ionic 9, Capacitor 8).

## Punto de retoma (2026-11-28)

- **Rama:** `feat/one-ui-9`.
- **Estado:** 5 componentes de retención integrados y verificados (commit `1839bbc`):
  - `MetaVentasComponent` y `FavoritosInicioComponent` en `inicio.page.ts`.
  - `ResumenCompartibleComponent` en `resumen-dia-inicio.component.ts`.
  - `RecordatorioWhatsappComponent` en `cobranza.page.ts`.
  - `DuplicarDocumentoService` con botones en `cotizacion.page.ts` y `nota-venta.page.ts`.
  - Botón "Fijar favorito" en `cliente-detalle.page.html`.
- **Verificacion:** `pnpm format`, `pnpm check:emoji`, `pnpm lint`, `pnpm -r --if-present typecheck` y `pnpm --filter app build` completados con salida 0.
- **Decisiones pendientes:** ninguna.
- **Siguiente paso sugerido en esa sesión:** revisar cambios en `feat/one-ui-9` o fusionar PR hacia `main` si el usuario lo indica.

## Autorización de suscripciones

| ID      | Tarea                           | Estado | Commit  | Notas                                                                                               |
| ------- | ------------------------------- | ------ | ------- | --------------------------------------------------------------------------------------------------- |
| T-SUS.0 | Autorizar cambio manual de plan | HECHA  | f9e2544 | Dueño recibe 403 en negocio propio y ajeno. Operador explícito puede aplicar el cambio y auditarlo. |

El regreso a Gratis se divide antes de implementar para verificar por separado
la autorización, el historial de datos y su acceso en la app.

| ID       | Tarea                               | Estado | Commit  | Notas                                                                    |
| -------- | ----------------------------------- | ------ | ------- | ------------------------------------------------------------------------ |
| T-SUS.1a | Vigencia e historial por API        | HECHA  | 01abbc2 | 112 integraciones, 37 pruebas API y 1145 de shared.                      |
| T-SUS.1b | Historial en Plan y uso             | HECHA  | 651524b | Cuatro E2E, diez pruebas unitarias y seis vistas revisadas con axe.      |
| T-SUS.2  | Cupo de usuarios al volver a Gratis | HECHA  | cc555fa | Suspensión y sesiones auditadas, con reactivación dentro del nuevo cupo. |

| ID       | Tarea                                   | Estado | Commit  | Notas                                                                 |
| -------- | --------------------------------------- | ------ | ------- | --------------------------------------------------------------------- |
| T-SUS.3a | Conciliar el cupo en API y consola      | HECHA  | 5e8e5b8 | Conserva la suspensión y el contrato previo al bajar a Gratis.        |
| T-SUS.3b | Registrar vigencia y gracia manualmente | HECHA  | 7693ecc | API y consola validadas, con reintentos y periodos conservados.       |
| T-SUS.3c | Cerrar el recorrido en el navegador     | HECHA  | c44a29c | Historial, descarga, suspensión y reactivación verificados en la PWA. |
| T-SUS.4  | Actualizar el plan de suscripciones     | HECHA  | 4e9c56d | Flujo manual, rol en Ajustes y requisitos previos documentados.       |

| ID       | Tarea                       | Estado | Notas                                                                     |
| -------- | --------------------------- | ------ | ------------------------------------------------------------------------- |
| T-SUS.5a | Stripe de prueba en la API  | HECHA  | `6fef987`. Checkout, renovación y cancelación verificados con PostgreSQL. |
| T-SUS.5b | Cobro de suscripción en PWA | HECHA  | Plan y uso, retorno firmado, cancelación y seis capturas con axe.         |
| T-SUS.5c | Verificar con Stripe        | HECHA  | `664e551`. Pago, webhook, vigencia y cancelación en sandbox.              |

### Preparación comercial y ampliación de ofertas

El usuario pidió continuar el plan completo en `codex/suscripciones-stripe`.
Las fichas y criterios de cada entrega están en [Tareas](TAREAS.md).

| ID         | Tarea                                        | Estado    | Notas                                                                      |
| ---------- | -------------------------------------------- | --------- | -------------------------------------------------------------------------- |
| T-SUS.6a   | Pausar altas de Stripe                       | HECHA     | `c0aca7b`. Pausa y confirmación probadas.                                  |
| T-SUS.6b   | Bandeja de eventos                           | HECHA     | `94488b0`. Persistencia, duplicados y RLS probados.                        |
| T-SUS.6c   | Procesamiento y recuperación                 | HECHA     | `fb4acde`. Worker y recuperación probados.                                 |
| T-SUS.6d   | Operación y conciliación                     | HECHA     | `549ec1f`. Consola y sandbox verificados.                                  |
| T-SUS.6e   | Renovación fallida y recuperación            | HECHA     | `aa07f22`. Gracia y cobro tardío probados.                                 |
| T-SUS.6fa  | Vigencia de captura sin conexión             | HECHA     | `b32722d`. Lectura y cola conservadas.                                     |
| T-SUS.6fa2 | Reanudar la cola al reconectar               | HECHA     | `749ae53`. Envío entre pestañas probado.                                   |
| T-SUS.6fb1 | Vínculo del reintento en la API              | HECHA     | `3db4103`. Una sustitución por rechazo.                                    |
| T-SUS.6fb2 | Reintento desde la bandeja                   | HECHA     | `ddfc16d`. Reenvío y rechazo original verificados.                         |
| T-SUS.6g   | Titularidad y seguridad del cobro            | HECHA     | Designación, reautenticación y recuperación verificadas.                   |
| T-SUS.6g1  | Designación y transferencia en API           | HECHA     | `a207367`. Confirmaciones y auditoría probadas.                            |
| T-SUS.6g2  | Confirmación para cuentas de Google          | HECHA     | `cc2c835`. Caducidad y consumo único probados.                             |
| T-SUS.6g3  | Gestión de titularidad en Ajustes            | HECHA     | `d02efc7`. Flujo y seis capturas revisadas.                                |
| T-SUS.6g4  | Continuidad del titular y recuperación       | HECHA     | Asiento y recuperación en API y consola.                                   |
| T-SUS.6g4a | Asiento del titular en Gratis                | HECHA     | `b5fa5d2`. Prioridad y sesiones verificadas.                               |
| T-SUS.6g4b | Recuperación asistida del titular            | HECHA     | `17403f7`. Permisos, cobertura y bitácora probados.                        |
| T-SUS.6g4c | Conciliar intentos abandonados               | HECHA     | `d032051`. Cierre con evidencia y auditoría.                               |
| T-SUS.6h   | Reembolsos, disputas y salida comercial      | BLOQUEADA | Revisión implementada. Falta la aprobación de producción.                  |
| T-SUS.6ha  | Registrar reversiones confirmadas            | HECHA     | `24b1eb1`. Duplicados, cobertura y aviso probados.                         |
| T-SUS.6hb  | Revisar reversiones y documentar operación   | HECHA     | `81db168`. Resolución, concurrencia y permisos probados.                   |
| T-SUS.6hc  | Aprobaciones para cobros reales              | BLOQUEADA | Emisor, textos legales, distribución y entorno final.                      |
| T-SUS.7a   | Catálogo de ofertas                          | HECHA     | Publicación, selección e historial verificados.                            |
| T-SUS.7a1  | Versionar las ofertas en PostgreSQL          | HECHA     | `49445ef`. Montos, vigencias e historial protegidos.                       |
| T-SUS.7a2  | Consultar y contratar una oferta publicada   | HECHA     | `361b920`. Versión persistida hasta el cobro.                              |
| T-SUS.7b   | Ofertas mensuales y anuales                  | HECHA     | Seis ofertas en sandbox y selector probado.                                |
| T-SUS.7b1  | Publicar y verificar en el sandbox           | HECHA     | `20c2045`. Seis Checkouts verificados en el sandbox.                       |
| T-SUS.7b2  | Elegir plan y periodicidad en la PWA         | HECHA     | `3fe40c3`. Contratación anual y capturas verificadas.                      |
| T-SUS.7c   | Cambios y modalidades adicionales            | BLOQUEADA | Cambio al renovar entregado. Modalidades opcionales pendientes.            |
| T-SUS.7c1  | Preparar la solicitud de cambio              | HECHA     | Acceso, oferta y fecha verificados en 16 integraciones.                    |
| T-SUS.7c2  | Programar el cambio en Stripe                | HECHA     | Programación idempotente y cancelación verificadas en Stripe.              |
| T-SUS.7c3  | Conciliar la renovación programada           | HECHA     | Pago tardío, duplicados e historial verificados.                           |
| T-SUS.7c4  | Gestionar el cambio desde Plan y uso         | HECHA     | Selector, seguimiento y pago verificados en Playwright.                    |
| T-SUS.7c5  | Modalidades adicionales aprobadas            | BLOQUEADA | Faltan las reglas de prorrateo y cobro diferido.                           |
| T-SUS.7d1  | Sesiones y conciliación del portal de Stripe | HECHA     | Sesión alojada y renovación con la tarjeta nueva verificadas en Stripe.    |
| T-SUS.7d2  | Recuperar el método de pago desde Plan y uso | HECHA     | `c2021c5`. Regreso del portal y cobertura verificados en Playwright y axe. |

### Stripe en producción

| ID       | Tarea                                                    | Estado    |
| -------- | -------------------------------------------------------- | --------- |
| T-SUS.8a | Separar la operación de Stripe de prueba y de producción | HECHA     |
| T-SUS.8b | Publicar los nuevos precios y mostrar el ahorro anual    | HECHA     |
| T-SUS.8d | Usar Stripe de prueba en el sitio de demostración        | HECHA     |
| T-SUS.8e | Activar la demostración en Dokploy                       | HECHA     |
| T-SUS.8f | Actualizar plan y permisos al confirmar el pago          | HECHA     |
| T-SUS.8c | Configurar la cuenta real y verificar el entorno final   | BLOQUEADA |

T-SUS.8b en `7455c50` actualizó la tarifa de catálogo y publicó las seis ofertas en el sandbox. Stripe verificó los totales y el segundo intento conservó las seis versiones. El recorrido anual pasó con axe y se revisaron [las seis capturas](capturas/T-SUS.8b/).

T-SUS.8a en `7675ef0`: la separación de modos pasó las 11 integraciones de facturación, incluida la compra real simulada, y 81 pruebas de configuración. La cuenta real sigue pendiente de verificación por parte de su titular.

#### Punto de retoma de Stripe

- En T-SUS.8d pasaron 82 pruebas de configuración, 13 integraciones de facturación y catálogo y el recorrido `node scripts/suscripciones-ofertas.e2e.mjs --demo-desplegada --capturas`. Se revisaron [las seis capturas](capturas/T-SUS.8d/) y pasó `pnpm typecheck`. El lint global solo reportó el formato previo de `qodana.yaml`.
- El túnel y la API devolvieron HTTP 200. Se aplicaron las 17 migraciones pendientes en Supabase, y Stripe verificó el total de las seis ofertas publicadas en la base del servidor.
- El servicio Compose `nucleo-worker` quedó desplegado en Dokploy con la imagen de la API y sin puertos públicos. Docker lo mostró en ejecución y PostgreSQL registró cuatro trabajos `stripe_procesar` completados durante la comprobación.
- T-SUS.8e verificó el pago de prueba de Crece mensual en la PWA desplegada. La API aceptó la firma con HTTP 204, se habilitó el destino del sandbox y Stripe reenvió `invoice.payment_succeeded`. Al usar **Consultar pago**, la PWA mostró Crece activo, confirmó el cobro de $578.84 MXN e incluyó Ventas y cobros e Inventario.
- T-SUS.8f consulta cada cuatro segundos durante dos minutos al volver de Stripe y cada treinta segundos después, mientras sigue abierta la vista Plan y uso. Al confirmar el pago se renueva la sesión para habilitar los módulos del plan. El botón de consulta queda disponible después de la espera inicial.
- Para verificar T-SUS.8f, compila la app y la API. Ejecuta `node scripts/suscripciones-ofertas.e2e.mjs --demo-desplegada --capturas` y `node --test --test-concurrency=1 scripts/suscripciones-stripe.e2e.mjs scripts/suscripciones-portal.e2e.mjs scripts/suscripciones-cambio.e2e.mjs`. El recorrido anual comprobó que Inventario aparece en la navegación al confirmarse el pago y se revisaron [las seis capturas](capturas/T-SUS.8f/).
- T-SUS.8c sigue bloqueada hasta que el titular pueda verificar su cuenta real. Los cambios de sincronización y versionado previos siguen fuera de los commits de Stripe.

## Implementación UX aprobada

Rama `codex/mejora-visual-accesibilidad`, creada desde `413ea85`. El usuario
aprobó fase 2 y pidió esta rama el 22 nov 2026 para hacer squash después; esta
instrucción sustituye la regla anterior de commits solo en main. Sin push.
También autorizó más colores y elementos visuales; se conservan accesibilidad,
claridad, identidad y ausencia de emojis.

El 23 nov 2026 el usuario autorizó modificar AGENTS.md: paleta ampliable con
fondos suaves y varios acentos, controles de 8 a 12 px, paneles de 12 a 24 px,
sombras sutiles y elementos de apoyo inspirados en Intelly y Finexy. Se conservan
contraste AA, foco, teclado, áreas táctiles, movimiento reducido y revisión en
ambos temas. PLAN-UX.md refleja esta dirección para las tareas pendientes;
las descripciones de entregas anteriores conservan sus valores históricos.

| ID     | Tarea                | Estado | Commit  | Notas                                                                                                                                                  |
| ------ | -------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T-UX.1 | Textos centralizados | HECHA  | 701bee5 | Vocabulario común y tres pruebas nuevas; 1085 pruebas app aprobadas, tipos y detector verdes. Sin cambios visuales; adopción al revisar cada pantalla. |

### T-UX.2a: superficies y controles comunes

Estado: HECHA (`9814747`). Radios globales de 6/8 px, tarjetas
sin elevación y cuatro fondos semánticos usados en etiquetas y galería. Cincuenta
pruebas de scripts con contraste AA aprobadas; galería revisada en seis tamaños/temas,
dieciocho capturas y axe sin incidencias graves/críticas. Reparado foco del modal
de galería con CDK y cierre accesible. Las variables históricas de
sombra quedan temporalmente en `none` para conservar referencias válidas hasta
su retiro por familia en T2c. Sin ampliar este commit a todas las hojas de pantalla.

### T-UX.4a/T-UX.2b: navegación adaptable

Estado: HECHA (`14d21cd`). Lateral fijo de 768 a 1199 px compacto y completo desde
1200 px; fondos sólidos, controles de 44 px y hasta cinco destinos móviles
derivados de los permisos existentes. Se retira el menú flotante anterior.
Quince pruebas de navegación y migajas aprobadas; seis vistas con axe, teclado,
selección, modo básico, enlace denegado y desconexión. Dieciocho capturas revisadas;
se corrigió espaciado de Ionic en el lateral compacto. No se modificaron rutas,
permisos ni esquema de datos. Sigue comprobación específica de los cuatro roles.

### T-UX.4b: verificación por roles

Estado: HECHA (`64d618b`). Fixtures de desarrollo reutilizan permisos
de la semilla; veintiséis pruebas unitarias de acceso y navegación aprobadas.
Los cuatro roles pasaron veinticuatro vistas con teclado, selección, desconexión,
plan básico y axe sin incidencias graves/críticas. Treinta y seis capturas,
muestras revisadas por rol. Build de producción aprobado y comprobado sin el
selector sintético `nu_diseno_rol`. Tipos y detector aprobados. Sin modificar
autorización de producción ni rutas. Pruebas sin red usan servidor sin HMR.

### T-UX.5: navegación contextual de ventas

Estado: HECHA (`2341137`). Grupo Ventas desplegable, enlace a su
pantalla principal y segmentos móviles en las tres listas. Las secciones conservan
restricciones vigentes: Caja solo notas; Contador consulta. Doce pruebas unitarias,
24 vistas de ventas con cuatro roles y seis vistas de regresión general aprobadas.
Axe sin incidencias graves/críticas y 24 capturas revisadas. Corregida selección
de segmentos al regresar a listas conservadas por Ionic. Sin cambiar rutas ni permisos.

### T-UX.6: Posibles ventas (desglose previo)

Se divide antes de implementar para mantener cada parte por debajo de unos quince
archivos fuente. La URL, los permisos y los identificadores internos se conservan.

| ID      | Alcance                                                | Estado | Commit  |
| ------- | ------------------------------------------------------ | ------ | ------- |
| T-UX.6a | Página, navegación, vocabulario, selectores y capturas | HECHA  | 62577bd |
| T-UX.6b | Título del navegador, Inicio, plan y regresión CRM     | HECHA  | 557feef |

T6a: vocabulario central aplicado a página, botones, validación, avisos, menú y
migajas. Explicación visible requerida; vacío oculto ante error de lectura. Diez
pruebas unitarias y seis vistas con formulario, validación y axe aprobadas; doce
capturas revisadas. Regresión general de navegación en seis vistas aprobada.
Los selectores CRM conservan sus aserciones con las etiquetas nuevas. Las pruebas
CRM con API real y el título del navegador corresponden a T6b.

T6b: estrategia de títulos aplicada sin editar rutas; Inicio, plan y aviso de
acceso local usan el vocabulario común. Build completo y 1111 pruebas de app
aprobados. Seis vistas de producción con axe y dieciocho capturas revisadas;
siete E2E de CRM con API real y seis de posibles ventas sin conexión aprobados.
Selector de WhatsApp delimitado por su contenido para distinguir el modal de
bienvenida; sin modificar envío ni comportamiento. Lint, tipos y detector verdes.

### T-UX.7a: terminología por módulos (desglose previo)

| ID          | Alcance                                        | Estado | Commit      |
| ----------- | ---------------------------------------------- | ------ | ----------- |
| T-UX.7a1    | Resumen, Inicio, navegación y plan             | HECHA  | 2535bf2     |
| T-UX.7a2    | Historial de movimientos y Ajustes             | HECHA  | acb7bfb     |
| T-UX.7a3    | Listas y detalle de Cobros                     | HECHA  | 5c59de8     |
| T-UX.7a4a   | Formulario y controles de captura de cobro     | HECHA  | 1846dc7     |
| T-UX.7a4b1  | Cuenta, cobros de hoy, configuración y títulos | HECHA  | 6c051c4     |
| T-UX.7a4b2a | Referencias de registro y navegación           | HECHA  | 3de5f47     |
| T-UX.7a4b2b | Auditoría de textos y selectores restantes     | HECHA  | Este commit |

Cada módulo conserva sus URL, consultas y permisos; PDF y mensajes dirigidos al
cliente conservan Pagos. El desglose limita el tamaño de cada commit.

T7a1: Resumen en cabecera, navegación, título del navegador, Inicio, plan y
avisos internos. Veintisiete pruebas unitarias y nueve E2E con API real aprobados:
cifras, roles, descarga diferida, teclado, revocación de acceso y PWA sin conexión.
Selectores anteriores actualizados al marcado existente, sin quitar verificaciones.
Build aprobado, seis capturas revisadas y axe sin incidencias graves/críticas.
Lint, tipos y detector aprobados; sin cambios de rutas, permisos ni datos.

T7a2: vocabulario central aplicado en Ajustes, migajas, cabecera, consulta,
paginación y título del navegador. Dieciséis pruebas unitarias y dos E2E
con API real aprobados (filtros, bigint, paginación, roles y lectura sin red).
Seis capturas revisadas; axe sin incidencias graves/críticas y build aprobado.
Lint, tipos y detector verdes. URL y consultas intactas.

T7a3: Cobros, Historial de cobros y Detalle del cobro aplicados a páginas,
navegación, búsqueda, estados, cancelación y títulos. Diecinueve unitarias y
seis E2E con API real aprobados: filtros, cursor, saldos, cancelación y PDF con
roles Dueño, Caja y Contador. Veinte capturas revisadas; axe, lint, tipos, build
y detector verdes. Aserción de cierre PDF delimitada al visor y comprobada antes
y después. Registrar cobro y referencias complementarias quedan en T7a4a/b.

T7a4a: Registrar cobro, campos, recuperación y avisos internos del formulario.
Regresión ampliada por tres fallos de controles ya existentes: binding disabled
con cadena vacía (ahora booleano), preparación visual sin terminar al leer la
captura sin red y selector de archivo sin clic inicial, con identificador duplicado.
Se corrigen solo enlaces y estado de interfaz; no se modifican API, permisos,
reglas de dinero ni motor de sincronización. El control de archivo conserva su
contrato y vincula la etiqueta al input nativo; dos pruebas nuevas cubren ambos fallos.
1119 pruebas app, 21 E2E distintos de cobros/ventas y build aprobados. La elección
real del primer archivo, lectura de comprobante, respuesta perdida, recarga sin
red, abonos y ausencia de duplicados quedaron comprobados. Doce capturas
revisadas, axe sin graves/críticas. Selectores antiguos de venta adaptados al
selector de cliente y al modal de producto existentes. Lint, tipos y detector verdes.
Las referencias se dividen antes de continuar en T7a4b1/b2 para limitar archivos.

T7a4b1: cuenta usa Cobros y Registrar cobro, igual que el mensaje de Cobros de hoy.
Título y migaja de la captura actualizados; migajas de /cobranza/hoy, cuenta y
recordatorios corresponden a sus pantallas reales sin editar rutas. Veintiuna
unitarias y trece E2E con API real aprobados: cuenta/PDF, cobros consecutivos,
recordatorios, roles, respuesta perdida, oposición y configuración concurrente.
Veinticinco capturas revisadas y axe sin graves/críticas. Selector del modal de
cobro delimitado a su contenido y botón actual Sincronizar. Build, lint, tipos
y detector verdes. El contenido del PDF y de los mensajes al cliente no cambia.

T7a4b2a: Inicio, plan, consulta de cliente, nota de venta y enlaces de listas y
Resumen usan Cobros y Registrar cobro. Se amplió el área táctil de los enlaces
de la consulta a 44 px tras detectar una incidencia axe. Los datos sintéticos
de la prueba ahora entregan copias completas válidas de cotización y pedido,
sin cambiar esquemas ni sincronización. 1121 pruebas app y once E2E de Inicio,
acceso al panel y abonos aprobados. Consulta del cliente y referencias verificadas
en seis tamaños/temas cada una, con axe sin graves/críticas; 42 capturas generadas
y muestras revisadas de móvil, lateral compacto y escritorio en ambos temas.
Build, lint, tipos y detector aprobados. Sigue auditoría final de textos.

T7a4b2b: comprobantes y mensajes de intentos pendientes usan Cobro; los resúmenes
de revisión usan Registrar cobro y Posible venta sin cambiar claves ni reintentos.
Se adaptó el helper de notas locales al selector actual de cliente y producto.
47 unitarias y seis E2E aprobados: adjuntos, respuesta perdida, archivo inválido,
conflicto de cliente, rechazo por stock y venta/cobro tras dos recargas en ambos
temas, con comprobaciones de saldos, inventario e idempotencia. Doce capturas,
muestras revisadas de tres tamaños; axe sin graves/críticas. Build, lint, tipos
y detector aprobados. Los únicos rótulos antiguos conservados son metadatos de
rutas y sus pruebas, traducidos por la estrategia de títulos existente.
El mensaje de WhatsApp sobre plantillas se revisará con Estado de guardado en T7b;
las propuestas de servidor y los PDF permanecen documentados en PLAN-UX.md.

### T-UX.4c: ajuste solicitado de la barra compacta

Estado: HECHA (`b61dacb`). El 23 nov el usuario pidió quitar los rótulos visibles del
lateral compacto y mostrar el nombre al pasar el mouse, siguiendo su referencia.
Se conserva el nombre accesible y se muestra también al enfocar con teclado.
Sigue al cierre de T7a1; después se retoma T7a2. La barra completa y la inferior
conservan sus etiquetas.

Lateral reducido de 96 a 72 px entre 768 y 1199 px, controles de 48 px y nombres
visualmente ocultos que conservan el nombre accesible. Etiquetas flotantes para
mouse y teclado, cierre con Escape, al desplazar o redimensionar, permanencia al
apuntar la etiqueta y limpieza de temporizadores al destruir. Ventas conserva sus
subsecciones autorizadas con iconos propios; temas también usan solo iconos.
Ocho vistas con axe, teclado y etiquetas aprobadas; catorce capturas revisadas.
Regresión de cuatro roles en veinticuatro vistas con desconexión aprobada.
Veintitrés pruebas unitarias de navegación, build de producción, lint, tipos y
detector aprobados. Sin nuevas dependencias ni cambios en rutas o permisos.

## Revisión UX: propuesta, planes y calendario

### T-UX.11: regresión y cierre UX

Estado: HECHA. La regresión general, navegación, galería, tablas, Resumen y
casos offline pasaron. Se comprobó foco y activación con TalkBack en Chrome
Android. Resultados en `docs/PLAN-UX.md` y capturas en `docs/capturas/T-UX.11/`.
T2d es opcional con aprobación específica.

### T-UX.2c3: estilos de Inicio y Resumen

Estado: HECHA (`190dd18`). Los indicadores usan fondos semánticos con estado textual y
ajustan sus columnas al espacio junto al calendario. Inicio y Resumen usan
radios y elevación del tema. Se retiraron los alias de sombra inactivos.
Veinticuatro capturas y contrastes AA en `docs/capturas/T-UX.2c3/`.

### T-UX.2c2: estilos del CRM

Estado: HECHA (`2bda6ab`). Lista, ficha y formulario de clientes adoptan radios comunes.
Las etiquetas de prioridad, etapa y envío usan los fondos semánticos de ambos
temas con texto visible. Capturas de Clientes y Tareas en `docs/capturas/T-UX.2c2/`.

### T-UX.2c1: estilos de Administración y Ajustes

Estado: HECHA (`f466fb7`). Los controles usan radio de 8 px y las superficies comunes
12 px. Los paneles de cuenta y suscripción usan radios de 16 y 20 px y una
sombra tenue. Se verificaron Plan y uso, cuenta, ahorro de datos y documentos
de privacidad en seis configuraciones. Capturas en `docs/capturas/T-UX.2c1/`.

### T-UX.10: cambio de plan

Estado: HECHA (`d928a18`). El plan vigente explica el trámite con administración y cómo
se conservan los registros al bajar de plan. Las cifras y permisos se leen de
la suscripción. Capturas en `docs/capturas/T-UX.10/`.

### T-UX.8c3: vista adaptable del Historial de movimientos

Estado: HECHA (`5e28f71`). Lista en móvil, tabla con cabecera fija desde 768 px y
paginación común. Verificados filtros, cursores de registros bigint y acceso
por rol. Capturas en `docs/capturas/T-UX.8c3/`.

### T-UX.8c2: vistas adaptables de Inventario

Estado: HECHA (`27da7e8`). Existencias y kardex conservan sus listas virtuales en móvil y
montan su tabla con cabecera fija desde 768 px. Se conservan los acumulados,
los permisos de costos y el flujo de detalle. Capturas en `docs/capturas/T-UX.8c2/`.

### T-UX.8c1: vistas adaptables de Cobros

Estado: HECHA (`11dc4ee`). Lista en móvil y tabla desde 768 px para saldos por cliente,
notas vencidas, cobros de hoy, estado de cuenta e historial. Se conservaron el
orden, los filtros y las acciones de cada vista. Capturas de cuatro flujos en
`docs/capturas/T-UX.8c1/`.

### T-UX.8b: vista adaptable de ventas

Estado: HECHA (`8414d78`). Cotizaciones, pedidos y notas de venta montan solo su lista en
móvil o su tabla desde 768 px. La prueba de Chromium comprueba que se conserva
el orden al cambiar de ancho y revisa 18 vistas en `docs/capturas/T-UX.8b/`.
T8c se divide por familia para verificar cada conjunto por separado.

### T-UX.8a: vista adaptable de clientes

Estado: HECHA (`d09961f`). Desde 768 px se muestra la tabla con cabecera fija y saldo
alineado. En móvil se mantiene la lista virtual. Chromium verificó una sola
representación montada y los flujos de clientes con y sin conexión; capturas
en `docs/capturas/T-UX.8a/`.

### T-UX.9l: recordatorios de cobro

Estado: HECHA (`b657675`). Ayudas con un ejemplo de días relativos al vencimiento y
explicación del horario del negocio. Se comprobó guardado, pausa, modo sin
conexión y conflicto de versiones. Capturas en `docs/capturas/T-UX.9l/`.

### T-UX.9k: controles de importación

Estado: HECHA (`378c75a`). El botón de archivo tiene una descripción accesible de formato y
límites. Los pasos conservan sus nombres en móvil. El mapeo agrupa controles
con sus instrucciones y el aviso explica
cómo corregir asignaciones faltantes o repetidas. Capturas en `docs/capturas/T-UX.9k/`.

### T-UX.9j: campos de Equipo

Estado: HECHA (`90c9e41`). Correo, rol, estado y alcance usan las ayudas de campo comunes.
El efecto del rol elegido se anuncia al cambiarlo. Se conservaron los permisos
y los flujos de invitación y edición. Capturas en `docs/capturas/T-UX.9j/`.

### TC2: agenda en Resumen

Estado: HECHA (`2c6ef6c`). Calendario a la derecha en escritorio, agenda debajo de los
indicadores en móvil y selector compacto donde no caben los objetivos táctiles.
Chromium verificó teclado, selector móvil, 52 tareas de un día, tareas sin
fecha, creación y reapertura sin conexión, roles y revocación del resumen.
Seis vistas claras y oscuras revisadas con axe en `docs/capturas/TC2/`.

### TC1: calendario y lectura local

Estado: HECHA (`5934616`). Componente mensual con navegación por teclado, selector para
espacios estrechos, agenda del día y tareas sin fecha. El adaptador recorre las
páginas de `CrmLocal` en una transacción de lectura y conserva el alcance del CRM.
Nueve pruebas de adaptador y lectura local, incluidos más de 50 registros,
calendario bisiesto, zona de la empresa y alcance del vendedor. La integración
y las capturas corresponden a TC2.

### T-UX.9i: campos de tareas

Estado: HECHA (`0bb2eb3`). Ayudas de vencimiento y recordatorio, validación al salir en
horario de la empresa y guardado local. El aviso automático sigue pendiente.
Verificación en seis vistas con Chromium y axe, incluida sincronización manual
al recuperar la conexión. Capturas en `docs/capturas/T-UX.9i/`.

### T-UX.9h: campos de inventario

Estado: HECHA (este commit). Marcas de obligatoriedad y ayudas de cantidad,
conteo físico y motivo. Nueve E2E aprobados con API real. Cubren entradas,
salidas, mermas, conteos, reversos, permisos y recuperación. Doce capturas en
ambos temas y tres tamaños, con revisión por muestras. Se adaptaron selectores
de pruebas al botón Sincronizar. Build, lint, tipos y detector aprobados.

### T-UX.9g: campos de categorías

Estado: HECHA (este commit). Ayuda de nombre, explicación de categoría madre y
confirmación de eliminación con la categoría seleccionada. Seis E2E con API real
y axe aprobados. Cubren jerarquía, asignación a producto, descarte y lectura sin
red. Doce capturas en ambos temas y tres tamaños. T9f: `e24e77a`.

### T-UX.9f: campos de producto

Estado: HECHA (este commit). Ayudas de precio, IVA, costo y existencias en los
campos correspondientes. Se conservan los permisos que controlan el costo.
Seis E2E con API real, teclado y axe aprobados. Verifican alta, edición,
precisión y bloqueo del guardado sin red. Seis capturas en tres tamaños.
T9e quedó en `342de37`. Los seis E2E reales de captura de clientes también
pasaron después del cierre de T9d.

### T-UX.9e: campos de cobros

Estado: HECHA (este commit). Marcas de campos y ayudas en línea de monto y
referencia, con explicación de abonos y saldo a favor. Siete E2E aprobados,
incluidas recuperación, permisos y reconexión. Doce capturas en ambos temas
y tres tamaños, con muestras revisadas y axe sin fallas graves. T9d: `9490379`.

### T-UX.9d: campos de clientes

Estado: HECHA (este commit). Ayuda en línea para razón social, etapa y crédito.
Marcas de obligatoriedad asociadas a los controles. La opción de contacto se lee
completa en móvil. Se conserva el selector de lada. Playwright pasó seis vistas
con validación, foco, edición sin red y axe. El caso móvil de la suite con API
real pasó con persistencia del teléfono canónico y datos de crédito. Para esa
prueba se usa el botón de sincronización al recuperar conexión. T9c: `6d1d178`.

### T-UX.9c: campos de nota de venta

Estado: HECHA (este commit). Ayuda en línea para cliente, condición de pago y
notas. La explicación de contado y crédito usa los días de crédito vigentes.
Quince E2E aprobados, con teclado, axe, emisión, captura sin red, cobros,
conversiones y recuperación sin duplicados. Se revisaron muestras de las 24
capturas en ambos temas y tres tamaños. Build, lint, tipos y detector verdes.

### T-UX.9b: campos de pedido

Estado: HECHA (este commit). Marcas y ayudas de cliente, fecha, entrega y notas,
conservando captura y validación. Catorce E2E distintos aprobados: seis vistas
con descripción nativa, Escape/foco y validación de entrega, además de cancelación,
conversión, surtido, respuestas perdidas, conflicto, paginación, roles y offline.
El caso de respuesta perdida se revalidó tras actualizar su selector antiguo
nu-estado-pedido-local al componente nu-estado-local existente. Sin alterar
aserciones de ausencia de duplicados ni reintentos. Dieciocho capturas, muestras
de cabecera revisadas en ambos temas y tres tamaños; axe sin graves/críticas.
Build, lint, tipos y detector aprobados. T9a quedó en `414b2c7`.

### T-UX.9a: campos de cotización y productos compartidos

Estado: HECHA (este commit). Ayudas en línea y marcas de obligatoriedad en
cabecera de cotización y editor común de productos. Se conservan controles,
validadores, cálculos y carga; descuento deja de usar ayuda flotante. Confirmación
Quitar producto conserva filas/importes al cancelar y retira solo la fila elegida
al confirmar; comprueba identidad y estado actual antes de hacerlo. Dos columnas
en tableta y tres desde 1200 px; pies sin ayuda más compactos, botones de 44 px.
1134 unitarias y veinte E2E distintos aprobados: dos específicos de ayuda/error/
confirmación, seis cotizaciones completas y doce ventas/pedidos completos.
Se conservaron aserciones de importes, emisión, saldos, inventario y surtido.
Helpers anteriores actualizados al selector real y a selectores Shadow DOM;
los controles cortados por el área de scroll se vuelven a medir visibles,
sin omitir target-size. Espera de emisión alineada a la confirmación asíncrona
de 30 s; singular de cotización actualizado en expectativas antiguas.
Doce capturas revisadas por muestras en ambos temas y tres tamaños; axe sin
graves/críticas. Build, lint, tipos y detector aprobados. T3: `c0c6bdb`.

### T-UX.3: campo con ayuda en línea

Estado: HECHA (este commit). CampoComponent proyecta el control marcado con
nuControl sin otro ControlValueAccessor ni etiqueta duplicada; marcas
Obligatorio/Opcional y ayuda con ejemplo en línea, botón de 44 px, Escape y
retorno del foco. Las referencias se vinculan al control nativo y conservan
helperText/errorText, incluidos cambios de validación. Para el botón de
ion-select se reflejan los textos propios dentro de su Shadow DOM: los IDREF
externos no resuelven desde esa raíz. Se retiran observadores y reflejos al
cambiar/destruir. Tres unitarias y seis vistas de input/select/textarea reales
aprobadas, con selección por teclado, error, cierre y descripción accesible.
Galería completa aprobada en seis vistas, incluido foco del modal; axe sin
graves/críticas. Treinta y seis capturas, muestras revisadas en ambos temas y
tres tamaños. Lint, tipos, detector y build aprobados. T7b2 quedó en `ffb7923`.
Sigue adopción en cotizaciones y campos de producto compartidos, con regresión
de los tres tipos de venta por compartir ese componente. Sin cambios de lógica.

T7b se divide antes de implementar por su alcance transversal:

| ID       | Alcance                                                          | Estado | Commit      |
| -------- | ---------------------------------------------------------------- | ------ | ----------- |
| T-UX.7b1 | Estados derivados y un solo anuncio accesible global             | HECHA  | 3b72307     |
| T-UX.7b2 | Nombres en navegación, títulos, referencias y regresión integral | HECHA  | Este commit |

Ambas partes conservan rutas, claves, motor, permisos y reintentos existentes.
T7a4b2b quedó en `d88dab6`.

T7b1: cuatro estados derivados con cola desconocida explícita; Al día exige
cola vacía, comprobación completa y cuenta/conexión vigentes. Los errores
prevalecen incluso sin red y permanecen visibles. Un componente global usa CDK
LiveAnnouncer: atención inmediata, Al día solo tras pendientes sostenidos tres
segundos; carga inicial, Enviando y envíos rápidos no se anuncian. Las tres
presentaciones dejan de duplicar anuncios. Sin temporizadores persistentes.
1128 unitarias completas y 22 dirigidas tras ajustes aprobadas. Doce vistas
sintéticas de estado/revisión con cola real en IndexedDB, teclado, desconexión
y axe aprobadas; cuatro E2E de Inicio con API real y lectura sin red aprobados.
Dieciocho capturas con muestras revisadas en ambos temas y tres tamaños.
Build, lint, tipos y detector aprobados. Los nombres de navegación y referencias
se unifican en T7b2, todavía pendiente.

T7b2: Estado de guardado en navegación, migajas, título del navegador, Inicio,
detalle y franja; Guardado en móvil con nombre accesible completo. Reintentar
reutiliza la acción manual ante atención; no se cambian permisos ni lógica de
envío. Error local de plantillas de WhatsApp alineado. Cabecera de Inicio permite
envolver insignias largas. 1131 unitarias y siete E2E con API real aprobados:
Inicio/roles/offline, rechazo por stock y dos flujos de captura pendiente,
envío retenido y confirmación única, con anuncio final comprobado en el DOM.
El flujo real usa el botón existente para recuperar el envío al reconectar;
no presupone un disparador automático del navegador de prueba. Doce vistas
sintéticas de estado/revisión aprobadas con teclado, red y axe. Treinta capturas,
muestras revisadas en ambos temas y tres tamaños; sin desbordamiento.
Build, lint, tipos y detector aprobados. Sigue T3, ayuda accesible en campos.

| ID     | Tarea                                  | Estado | Commit               | Notas                                                                                                                                                                                                                                          |
| ------ | -------------------------------------- | ------ | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T-UX.0 | Analizar interfaz, planes y calendario | HECHA  | Este commit [T-UX.0] | Auditoría estática, diagnóstico de compra no implementada y calendario propuesto en PLAN-UX.md. Contrastes base calculados; 48 pruebas de scripts, lint, tipos y detector aprobados. Sin cambios en aplicación, rutas, datos ni suscripciones. |

## Notificaciones: botón de prueba (T-notif-prueba)

Botón para probar notificaciones en la bandeja y en la configuración de avisos del dispositivo.

| ID             | Tarea                            | Estado | Commit | Notas                                                                                                                                                                                                                                                                                                                                                                                |
| -------------- | -------------------------------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T-notif-prueba | Botón para probar notificaciones | HECHA  | Local  | Endpoint `POST /notificaciones/probar` en la API con inserción en PostgreSQL y activación del trigger de push. Botón 'Probar notificación' en la cabecera de `/notificaciones` y en `/ajustes/push`. Dispara notificación local de navegador/ServiceWorker si el permiso está concedido (o lo solicita si está en default), guarda en base y actualiza la bandeja con aviso visible. |

## Guía visual y señalización de la interfaz (T-gv1 a T-gv3)

Implementación por lotes de la propuesta visual de `docs/guia-visual.md` para mejorar la
orientación, los estados críticos de documentos y cobranza, los indicadores de sincronización
y la jerarquía de información.

| ID    | Tarea                                               | Estado | Commit  | Notas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | --------------------------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T-gv1 | Lote 1: señalización de estados y navegación        | HECHA  | 8fa07c0 | Iconos únicos por destino en `destinos.ts` e `iconos.ts` (O1); insignia numérica de cambios pendientes en "Más" y "Sincronización" (O2); agrupación de "Más" en Operación/Catálogo/Sistema (O4); paleta completa de 14 estados en `nu-estado-etiqueta` (E1); importes vencidos en rojo y estado de cobro en estado de cuenta (E2); tareas vencidas con aviso relativo e icono de paloma en completar (E3); tendencia con flechas en panel (D2); componente unificado `nu-estado-local` (E7); 28 capturas en `docs/capturas/guia-visual-lote1/`. |
| T-gv2 | Lote 2: tarjetas de indicadores, gráfica y detalles | HECHA  | ffcf31c | Tarjetas de indicadores en Panel con iconos semánticos y cifras destacadas (D1), gráfica SVG con guía punteada del mes anterior y área rellena (D3), línea de tiempo con iconos por actividad y conector (D4), chips de prioridad en tareas (E4), chips de etapa en clientes (E5), stepper de importaciones (E6), barra de nivel de existencias (E8), alternador de contraseña en login y registro (A2) y zona horaria legible en cobranza (A3).                                                                                                |
| T-gv3 | Lote 3: alertas en navegación y pulido final        | HECHA  | 74ea79c | Selector accesible de clave de país con modal de búsqueda interactiva (`nu-campo-telefono`); puntos de alerta en navegación móvil y menú lateral para cobranza vencida e inventario bajo mínimo (`AlertasNavegacionService`, O3); insignia activo/inactivo con punto de color en Productos (D6); suma de importes agregados por etapa en Oportunidades (D5). 116 suites y 1074 pruebas en verde; bundle inicial en 716.86 kB.                                                                                                                   |

## Correcciones y refactor de captura de ventas (T8.7-c a T8.7-f)

Simplificación de la captura de cotizaciones, pedidos y notas de venta y
corrección de avisos de consola, por solicitud del usuario.

| ID     | Tarea                            | Estado | Commit | Notas                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | -------------------------------- | ------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.7-c | Menú y terminología de productos | HECHA  | Local  | Descripciones nuevas del menú Ventas; "Partidas" sustituido por "Productos" en formularios, detalles, tablas y mensajes; ayuda de totales alineada.                                                                                                                                                                                                                    |
| T8.7-d | Formulario de productos          | HECHA  | Local  | Botón "+ Agregar producto" al inicio de la sección; se retiran "Agregar partida libre" y el interruptor de IVA (el dato viene del catálogo); ayuda contextual solo en Descuento; fix NG0956 con `uid` por fila (`track p.uid`).                                                                                                                                        |
| T8.7-e | Autocompletado de cliente        | HECHA  | Local  | `nu-selector-cliente` (combobox con teclado, lista, estados de carga y error) en las tres cabeceras; sustituye al par buscar + select; reutilizado por las páginas de diseño.                                                                                                                                                                                          |
| T8.7-f | Sincronización y foco            | HECHA  | Local  | Errores de cursor bien diferenciados (409 con detalle específico) y registro de la causa exacta cuando la respuesta de bootstrap/pull no coincide con el esquema; el motor reinicia la descarga completa ante un 500 de página continuada; `blur()` del foco al iniciar navegación para eliminar el aviso de `aria-hidden`; fix del typecheck de `configurar-http.ts`. |

## Infraestructura de despliegue autoalojado (Dokploy)

Refactor solicitado para producción: servidor local con Dokploy, frente en
Cloudflare Pages vía Cloudflare Tunnel y base en Supabase (pooler 6543).

| ID  | Tarea                                                  | Estado | Commit  | Notas                                                                                                                                                                  |
| --- | ------------------------------------------------------ | ------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | Almacenamiento híbrido disco principal, R2 respaldo    | HECHA  | 99ee19a | `HibridoStorageService` nuevo; disco y R2 exponen `escribir(empresa_id, clave, contenido)`; fábrica en `ArchivosModule`; 7 pruebas nuevas del híbrido en verde.        |
| I2  | Pool de Prisma para Supavisor (6543, modo transacción) | HECHA  | 99ee19a | `crearClientePrisma` sin sentencias preparadas nombradas, keep-alive, TLS exigido fuera de localhost y `conexionAplicacionSchema` acepta base `/postgres` de Supabase. |
| I3  | Trust proxy y CORS del frente desplegado               | HECHA  | 99ee19a | `trust proxy` 1 salto en producción para throttler y registro; CORS agrega `APP_ORIGIN` (Cloudflare Pages). FCM ya normalizaba `\\n`; sin cambios.                     |
| I4  | Cookie de sesión entre dominios                        | HECHA  | 99ee19a | Cookie de refresh con `SameSite=None; Secure` en producción, `Lax` en desarrollo; el cliente nativo sigue sin cookie.                                                  |

## Correcciones post-T8.7

| ID     | Tarea                                                  | Estado | Commit  | Notas                                                                                                                                                                                                                                                                                                    |
| ------ | ------------------------------------------------------ | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.7-a | Corregir vista movil del tutorial y avisos automaticos | HECHA  | 34998df | Layout del tutorial reescrito con tarjetas (`.tarjeta-paso`) en lugar de `ion-item` para evitar desbordamiento a 375 px. PushPreferenciasService como singleton con `comprobarYActivarAutomatico`; se invoca al cerrar la guia y al iniciar sesion sin guia visible. Tres pruebas nuevas, 1059 app test. |
| T8.7-b | Desbloquear popup de notificaciones y aviso de foco    | HECHA  | 2b29ef3 | `PUSH_WEB` solicita `Notification.requestPermission()` directamente mostrando el popup del navegador; fallback sintético en desarrollo; `fcm: true` en `nu-config.js`; remoción de foco en transiciones de página para eliminar warning de `aria-hidden`.                                                |
| T8.7-b | Desbloquear popup de notificaciones y aviso de foco    | HECHA  | 2b29ef3 | `PUSH_WEB` solicita `Notification.requestPermission()` directamente mostrando el popup del navegador; fallback sintético en desarrollo; `fcm: true` en `nu-config.js`; remoción de foco en transiciones de página para eliminar warning de `aria-hidden`.                                                |

## Experiencia de bienvenida, ayuda contextual y navegación (T8.7)

Ampliación solicitada antes de la Fase 9 para resolver la confusión de uso inicial.

| ID   | Tarea                                                | Estado | Commit  | Notas                                                                                                                                                                                                                                               |
| ---- | ---------------------------------------------------- | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.7 | Experiencia de bienvenida, ayuda contextual y layout | HECHA  | 718ac08 | Guía de bienvenida de 4 pasos con opción de omitir y reabrible en Ajustes; ayuda contextual en popover; refuerzo de estados vacíos; migajas de pan y marcado activo en navegación. 14 capturas en docs/capturas/T8.7/, Playwright E2E y axe limpio. |

## Seis entregas de autenticación con Google (T8.6)

Ampliación solicitada por el usuario para inicio de sesión mediante OAuth2 de Google.
Se reutilizan esquemas, sesiones, refresh tokens y roles existentes.
Una tarea y un commit a la vez.

| ID    | Tarea                                  | Estado | Commit  | Notas                                                                                                                                                     |
| ----- | -------------------------------------- | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.6a | Contratos y configuración Google OAuth | HECHA  | 27d46b8 | Esquemas googleAuthEntradaSchema en shared, variables opcionales en entorno API y pruebas unitarias.                                                      |
| T8.6b | Persistencia de identidad Google       | HECHA  | 35e2ba5 | Migración para google_id en tabla global usuario, password_hash opcional y modelo Prisma actualizado.                                                     |
| T8.6c | Verificación de token y sesión en API  | HECHA  | 9a8ef08 | Endpoint POST /auth/google, validación de ID Token, vinculación de usuario, empresa automática y sesión rotatoria.                                        |
| T8.6d | Botón e integración en login PWA       | HECHA  | b7a3a69 | Botón sobrio con SVG, GoogleAuthPwaService, CSP en Caddy, 6 pruebas unitarias, 1029 app test, axe limpio y 6 capturas en claro y oscuro.                  |
| T8.6e | Adaptador para Android con Capacitor   | HECHA  | Local   | Credential Manager nativo entrega solo el ID Token al API; el refresh rotatorio usa SecureStorage. Pruebas app, scripts, controles y APK debug aprobados. |
| T8.6f | Pruebas integrales y cierre de T8.6    | HECHA  | Local   | API y PostgreSQL reales cubren alta, empresa, vinculación, rechazos y rotación; CI, guía y prueba visual determinista completan el cierre.                |

## Seis entregas de plan y administración

Desglose registrado antes de implementar. T8.5a (vista) terminada previamente.
Se reutilizan derechos, capacidades, suscripción y siembra existentes.
Una tarea y un commit a la vez.

| ID    | Tarea                                    | Estado | Commit  | Notas                                                                                                      |
| ----- | ---------------------------------------- | ------ | ------- | ---------------------------------------------------------------------------------------------------------- |
| T8.5b | Contratos admin de cambio de plan        | HECHA  | 9bbcd30 | Esquemas z.strictObject y pruebas en shared.                                                               |
| T8.5c | Migración de exportación y modelo Prisma | HECHA  | 888c3c8 | Migración RLS, modelo Prisma y pruebas integrales.                                                         |
| T8.5d | Guard de sistema y endpoint admin        | HECHA  | ec7a0c3 | Endpoint POST /admin/cambiar-plan, RolSistemaGuard, DTOs y 18 pruebas (12 unitarias y 6 integrales).       |
| T8.5e | Comando CLI admin:cambiar-plan           | HECHA  | 10d87c0 | Comando CLI pnpm admin:cambiar-plan, pruebas unitarias y 8 integraciones aprobadas.                        |
| T8.5f | API de exportación completa              | HECHA  | 94b3450 | Endpoints POST /exportaciones, GET /exportaciones/:id, descarga, 12 pruebas unitarias y 6 integrales.      |
| T8.5g | Pruebas integrales y cierre              | HECHA  | a0ab41c | Suite integral: activación/desactivación de módulos al instante y bajada sin borrar datos. Cierre de T8.5. |

## Veinte entregas desde ARCO

Ampliación solicitada el 27 oct 2026. Desglose previo de T8.4f-o por volumen de API,
vistas y capturas. Una tarea a la vez; n prueba antes del cierre documental o.

| ID     | Tarea                                | Estado | Commit    | Notas                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------ | ------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.4f1 | Contratos y calendario ARCO          | HECHA  | 677ab32   | Contratos ARCO estrictos y calendario orientativo de veinte días hábiles, revisión explícita de identidad/plazo y ampliación única prevista. Siete casos nuevos compartidos, lint, tipos y detector verdes. Desglose de veinte entregas registrado; sigue persistencia f2.                                                                                                                                                              |
| T8.4f2 | Persistencia y consulta ARCO         | HECHA  | 7d00ecc   | Solicitudes de cliente o usuario con RLS, relaciones compuestas y creación estable sin duplicados; lista mínima y detalle con evento inicial. Cinco integraciones de aislamiento, roles, filtros y rollback aprobadas; migración aplicada y repetida, API y controles verdes. Sigue seguimiento f3.                                                                                                                                     |
| T8.4f3 | Seguimiento y resolución ARCO        | HECHA  | 87350f3   | Seguimiento versionado, identidad declarada, plazo revisable, ampliación única y resolución sin acciones automáticas. Cinco integraciones prueban concurrencia, evidencia, rechazo, retiro por rol y rollback; diez ARCO, OpenAPI, lint, tipos y detector verdes. Sigue bandeja g1.                                                                                                                                                     |
| T8.4g1 | Bandeja y captura de solicitudes     | HECHA  | 836fc21   | Bandeja desde Ajustes con tabla/lista, filtro de estado y alta por cliente o usuario propio. Tres E2E reales y cinco pruebas de contexto, respuesta perdida sin duplicar, solo consulta y seis capturas revisadas con axe. App, build y controles verdes; sigue detalle g2.                                                                                                                                                             |
| T8.4g2 | Detalle de solicitud ARCO            | HECHA  | 2c41afa   | Ficha diferida con titular, plazo orientativo, identidad, descripción y últimos cien movimientos. Navegación desde bandeja y privacidad del cliente, dos E2E y regresión de lista/permisos verdes; seis capturas revisadas y axe limpio. App, build y controles aprobados; sigue exportación h1.                                                                                                                                        |
| T8.4h1 | Exportación JSON de acceso           | HECHA  | c9e5d01   | Exportación JSON privada vinculada a solicitud de acceso e identidad declarada, con proyección explícita, fechas y exclusiones para revisión de terceros. Cinco integraciones de dinero exacto, límites, roles, aislamiento y auditoría, pruebas shared/API y controles verdes. Sigue PDF h2.                                                                                                                                           |
| T8.4h2 | Exportación PDF de acceso            | HECHA  | a78a7d5   | PDF en claro de la misma proyección autorizada, con cabeceras repetidas, filas protegidas y exclusiones visibles. Tres integraciones y casos compartidos verdes; ejemplo de 51 notas revisado en cuatro páginas con Poppler/pypdf. Controles y API verdes; sigue descarga y rectificación i1.                                                                                                                                           |
| T8.4i1 | Descargas y rectificación ARCO       | HECHA  | 9d33b28   | Descarga JSON confirmada y visor PDF existente desde solicitud, sin capacidad de ventas; rectificación abre formulario sin resolver. Cuatro E2E reales, respuesta PDF tardía descartada, fechas conservadas y seis capturas revisadas con axe. Pruebas app, build y controles verdes; sigue seguimiento i2.                                                                                                                             |
| T8.4i2 | Resolución desde detalle ARCO        | HECHA  | 83aeeaa   | Seguimiento desde la ficha: identidad declarada, fecha revisable, ampliación única y resolución confirmadas. Tres E2E y regresión de descargas probadas; conflicto conserva captura, salida confirmada y ampliación incierta no se repite. Seis capturas/axe revisados, app y controles verdes; sigue acciones j1.                                                                                                                      |
| T8.4j1 | Acciones privadas del cliente        | HECHA  | 5253db0   | Bloqueo explícito y revocación de autorizaciones por finalidad, con versión, autorización vigente y auditoría. Se preservan decisiones negativas, otras finalidades y dinero; tres integraciones nuevas y regresión de ocho casos, API y controles verdes. Sigue retiro operativo j2.                                                                                                                                                   |
| T8.4j2 | Retiro de clientes en operación      | HECHA  | ff0dd93   | REST y sync impiden reactivar contacto retirado sin una decisión explícita de comunicaciones. Cuarenta y seis integraciones verdes: edición normal, aislamiento, tombstone de cliente bloqueado, CRM/PDF retirados y recordatorios detenidos. Lint, tipos y detector verdes; sigue vista de acciones k.                                                                                                                                 |
| T8.4k  | Acciones ARCO en las vistas          | HECHA  | f877c04   | Vista de bloqueo y revocación por finalidad desde privacidad, con acceso desde ARCO y confirmaciones específicas. Nueve E2E de privacidad y acciones, seis capturas corregidas/revisadas y axe verdes. Contacto retirado explicado en edición; app y controles aprobados. Sigue conservación l1.                                                                                                                                        |
| T8.4l1 | Programación de conservación         | HECHA  | ad2b8c1   | Programación privada por cliente bloqueado: fecha local no pasada, motivo y revisión declarada obligatorios, versión y cancelación sin reactivar operación. Dos integraciones prueban validación, concurrencia, permisos y aislamiento; migración aplicada/repetida, API y controles verdes. Sigue proceso acotado l2.                                                                                                                  |
| T8.4l2 | Anonimización programada             | HECHA  | 1b5483a   | Cola durable con fecha local y worker por cliente, anonimización operativa limitada a 2000 relacionados y función RLS acotada. Seis integraciones prueban concurrencia/idempotencia, fecha, cancelación, aislamiento, rollback, dinero exacto y volumen; alcance retenido registrado. Migraciones repetidas, build y controles verdes. Sigue vista l3.                                                                                  |
| T8.4l3 | Vista de conservación                | HECHA  | 30df6ac   | Vista privada de conservación desde el cliente bloqueado: consulta, fecha/motivo/revisión explícitos y cancelación confirmada. Dos E2E, captura conservada ante conflicto/salida, seis capturas corregidas/revisadas y axe verdes; app, build y controles aprobados. Sigue bitácora m1.                                                                                                                                                 |
| T8.4m1 | Vista de bitácora                    | HECHA  | a50d0f1   | Bitácora desde Ajustes para dueño y contador, lista/tabla, filtros y cursor sin convertir bigint a número. Dos E2E con 51 registros y roles, seis capturas revisadas y axe verdes; app, build y controles aprobados. Sigue persistencia privada de incidentes m2.                                                                                                                                                                       |
| T8.4m2 | API privada de incidentes            | HECHA  | e35a4e8   | API privada de incidentes con RLS, alta estable, lista mínima paginada, fechas coherentes, versión y cierre irreversible. Tres integraciones prueban roles, consulta vencida, aislamiento y rollback; registrar notificación externa no crea envíos ni trabajos. Migración aplicada/repetida, build y controles verdes. Sigue vista m3.                                                                                                 |
| T8.4m3 | Vistas de incidentes                 | HECHA  | aa66dc5   | Bandeja, alta estable y seguimiento privados de incidentes desde Ajustes, con cierre y constancia externa confirmados. Tres E2E prueban respuesta perdida, conflicto, salida, red y roles; seis capturas revisadas y axe verdes. App, build y controles aprobados; sigue regresión n antes de documentación.                                                                                                                            |
| T8.4n  | Regresión integral de privacidad     | HECHA  | 6b4dfa8   | Regresión antes de documentación: 2617 pruebas generales verdes; recorrido de 1390 integraciones con tres desajustes de prueba corregidos y revalidados en 57 casos. Comando de privacidad: 67 integraciones y 37 E2E verdes; Ajustes y desarrollo aislado aprobados. Worker real y rollback de cola probados; advertencia en notas, seis capturas revisadas. Comandos/CI y controles aprobados, sin ejecución remota ni push. Sigue o. |
| T8.4o  | Documentación y cierre de privacidad | HECHA  | PENDIENTE | PRIVACIDAD.md e INCIDENTES.md documentan inventario, roles, retención revisable, respaldos, proveedores y respuesta a incidentes como borradores jurídicos. README, modelo y decisiones coherentes; la corrección de texto de conservación y sus seis capturas se revalidaron junto con las suites de privacidad.                                                                                                                       |

## Quince entregas de privacidad

Desglose previo; una tarea y un commit a la vez. Se reutilizan aceptación,
avisos de Núcleo, permisos, bitácora y campos de privacidad existentes.
Las vistas siguen a sus API; n verifica antes del cierre documental o.

| ID     | Tarea                                      | Estado | Commit    | Notas                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------ | ------ | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.4a  | Contratos y generador de aviso del negocio | HECHA  | 9ee286b   | Contrato y generador de aviso simplificado/integral del negocio como borrador explícito, texto plano y publicación separada del guardado. Siete casos nuevos y 1115 pruebas shared aprobadas; lint, tipos y detector verdes. Fuente jurídica vigente y quince entregas registradas antes del código.                                                                                                                                    |
| T8.4b  | API de aviso del negocio                   | HECHA  | 077fbdf   | API de aviso con borrador privado, copia pública explícita y retiro, historia, auditoría y localizador mínimo bajo RLS. Seis integraciones, 1116 pruebas shared y 432 API aprobadas; migración aplicada y repetida en ambas bases, build y controles verdes.                                                                                                                                                                            |
| T8.4c  | Vistas de aviso del negocio                | HECHA  | ed0db90   | c1/c2 terminadas: formulario privado y página pública; ocho E2E, doce capturas revisadas y controles verdes.                                                                                                                                                                                                                                                                                                                            |
| T8.4c1 | Formulario de aviso del negocio            | HECHA  | 05e34c4   | Formulario del aviso desde Ajustes con vista previa, copia, publicación/retiro confirmados y captura en memoria. Cinco E2E, teclado, 409, respuesta perdida, solo consulta y 403 aprobados; seis capturas revisadas, axe, pruebas app y controles verdes.                                                                                                                                                                               |
| T8.4c2 | Página pública de aviso                    | HECHA  | ed0db90   | Página pública diferida sin sesión, enlace desde Ajustes y copia con teclado. Catorce casos de integración y E2E de aviso aprobados; seis capturas públicas revisadas, axe, 1010 pruebas app y controles verdes. Completa T8.4a-c; siguen consentimientos de clientes en d.                                                                                                                                                             |
| T8.4d  | API de consentimientos de clientes         | HECHA  | f005f2a   | Consentimientos por cliente con aviso vigente, entrega independiente y revocación trazable. Ocho integraciones prueban RLS, versiones, roles, oposición efectiva y rollback; registro e invitaciones conservados. 1120 pruebas shared, 432 API, migraciones repetidas y controles verdes; sigue vista e.                                                                                                                                |
| T8.4e  | Vista de privacidad del cliente            | HECHA  | ff92676   | Vista desde la ficha con entrega, decisiones por finalidad, revocación y oposición confirmadas. Siete E2E reales, historial de 51 filas, seis capturas revisadas y axe sin incidencias graves. Conflicto, respuesta perdida, contexto y consulta vencida probados; app, build y controles verdes. Sigue ARCO f.                                                                                                                         |
| T8.4f  | Persistencia y API de solicitudes ARCO     | HECHA  | 87350f3   | Desglosada en T8.4f1, T8.4f2, T8.4f3.                                                                                                                                                                                                                                                                                                                                                                                                   |
| T8.4g  | Bandeja y captura ARCO                     | HECHA  | 2c41afa   | Desglosada en T8.4g1, T8.4g2.                                                                                                                                                                                                                                                                                                                                                                                                           |
| T8.4h  | Exportación privada de acceso              | HECHA  | a78a7d5   | Desglosada en T8.4h1, T8.4h2.                                                                                                                                                                                                                                                                                                                                                                                                           |
| T8.4i  | Acceso y seguimiento en vistas ARCO        | HECHA  | 83aeeaa   | Desglosada en T8.4i1, T8.4i2.                                                                                                                                                                                                                                                                                                                                                                                                           |
| T8.4j  | Acciones de bloqueo y oposición            | HECHA  | ff0dd93   | Desglosada en T8.4j1, T8.4j2.                                                                                                                                                                                                                                                                                                                                                                                                           |
| T8.4k  | Acciones ARCO en las vistas                | HECHA  | f877c04   | Vista de bloqueo y revocación por finalidad desde privacidad, con acceso desde ARCO y confirmaciones específicas. Nueve E2E de privacidad y acciones, seis capturas corregidas/revisadas y axe verdes. Contacto retirado explicado en edición; app y controles aprobados. Sigue conservación l1.                                                                                                                                        |
| T8.4l  | Conservación y anonimización               | HECHA  | 30df6ac   | Desglosada en T8.4l1, T8.4l2, T8.4l3.                                                                                                                                                                                                                                                                                                                                                                                                   |
| T8.4m  | Bitácora e incidentes                      | HECHA  | aa66dc5   | Desglosada en T8.4m1, T8.4m2, T8.4m3.                                                                                                                                                                                                                                                                                                                                                                                                   |
| T8.4n  | Regresión integral de privacidad           | HECHA  | 6b4dfa8   | Regresión antes de documentación: 2617 pruebas generales verdes; recorrido de 1390 integraciones con tres desajustes de prueba corregidos y revalidados en 57 casos. Comando de privacidad: 67 integraciones y 37 E2E verdes; Ajustes y desarrollo aislado aprobados. Worker real y rollback de cola probados; advertencia en notas, seis capturas revisadas. Comandos/CI y controles aprobados, sin ejecución remota ni push. Sigue o. |
| T8.4o  | Documentación y cierre de privacidad       | HECHA  | PENDIENTE | PRIVACIDAD.md e INCIDENTES.md documentan inventario, roles, retención revisable, respaldos, proveedores y respuesta a incidentes como borradores jurídicos. README, modelo y decisiones coherentes; la corrección de texto de conservación y sus seis capturas se revalidaron junto con las suites de privacidad.                                                                                                                       |

## Diecinueve entregas de Android

El usuario autorizó otras quince tareas después del cierre de este bloque.
Registrar el desglose desde T8.4 al terminar T8.3s, revisando lo existente.

T8.3p se divide en p1/p2 antes del código por el volumen de recursos y capturas;
son dos commits para la misma entrega de marca.

Desglose registrado antes de implementar. Se conserva la sesión nativa y la
PWA existentes. Una tarea y un commit a la vez; no se agrega iOS ni se publica.

| ID     | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------ | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.3a  | Identidad y entorno Android                | HECHA  | ca91978 | Identidad mx.nucleo.app y WebView HTTPS local configuradas. SDK, JDK y Studio instalado por usuario inventariados sin reinstalar; apertura y dispositivo se verifican después.                                                                                                                          |
| T8.3b  | Proyecto nativo Android                    | HECHA  | a97ce64 | Plataforma 8.5.3 generada y sincronizada con el almacén seguro. Plantilla revisada, pruebas de ejemplo retiradas y salidas, configuración Firebase y firma ignoradas; scripts y controles verdes.                                                                                                       |
| T8.3c  | Comandos reproducibles de Android          | HECHA  | 325bdab | Comandos sync/debug con compilación previa, wrapper Java portable y entorno por proceso. Tres pruebas de argumentos, fallo antes de Gradle y selección de herramientas; controles verdes.                                                                                                               |
| T8.3d  | Origen HTTPS del API nativo                | HECHA  | 2acfeed | Origen HTTPS explícito por empaquetado, PWA de mismo origen y CSP nativa con hash de primer pintado. Contratos y validación de configuración probados, sin credenciales en recursos.                                                                                                                    |
| T8.3e  | Conectividad del dispositivo               | HECHA  | 19e3568 | Network 8.0.1 integrado con conexión y ahorro de datos. Reconexión activa sync existente, eventos recientes prevalecen sobre lecturas tardías y listeners se retiran. Dieciocho pruebas del alcance y controles verdes.                                                                                 |
| T8.3f  | Reanudar y navegar en Android              | HECHA  | c92ac14 | App 8.1.2 enlaza segundo plano y reanudación con el motor existente, sin capturar Atrás. Transiciones, lectura tardía, destrucción y fallo del puente probados; sincronización web conserva sus pruebas.                                                                                                |
| T8.3g  | Preferencias persistentes nativas          | HECHA  | 33f0189 | Preferences 8.0.1 conserva solo tema, texto y ahorro. Restauración acotada, escrituras ordenadas, respuestas tardías, datos inválidos y fábricas reales sin proxy thenable: 43 pruebas y controles verdes.                                                                                              |
| T8.3h  | Barra de estado por tema                   | HECHA  | c14dd18 | StatusBar 8.0.4 sigue el tema existente con cambios serializados, carga solo nativa y recuperación ante fallo. Cuatro casos del puente y fábrica real aprobados; límites de Android 15 documentados.                                                                                                    |
| T8.3i  | Pantalla de arranque                       | HECHA  | d0ef68c | SplashScreen 8.0.2 sin spinner, retiro tras arranque o diagnóstico de fallo y cierre automático de respaldo. Movimiento reducido y puente sin respuesta cubiertos en cuatro pruebas; controles verdes.                                                                                                  |
| T8.3j  | Compartir PDF en Android                   | HECHA  | 86a29af | PDF existente comparte desde caché privada con Share y Filesystem, sin almacenamiento público. Retiro por vista o sesión descarta archivos tardíos; fallar la limpieza de PDF no impide limpiar IndexedDB. Pruebas simuladas y controles verdes.                                                        |
| T8.3k  | Configuración opcional de FCM Android      | HECHA  | 867dc0f | FCM opcional valida estructura y appId del archivo local ignorado; solo publica una bandera. Sin archivo queda apagado, JSON inválido detiene empaquetado sin revelar datos y auto-inicio se desactiva en Android.                                                                                      |
| T8.3l  | Adaptador push nativo                      | HECHA  | 2dbf86f | PushNotifications 8.1.3 con permiso explícito, token solo en memoria y registro de diez segundos. Siete casos: denegación, error, timeout, retiro, respuesta tardía, token retenido y fábrica real; controles verdes.                                                                                   |
| T8.3m  | Avisos Android en Ajustes                  | HECHA  | 6b5c39e | Ajustes registra FCM con cuenta vigente y sin token local. Seis E2E web/Android simulados, recarga, teclado, permiso bloqueado y falta de configuración aprobados. Seis capturas revisadas y axe sin incidencias graves; build inicial 692.76 kB sin ampliar presupuesto.                               |
| T8.3n  | Abrir bandeja desde push Android           | HECHA  | 63c67a8 | Push Android abre solo la bandeja tras revalidar sesión y derechos. Quince pruebas del puente/acciones y dos E2E reales prueban ruta fija, sesión revocada con retiro, cambio de contexto y cancelación ajena. Build inicial 694.44 kB y controles verdes.                                              |
| T8.3o  | Respaldo y almacenamiento del dispositivo  | HECHA  | 2263b48 | Respaldo y transferencia excluyen todos los dominios privados, incluido almacén seguro y WebView. FileProvider solo admite caché de PDF, HTTP está desactivado y permisos revisados. Dos pruebas de política con mutación de exclusión y controles verdes.                                              |
| T8.3p1 | Recursos de marca nativa                   | HECHA  | 22abae6 | Iconos vectoriales, icono de aviso, arranque y paletas nativas generados desde el trazo N y tokens existentes. Manifiesto y tema apuntan a recursos Núcleo. Dos pruebas del generador y controles verdes; sigue revisión visual p2.                                                                     |
| T8.3p2 | Revisión visual de marca nativa            | HECHA  | 51b938e | Seis previsualizaciones reproducibles de icono, arranque y aviso, en tres tamaños y ambos temas. Sin desbordamiento ni incidencias graves de axe; se distinguen de ejecución real Android y queda guía de regeneración.                                                                                 |
| T8.3q  | Ensamblado Android                         | HECHA  | 73fd447 | APK debug compilado con JDK25 y SDK36; lintDebug sin errores, JUnit NO-SOURCE documentado y manifiesto/respaldo empaquetados revisados. Diez pruebas de scripts, lint, tipos y detector aprobados. Sin instalación ni firma de publicación.                                                             |
| T8.3r  | Regresión PWA y puentes nativos            | HECHA  | f19561f | Build y regresión aprobados: 2586 pruebas generales, 119 integraciones y 42 E2E; sesión PWA en seis vistas y capturas revisadas. Puentes nativos y proveedores sustituidos, sin envíos externos. Comandos Android simulados incorporados a CI; lint, tipos y detector verdes.                           |
| T8.3s  | Guía y cierre Android                      | HECHA  | 049877e | Diecinueve entregas Android terminadas, con marca dividida en p1/p2. Proyecto abierto en Studio, guía de firma/respaldo y resultados actualizados después de regresión verde; 36 pruebas de scripts y controles aprobados. No se instaló ni publicó. Sigue el desglose autorizado de quince desde T8.4. |
| T8.3t  | Túnel temporal para Android                | HECHA  | 6389f9d | `android:debug:tunel` detecta el origen HTTPS de Cloudflare, lo entrega solo al build y mantiene el túnel hasta Ctrl+C. Cinco pruebas del script, 46 pruebas de scripts, lint, tipos y detector aprobados.                                                                                              |
| T8.3t1 | Corregir ejecución de pnpm en Windows      | HECHA  | 460fc2c | El flujo detectó que pnpm instala un ejecutable `.exe`; el lanzador usa `cmd.exe` en ese caso y conserva el módulo JavaScript cuando corresponde. Prueba real de pnpm y cinco pruebas del túnel aprobadas.                                                                                              |
| T8.3t2 | Configurar Google durante el build Android | HECHA  | b7491aa | El empaquetado toma el Client ID web público desde `.env` si no se proporciona por entorno, lo incluye solo en `nu-config.js` nativo y elimina el cargador web de Google que bloquea la CSP nativa. Seis pruebas específicas, 48 scripts, lint y tipos aprobados.                                       |

## Diez entregas de notificaciones

Desglose registrado antes de implementar. Se reutilizan las notificaciones y
recordatorios existentes. Una tarea y un commit a la vez.

| ID    | Tarea                                  | Estado | Commit  | Notas                                                                                                                                                                                                                                                                         |
| ----- | -------------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.2a | Contratos y privacidad de avisos       | HECHA  | 8f9ade0 | Contratos estrictos de bandeja, lectura, dispositivos y push; contenido genérico y proveedores permitidos. Casos shared y controles verdes; no se aceptan empresa, destinatario ni referencias privadas.                                                                      |
| T8.2b | Persistencia de entrega y aislamiento  | HECHA  | 7cc3aa8 | Migración aplicada y repetida en bases permitidas. Entregas por destinatario y suscripción, agenda mínima, RLS forzada, unicidad, intentos y coherencia comprobados en PostgreSQL; controles verdes.                                                                          |
| T8.2c | API de bandeja y lectura               | HECHA  | b0cf584 | Bandeja REST privada por empresa y destinatario, paginación, no leídas y versión comprobadas. Textos internos retirados; lectura personal vencida y cancelación probadas. Cinco integraciones de notificaciones y controles verdes.                                           |
| T8.2d | Registro y retiro de dispositivos push | HECHA  | da22bcc | Dispositivos vinculados a sesión, propiedad y plataforma verificadas. Alta repetida conserva una suscripción, retiro conserva referencias y otra cuenta no puede consultar ni modificar. Siete integraciones de notificaciones y controles verdes.                            |
| T8.2e | Adaptadores y configuración push       | HECHA  | 507eafb | Web Push y FCM configurables sin credenciales por omisión; payload genérico, caducidad y fallos simulados. Generador VAPID privado sin sobrescritura, 429 pruebas API, 25 scripts, siete integraciones y controles verdes. Postinstall innecesarios revisados y desactivados. |
| T8.2f | Entrega de avisos y reintentos         | HECHA  | 7ddb683 | Worker pg-boss durable por empresa con transporte simulado, concurrencia sin duplicar confirmados, cinco intentos, limpieza de caducados y revalidación de consentimiento, tareas, permisos y sesiones. Catorce integraciones, 432 pruebas API y controles verdes.            |
| T8.2g | Copia local de la bandeja              | HECHA  | 8d71bcc | Copia reactiva de hasta diez páginas por contexto, filtro y cursor. Ocho casos nuevos prueban respuestas tardías, acuses, retiro, cierre, exportación y datos corruptos sin tocar outbox. 952 pruebas app y controles verdes.                                                 |
| T8.2h | Vista de notificaciones                | HECHA  | f181a10 | Bandeja desde Más y menú, filtros, lectura por teclado, destinos autorizados y lista virtual con 53 avisos. Cuatro E2E reales, recarga PWA, retiro por 403, seis capturas revisadas y axe sin incidencias graves. 952 pruebas app, build y controles verdes.                  |
| T8.2i | Activación push desde Ajustes          | HECHA  | e7cf2bd | Activación explícita desde Ajustes, estado y retiro ligados a cuenta y sesión. Cinco casos nuevos, 957 pruebas app, cuatro E2E de push simulado, permiso bloqueado y worker no disponible; seis capturas revisadas, axe y controles verdes. Sin avisos externos.              |
| T8.2j | Regresión y cierre de diez entregas    | HECHA  | aff41ff | Cierre de diez entregas: build, 2523 pruebas generales, 103 integraciones seleccionadas y 30 E2E aprobados, además de Ajustes y navegación en seis vistas. Comandos, CI, guías y decisiones actualizados; siguen diecinueve entregas autorizadas desde T8.3.                  |

## Diecinueve entregas del panel

Desglose registrado antes de implementar. T8.1a ya terminó; se conservan Inicio,
ventas, cobranza e inventario. Una tarea y un commit a la vez.

| ID    | Tarea                                | Estado | Commit  | Notas                                                                                                                                                                                                                                                             |
| ----- | ------------------------------------ | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.1b | Contrato público y definiciones      | HECHA  | 56b2c54 | Contrato estricto de cinco indicadores, agregados exactos, porcentajes y vigencia; definiciones documentadas. Shared y controles aprobados.                                                                                                                       |
| T8.1c | Calendario del panel                 | HECHA  | 4068ba9 | Calendario documental reutiliza la fecha de empresa; cambio de año, febrero bisiesto, Tijuana y relojes inválidos probados. Shared y controles aprobados.                                                                                                         |
| T8.1d | Ventas y serie diaria                | HECHA  | 18f9da3 | Ventas exactas con serie completa y comparación mensual; transacción RLS, permisos y clientes vigentes. Tres integraciones reales, controles y build API aprobados.                                                                                               |
| T8.1e | Cobranza del panel                   | HECHA  | e3b0ad8 | Cobranza suma saldos oficiales positivos, separa vencimiento local y conserva anticipos fuera del indicador. Aplicaciones múltiples, privacidad y aislamiento probados; integraciones y controles verdes.                                                         |
| T8.1f | Cotizaciones y cierre                | HECHA  | 5b835e0 | Cotizaciones enviadas vigentes y cierre por cohorte documental del mes; borradores y bajas excluidos, sin porcentaje cuando no hay base. Siete integraciones del panel y controles verdes.                                                                        |
| T8.1g | Productos bajo mínimo                | HECHA  | d2c0f05 | Mínimos por producto distinto y almacenes activos; ausencia equivale a cero, igualdad y negativos sin mínimo excluidos. Aislamiento, módulo retirado, nueve integraciones y controles verdes.                                                                     |
| T8.1h | Tareas del día                       | HECHA  | 700eb0a | Tareas del día calculadas entre medianoches locales, incluso con 25 horas. Estado, fecha, asignación, privacidad, contador y empresa probados; once integraciones y controles verdes.                                                                             |
| T8.1i | API agregada autorizada              | HECHA  | ce02653 | Endpoint agregado privado con cinco indicadores, autorización vigente, capacidad y OpenAPI. Quince integraciones del panel y controles verdes; caché interna continúa en j.                                                                                       |
| T8.1j | Caché con contexto                   | HECHA  | 3d767b3 | Caché privada de dos minutos y 200 contextos; identidad, derechos, día y revisión RLS antes de devolver. Expiración, copias independientes, límite e invalidación probados; suites API, integraciones y controles verdes.                                         |
| T8.1k | Aislamiento y revocación             | HECHA  | 0cb94d9 | Caché poblada probada por HTTP: dos empresas, dos membresías del negocio, reasignación, contador, módulos retirados, consulta vencida, cancelación y sesión suspendida. Veintiuna integraciones y controles verdes.                                               |
| T8.1l | Copia local del resumen              | HECHA  | 4bc8a9d | Copia local por contexto, derechos y generación; retiro atómico bloquea respuestas anteriores y no altera outbox. Orden de respuestas, cierre, permisos y datos corruptos probados; app y controles verdes.                                                       |
| T8.1m | Vista y entrada al panel             | HECHA  | e52ff3e | Ruta diferida y enlace desde Inicio conservan la operación previa; cinco indicadores oficiales leídos desde Dexie. E2E del panel, cuatro de Inicio, seis capturas revisadas, axe, app y controles verdes.                                                         |
| T8.1n | Comparación visual de ventas         | HECHA  | 3c32b0b | Ventas compara mes anterior completo, serie SVG con tokens y tabla semántica; geometría decimal exacta sin dependencias. E2E, seis capturas revisadas, axe, shared, app y controles verdes.                                                                       |
| T8.1o | Indicadores y vínculos operativos    | HECHA  | 686c866 | Seguimiento explica vencida, denominador de cierre e inventario compartido; cuatro enlaces autorizados y siembra coherente. E2E, seis capturas revisadas, axe, app y controles verdes.                                                                            |
| T8.1p | Consulta sin red y actualización     | HECHA  | 98ba8ff | Última copia fechada sin red, aviso de vigencia, cero actividad diferenciado de falta de acceso y actualización conservando copia del mismo contexto. Dos E2E, seis capturas revisadas, axe, app y controles verdes.                                              |
| T8.1q | Permisos y teclado en la vista       | HECHA  | bfadc0f | Roles, plan, módulo no descargado, teclado y tabla en ambos temas comprobados. Un 403 retira la copia y explica la pérdida de acceso; instancias anteriores no borran copias nuevas. Seis E2E, seis capturas revisadas, app y controles verdes.                   |
| T8.1r | Cálculos con siembra conocida        | HECHA  | 8cf6946 | Cinco indicadores con centavos, aplicaciones múltiples, anticipo, cancelaciones REST y cambio de zona contra caché poblada. Veintitrés integraciones del panel y controles verdes; medición local acotada registrada para el informe.                             |
| T8.1s | Regresión y CI del panel             | HECHA  | ca2680a | Regresión local aprobada: build, 2485 pruebas generales, 69 integraciones seleccionadas y 22 E2E. Sin fallos ni omisiones; comandos agrupados, CI e informe con medición acotada y capturas revisadas. Lint, tipos y detector verdes.                             |
| T8.1t | Guía y cierre de diecinueve entregas | HECHA  | 4df21ae | Diecinueve entregas terminadas. Guía del panel, README, modelo, decisiones y retoma actualizados tras regresión verde: 2485 generales, 69 integraciones seleccionadas y 22 E2E. Cierre documental con 24 pruebas de scripts y controles aprobados. Continúa T8.2. |

## Quince entregas de venta y cobro sin conexión

Desglose registrado antes de implementar. Se reutilizan API de pagos, borradores,
descargas y motor de sincronización. No se adelantan saldos ni existencias oficiales.

| ID    | Tarea                                     | Estado | Commit  | Notas                                                                                                                                                                                                                          |
| ----- | ----------------------------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T7.6a | Contrato de emisión por sincronización    | HECHA  | dc1c571 | Contrato estricto de emisión con revisión y cuerpo vacío, sin importes ni claves privadas; pruebas shared y controles aprobados.                                                                                               |
| T7.6b | Emitir notas mediante push                | HECHA  | affd351 | Emisión push reutiliza primitivas y copia pública; savepoint revierte salidas parciales ante rechazo. Integraciones reales y controles aprobados.                                                                              |
| T7.6c | Repetición segura de emisión              | HECHA  | f28fae8 | Huella privada, concurrencia, otro op_id, aislamiento, rol revocado, capacidad y conflicto comprobados; ocho integraciones y controles aprobados.                                                                              |
| T7.6d | Intención de emisión en la cola local     | HECHA  | 6c1b11c | Emisión atómica detrás de borrador y edición, revisión congelada y confirmación oficial; sin adelantar saldo ni stock. Pruebas app y controles aprobados.                                                                      |
| T7.6e | Proyección provisional de recibos         | HECHA  | d84422b | Recibo provisional con identidad local, centavos y aplicaciones históricas; cinco pruebas nuevas app y controles aprobados, sin alterar saldos oficiales.                                                                      |
| T7.6f | Registro local de pagos                   | HECHA  | 5e915d7 | Pago y outbox atómicos, reservas exactas, notas con emisión pendiente y bloqueo ante intención REST incierta; pruebas app y controles aprobados.                                                                               |
| T7.6g | Confirmación de pagos en la cola          | HECHA  | 6608bc5 | Adaptador de pagos valida identidad, captura y aplicaciones antes del acuse; orden cliente-emisión-pago, respuesta perdida y monto ajeno comprobados. App y controles aprobados.                                               |
| T7.6h | Referencias locales para cobrar           | HECHA  | acc8061 | Referencias locales paginadas, búsqueda, reservas y catálogo de métodos por huella; descarga automática en sync y retiro por derechos. Pruebas app y controles aprobados.                                                      |
| T7.6i | Emisión desde la vista sin red            | HECHA  | 4c07ad6 | Emisión local confirmada desde la vista, revisión fija y módulo disponible sin red; PWA recarga y reconecta sin duplicados, seis capturas y axe aprobados. App y controles verdes.                                             |
| T7.6j | Recibos pendientes visibles               | HECHA  | efaf698 | Consulta y vistas distinguen captura local, pendiente y revisión; cancelación y adjunto oficiales bloqueados. App, E2E, doce capturas revisadas, axe y controles aprobados.                                                    |
| T7.6k | Formulario de pago sin conexión           | HECHA  | 45cbbec | Formulario con derechos locales, captura atómica, respuestas ligadas al contexto y campos conservados ante fallo; PWA, compatibilidad REST, ocho capturas, axe y controles aprobados.                                          |
| T7.6l | Rechazos y revisión de dinero             | HECHA  | 2078b37 | Revisión distingue emisión y pago; solo reintenta fallos transitorios con comando intacto y derechos actuales. Rechazo de stock bloquea el abono sin dinero ni salidas; app, E2E, seis capturas y controles aprobados.         |
| T7.6m | Flujo PWA de venta y cobro sin red        | HECHA  | e0fa6d0 | E2E PWA en ambos temas: venta y abono sin red, respuestas de emisión y pago perdidas observadas en proxy, recargas y mismas identidades. Stock, centavos y saldos sin duplicados; esperas acotadas y controles aprobados.      |
| T7.6n | Regresión de venta y cobro                | HECHA  | 423cba5 | Regresión aprobada: build, 2447 pruebas generales verificadas, 283 integraciones seleccionadas y 77 E2E. Conflicto entre clientes corregido, seis capturas revisadas y controles verdes; comandos y CI documentados.           |
| T7.6o | Documentación y cierre de quince entregas | HECHA  | 5fe9f2e | Quince entregas terminadas tras regresión aprobada. Guía sin red, README, cobranza, protocolo, modelo, decisiones y retoma coherentes; 24 pruebas de scripts y controles verdes. Continúa T8.1; Inicio operativo ya terminado. |

## Vistas de inventario autorizadas durante el cierre anterior

El usuario pidió continuar con más tareas. Se termina T7.4o en 9cb2c2d y se
registra T7.5 antes de implementar, una entrega a la vez. No se rehace la API.

| ID     | Tarea                                    | Estado | Commit  | Notas                                                                                                                                                                                                                               |
| ------ | ---------------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.5a  | Lectura local exacta de existencias      | HECHA  | df0941e | Lectura autorizada con milésimas, orden y cursor; datos incompletos explícitos, 1058 pruebas shared y 864 app aprobadas, sin costos ni outbox.                                                                                      |
| T7.5b  | Vista de existencias por almacén         | HECHA  | a263aa9 | Vista de existencias con búsqueda, almacenes, orden y cursor; cinco E2E con roles y plan, seis capturas revisadas y axe aprobado.                                                                                                   |
| T7.5c  | Vista de alertas de inventario           | HECHA  | 327a44f | Alertas filtradas antes de cursor, negativos sin mínimo e igualdad; 865 pruebas app, consulta sin red, seis capturas revisadas y axe aprobado.                                                                                      |
| T7.5d1 | Detalle autorizado del movimiento        | HECHA  | e36d431 | Detalle privado con acumulado histórico, aislamiento y costos por permiso; seis integraciones nuevas, cinco de kardex, pruebas shared y API aprobadas.                                                                              |
| T7.5d2 | Vista de kardex por producto             | HECHA  | 9586591 | Kardex y detalle con búsqueda, cursor, acumulado y costos vigentes; 873 pruebas app, cuatro E2E, doce capturas revisadas y axe aprobado.                                                                                            |
| T7.5e  | Intención persistente de movimiento      | HECHA  | a9a7b3d | Intención REST estable por contexto, correcciones con la misma clave y comprobación ligada al autor; ocho integraciones, 878 pruebas app y controles aprobados.                                                                     |
| T7.5f  | Captura de entradas, salidas y mermas    | HECHA  | b660a5f | Formulario de entradas, salidas y mermas con intención estable; 891 pruebas app, cinco E2E, ocho capturas revisadas y axe aprobado.                                                                                                 |
| T7.5g  | Captura de conteo físico                 | HECHA  | 3ac60e1 | Conteo final incluido cero, referencia local explícita y delta exclusivo del servidor; 892 pruebas app, E2E real, ocho capturas revisadas y axe aprobado.                                                                           |
| T7.5h  | Reversos desde kardex                    | HECHA  | 2e462c1 | Reversos desde detalle con motivo y confirmación, recuperación por clave y ventas bloqueadas; 894 pruebas app, tres E2E, doce capturas revisadas y axe aprobado.                                                                    |
| T7.5i  | Consulta sin red y recuperación integral | HECHA  | 7aaeaac | PWA recargable sin red con diez consultas exactas, retiro por derechos y costos pendientes protegidos; 902 pruebas app, cuatro E2E PWA y seis capturas revisadas, axe aprobado.                                                     |
| T7.5j  | Regresión y cierre de vistas             | HECHA  | 9778d46 | Vistas completas y flujo entrada-venta-conteo verificado; build, 2405 pruebas generales, 140 integraciones seleccionadas y 24 E2E aprobados. Seis capturas revisadas, axe y controles aprobados; cierre solicitado, T7.6 pendiente. |

## Veinte entregas adicionales de cobranza e inventario

Ampliación autorizada después de T7.3a-b. Desglose previo; una entrega y un commit
a la vez. Las pruebas preceden al cierre documental. T7.6 conserva dinero sin red.

| ID    | Tarea                                            | Estado | Commit  | Notas                                                                                                                                                                                                                                         |
| ----- | ------------------------------------------------ | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.3c | Configuración de cobranza en la app              | HECHA  | 940d982 | Configuración en Ajustes con versión, calendario y horario; 842 pruebas app, dos E2E y seis capturas revisadas, axe y controles aprobados.                                                                                                    |
| T7.3d | API de subida de comprobantes                    | HECHA  | 07fa579 | Subida multipart privada con tipo real, límite de 5 MiB, imágenes regeneradas, cuota y autor; cuatro integraciones, suite API y controles aprobados.                                                                                          |
| T7.3e | Descarga privada de comprobantes                 | HECHA  | 6aabd4d | Descarga privada desde pago autorizado, integridad de bytes y cabeceras de adjunto; siete integraciones y controles aprobados.                                                                                                                |
| T7.3f | Adjuntar comprobante al registrar pago           | HECHA  | 7444633 | Adjunto opcional con subida explícita, bloqueo ante fallo e identidad persistente del recibo; 848 pruebas app, dos E2E, capturas y axe aprobados.                                                                                             |
| T7.3g | Consulta de comprobantes y regresión de cobranza | HECHA  | 4fdd76c | Consulta de comprobantes completa; 854 pruebas app, siete integraciones, regresión de pagos y recordatorios, E2E y capturas accesibles aprobados. Dinero sin red conserva T7.6.                                                               |
| T7.4a | Contratos de inventario                          | HECHA  | c8bc1cc | Contratos estrictos de existencias, kardex y cinco comandos; decimales, conteo final, motivo y datos privados comprobados. 1056 pruebas shared y controles aprobados.                                                                         |
| T7.4b | Idempotencia de movimientos manuales             | HECHA  | c50d0b4 | Huella privada y canonización de comandos, actor y conteo final; migración repetida en ambas bases, 17 integraciones del libro, suite API y controles aprobados.                                                                              |
| T7.4c | Consulta de existencias por almacén              | HECHA  | 7be806b | Existencias privadas por almacén con ceros, búsqueda literal y cursor; milésimas, cuatro roles, plan y aislamiento en seis integraciones, con controles aprobados.                                                                            |
| T7.4d | Alertas de existencias mínimas                   | HECHA  | 3d6af50 | Alertas por almacén filtradas antes del cursor; ceros, igualdad, mínimo nulo y negativos en dos integraciones nuevas, regresión de existencias y controles aprobados.                                                                         |
| T7.4e | Kardex y proyección de costos                    | HECHA  | 051aab9 | Kardex acumulado antes de filtros y cursor, costos solo autorizados e índice propio; migraciones repetidas, 13 integraciones de consulta, suite shared y controles aprobados.                                                                 |
| T7.4f | Entradas manuales de inventario                  | HECHA  | 093e134 | Entradas manuales con clave, huella, motivo, costo autorizado y auditoría única; cuatro integraciones nuevas y 17 del libro, con controles aprobados.                                                                                         |
| T7.4g | Salidas manuales de inventario                   | HECHA  | 9cb6e89 | Salidas manuales con signo asignado por el servidor y stock negativo según empresa; tres integraciones nuevas, entradas y libro en verde, con controles aprobados.                                                                            |
| T7.4h | Ajustes con motivo                               | HECHA  | 8d4ffc2 | Ajustes por conteo físico bajo bloqueo, cero, idempotencia tras entradas posteriores y concurrencia; diez integraciones manuales y controles aprobados.                                                                                       |
| T7.4i | Mermas de inventario                             | HECHA  | ab44eb5 | Mermas con motivo, tipo e identidad propios; cantidad contraria y configuración de negativos conservadas. Doce integraciones manuales y controles aprobados.                                                                                  |
| T7.4j | Reversos manuales autorizados                    | HECHA  | 051de4d | Reversos autorizados con cantidad contraria y vínculo inmutable; bloqueo de ventas y negativos, aislamiento e idempotencia. Dieciséis integraciones manuales y controles aprobados.                                                           |
| T7.4k | Persistencia del verificador de inventario       | HECHA  | dff4208 | Agenda técnica, cola y evidencia inmutable con RLS forzada y referencias compuestas; migración repetida en ambas bases, dos integraciones de permisos y controles aprobados.                                                                  |
| T7.4l | Verificar existencias contra el libro            | HECHA  | b9a02ab | Verificador por lotes contra suma exacta del libro; evidencia deduplicada, faltantes, caché huérfana, baja, aislamiento y rollback. Cinco integraciones y controles aprobados, sin reparar stock.                                             |
| T7.4m | Programación y worker de inventario              | HECHA  | 2216416 | Worker integrado con pg-boss, próximas 03:00 locales, continuidad y errores generales; nueve integraciones con cola real, suite API y controles aprobados.                                                                                    |
| T7.4n | Regresión integral de inventario                 | HECHA  | 2c251d6 | Regresión aprobada: build, 2346 pruebas generales, 1278 integraciones completas más dos casos nuevos de conservación y 28 E2E. UUID canónico y archivos históricos protegidos; controles aprobados.                                           |
| T7.4o | Documentación y cierre del lote                  | HECHA  | 9cb2c2d | Veinte entregas completas, documentación y retoma actualizadas tras regresión. Guías de cobranza e inventario, modelo, decisiones y README coherentes; pruebas de scripts y controles aprobados. Continuar T7.5 por autorización del usuario. |

## Dos entregas de Cobros de hoy

Desglose previo de T7.3: autorización vigente del enlace y después vista completa.
La configuración de cobranza en la app conserva T7.3c; la captura sin red T7.6.

El usuario autorizó otras veinte entregas después de cerrar T7.3b. Registrar su
desglose al terminar este lote y continuar en orden desde T7.3c.

| ID    | Tarea                                     | Estado | Commit  | Notas                                                                                                                                                                                                                                                |
| ----- | ----------------------------------------- | ------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.3a | Preparación autorizada de WhatsApp        | HECHA  | b4472b0 | Preparación privada de WhatsApp con versión, autorización, contacto y saldo vigentes, sin modificar estado o dinero. 42 integraciones de recordatorios, suite API y controles aprobados.                                                             |
| T7.3b | Vista Cobros de hoy y confirmación manual | HECHA  | c7b58af | Cobros de hoy con lista, tabla, búsqueda, cursor, mensaje y confirmación manual. 835 pruebas app y 23 E2E de cobranza/pagos aprobados; seis capturas y modal revisados, axe limpio y controles aprobados. Sigue la ampliación de veinte desde T7.3c. |

## Lote de veinte entregas de pagos y recordatorios

Desglose registrado antes de implementar. Una entrega a la vez; pruebas antes
del cierre documental. La captura sin conexión conserva T7.6 y las vistas T7.3.

| ID      | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                                                           |
| ------- | ------------------------------------------ | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.1q6a | Contratos de comandos de pago              | HECHA  | 1bf7b7a | Contratos estrictos de registro y cancelación; pruebas shared y controles aprobados.                                                                                                                            |
| T7.1q6b | Identidad estable del recibo               | HECHA  | 9b231f2 | Identidad interna estable y clave derivada; REST conserva sus IDs. Dos integraciones y controles aprobados.                                                                                                     |
| T7.1q6c | Registrar pagos por push                   | HECHA  | 15dfec0 | Registro por push conserva recibo y aplicaciones; repetición por operación o entidad sin duplicados. Integraciones y controles aprobados.                                                                       |
| T7.1q6d | Cancelar pagos por push                    | HECHA  | dd12ad2 | Cancelación por push con permiso y versión; restaura saldo sin borrar historia. Cuatro integraciones y controles aprobados.                                                                                     |
| T7.1q6e | Seguridad y concurrencia de push           | HECHA  | deb0552 | Huella privada de operaciones, concurrencia y reautorización comprobadas; migración repetida en ambas bases, ocho integraciones y controles aprobados.                                                          |
| T7.1q6f | Regresión y cierre de sincronización       | HECHA  | 2d16141 | T7.1 terminada: 2264 pruebas generales, 73 integraciones de pagos/saldos/sync y build aprobados; documentación y controles actualizados.                                                                        |
| T7.2a   | Contratos de configuración y recordatorios | HECHA  | d855db1 | Contratos estrictos de configuración, filtros y recordatorios; calendario acotado y diez casos nuevos shared aprobados, junto con los controles.                                                                |
| T7.2b   | Persistencia de configuración y avisos     | HECHA  | b3625bf | Tablas y Prisma de configuración, recordatorios y notificación interna con RLS; migración repetida en ambas bases. Dos integraciones y controles aprobados.                                                     |
| T7.2c   | Aislamiento y restricciones de cobranza    | HECHA  | 30fc12f | Aislamiento, referencias compuestas, calendario SQL, identidad e historia protegidos. Tres integraciones y controles aprobados; migración repetida en ambas bases.                                              |
| T7.2d   | API de configuración de cobranza           | HECHA  | 2b22612 | GET y PUT de configuración con permiso, plan, versión, calendario y auditoría; cuatro integraciones y controles aprobados.                                                                                      |
| T7.2e   | Calendario de recordatorios por empresa    | HECHA  | 45ed10c | Calendario puro por empresa, cinco desplazamientos, medianoche, horario estacional y límites de fecha; nueve casos nuevos shared y controles aprobados.                                                         |
| T7.2f   | Mensajes sugeridos y consentimiento        | HECHA  | a890d64 | Mensajes desde plantilla con centavos exactos, enlace manual y oposición al contacto; ocho casos API nuevos y controles aprobados.                                                                              |
| T7.2g   | Generación transaccional de recordatorios  | HECHA  | 3e285ef | Generación transaccional por empresa y lotes; cinco desplazamientos y notificaciones genéricas con actor nulo comprobados. Dos integraciones y controles aprobados.                                             |
| T7.2h   | Idempotencia y privacidad del generador    | HECHA  | 62218a8 | Generación concurrente e idempotente, oposición, pago completo, roles, plan, aislamiento y rollback de notificación comprobados; cinco integraciones y controles aprobados.                                     |
| T7.2i   | Consulta autorizada de recordatorios       | HECHA  | a7b169a | Lista privada por fecha y cursor con alcance actual, saldo y mensaje vigentes; cuatro integraciones y controles aprobados, sin enviar mensajes.                                                                 |
| T7.2j   | Confirmación explícita de contacto         | HECHA  | c85fd9a | Confirmación manual con versión y auditoría; revalida permisos, contacto, saldo y suscripción. Cinco integraciones y controles aprobados, sin contactar servicios externos.                                     |
| T7.2k   | Despacho diario a pg-boss                  | HECHA  | e750a93 | Agenda técnica y publicación atómica en pg-boss por hora local; ocho integraciones de calendario, concurrencia, rollback y permisos, con controles aprobados.                                                   |
| T7.2l   | Worker y recuperación de trabajos          | HECHA  | 485eb72 | Worker diario integrado al proceso existente, continuidad durable y errores generales. Siete casos worker, suite API e integración pg-boss real y controles aprobados.                                          |
| T7.2m   | Regresión integral de recordatorios        | HECHA  | ebc6dc3 | Aprobados build, 2298 pruebas generales, 1214 integraciones completas y 16 E2E. Refuerzo final de horario y reloj del worker: 37 integraciones de recordatorios, suite API y controles aprobados.               |
| T7.2n   | Documentación y cierre del lote            | HECHA  | f787fc6 | Veinte entregas terminadas. Guía de cobranza, README, modelo, decisiones y retoma actualizados tras la regresión; pruebas de documentación y controles aprobados. Seguir en T7.3 sin rehacer vistas terminadas. |

## Cinco entregas de consulta de pagos

El usuario solicita cinco tareas y mantiene la prioridad de vistas. Se divide T7.1q
antes de implementar: contratos de copia, bootstrap, pull, lectura local y vistas.
Las pruebas preceden al cierre documental. Registrar y cancelar pagos por push
conserva T7.1q6; la captura sin conexión conserva T7.6. No se marca el padre completo.

| ID     | Tarea                                       | Estado | Commit  | Notas                                                                                                                                                                                                                                                                                        |
| ------ | ------------------------------------------- | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.1q1 | Contrato de copia de recibo                 | HECHA  | 03da7a1 | Copia estricta sin claves internas; importes e historia validados, frontera de descarga preparada y rollback probado. 1033 pruebas shared y 815 app, lint, tipos y detector aprobados.                                                                                                       |
| T7.1q2 | Descarga inicial de pagos                   | HECHA  | 1d2a737 | Bootstrap de recibos con aplicaciones completas, permisos, empresa, clientes del plan y ventana de 90 días más saldo a favor. 21 integraciones y 384 pruebas API, build, lint, tipos y detector aprobados.                                                                                   |
| T7.1q3 | Actualizaciones y retiros de pagos          | HECHA  | 11944b2 | Pull incorpora cancelación, historia, nombre vigente, retiros y restauración con marcas exactas. Medianoche local y pérdida de propiedad comprobadas. 25 integraciones, 384 pruebas API y controles aprobados; generación de contexto renovada.                                              |
| T7.1q4 | Lectura reactiva de pagos en el dispositivo | HECHA  | e61b1a3 | Lector reactivo con filtros, cursor y permiso actual; revalida padre, huella, época y retiros. Adopción REST sin adelantar cursor ni revivir bajas. 822 pruebas app, lint, tipos y detector aprobados.                                                                                       |
| T7.1q5 | Lista y detalle de pagos sin conexión       | HECHA  | 1be806f | Lista y detalle consultan Dexie y se reabren sin red; registro y cancelación adoptan respuestas confirmadas. Cuatro E2E nuevos más doce de regresión, seis capturas revisadas y axe limpio. 822 pruebas app, build, lint, tipos y detector aprobados. Lote de cinco terminado; sigue T7.1q6. |
| T7.1q6 | Registro y cancelación por push             | HECHA  | 2d16141 | Seis partes q6a-f terminadas; identidad, huella, concurrencia y regresión comprobadas.                                                                                                                                                                                                       |

## Prioridad de vistas solicitada por el usuario

El usuario pide continuar con énfasis en vistas. Se priorizan estas tres pantallas
con sus API existentes; una a la vez, pruebas y capturas antes del cierre documental.
T7.1q conserva su pendiente. No se modifican planes ni datos de desarrollo del usuario.

| ID     | Tarea                                | Estado | Commit               | Notas                                                                                                                                                                                                                                                               |
| ------ | ------------------------------------ | ------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8.1a  | Inicio operativo                     | HECHA  | a9a671f              | Inicio operativo conectado a permisos, capacidades y sincronización reales. 807 pruebas app, cuatro E2E y build aprobados; seis capturas revisadas y axe limpio. Lint, tipos y detector verdes.                                                                     |
| T8.5a  | Plan y uso                           | HECHA  | 022060d              | Plan conectado a suscripción y uso reales, límites exactos, permisos y estados de red. Tres E2E, seis capturas revisadas y axe limpio; 810 pruebas app, build, lint, tipos y detector aprobados.                                                                    |
| T1.7d  | Vistas de equipo e invitaciones      | HECHA  | 1645d96              | Equipo conectado: lista y filtros, invitaciones, rol, estado y alcance con versión y confirmaciones. Cinco E2E, seis capturas y formularios revisados, axe limpio. 814 pruebas app, build y tipos aprobados; cierre de lint y detector verificado antes del commit. |
| T1.7e  | Rol y permisos de mi cuenta          | HECHA  | 8662fe2              | Permisos de la sesión con alcance por acción. Dueño y Vendedor invitado verificados con seis capturas y axe.                                                                                                                                                        |
| T1.7f  | Aceptación de invitaciones en la app | HECHA  | Este commit [T1.7f]  | Enlace del correo, aceptación, inicio de sesión y rol de Vendedor en Ajustes verificados.                                                                                                                                                                           |
| T1.7g1 | Entrada al negocio invitador         | HECHA  | 505219b              | El login verifica la membresía invitada y abre el negocio para cuentas nuevas y existentes.                                                                                                                                                                         |
| T1.7g2 | Cambio de negocio desde Ajustes      | HECHA  | Este commit [T1.7g2] | Selector con rol y contexto renovado, cola local protegida y prueba de ida y vuelta con dos pestañas.                                                                                                                                                               |

## Incidencia de carga diferida

T2.1d se divide antes de ampliar pruebas y capturas; una parte a la vez.

| ID     | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                                                                                                           |
| ------ | ------------------------------------------ | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T2.1d1 | Carga de shared y recuperación de apertura | HECHA  | b5e0ba2 | Carga real corregida y confirmada por el usuario. Excluidos shared y dependencias runtime de prebundle; recuperación de apertura sin borrar cola; diagnóstico seguro. 804 pruebas app, lint, tipos y detector aprobados.                                        |
| T2.1d2 | Regresión de desarrollo y cierre           | HECHA  | 356363d | E2E Angular/API real con apertura fallida, reintento, login, recarga, Clientes y cierre aprobado. Seis capturas revisadas y axe limpio. 804 pruebas app de d1, lint, tipos, detector y build aprobados; procesos persistentes activos. Usuario confirma acceso. |

## Incidencia de desarrollo

| ID    | Tarea                         | Estado | Commit  | Notas                                                                                                                                                                                                                                                                                   |
| ----- | ----------------------------- | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T2.1c | Corregir origen de desarrollo | HECHA  | 76744ad | dev:app anuncia localhost y coincide con APP_ORIGIN. Login, recarga con rotación, Clientes, cierre y rechazo de orígenes ajenos verificados con Angular/proxy reales. 384 pruebas API, 29 integraciones, un E2E nuevo y 24 pruebas de scripts aprobados; lint, tipos y detector verdes. |

Incidencia priorizada por solicitud explícita del usuario antes de T7.1q.

## Punto de retoma

26 nov 2026: Integración de `origin/main` (PR #12 de accesibilidad, vocabulario centralizado `TEXTOS_INTERFAZ`, calendario de tareas y campos con ayuda `nu-campo`) con el rediseño visual local (barra lateral plegable traslúcida, modales con `.nu-modal-*` y animaciones `motion`, captura de cobro en modal y diseños adaptables).

Bloques locales integrados en el rediseño visual previo:

- T-ui-seguimiento (EN CURSO): oportunidades, importación de datos, bandeja de notificaciones y centro de sincronización.
- T-ui-tareas, T-ui-inventario, T-ui-catalogo, T-ui-cotizacion-detalle, T-ui-cotizaciones-lista, T-ui-ventas-modales, T-ui-ventas-formularios, T-ui-ventas, T-ui-clientes, T-ui-panel, T-ui-inicio: rediseños visuales, modales de captura/edición y estilos globales consolidados con las mejoras de accesibilidad del PR #12.

Historial del PR #12 (`codex/mejora-visual-accesibilidad`).

24 nov 2026 · T-SUS.5b HECHA. El Dueño puede abrir Stripe para probar el pago
de Inicio mensual, consultar el resultado al volver y cancelar la renovación.
El recorrido de Playwright pasó con PostgreSQL y el transporte de Stripe
simulado. Las seis vistas de `docs/capturas/T-SUS.5b/` se revisaron con axe.
La migración ya está aplicada en desarrollo y prueba. T-SUS.5c se retoma con
la configuración del sandbox en [Plan de suscripciones](PLAN-SUSCRIPCIONES.md).

24 nov 2026 · T-SUS.5a HECHA. La API valida titular y contraseña, persiste el
intento y confirma cada cobro una sola vez. Pasaron las integraciones del
operador y Stripe con transporte simulado, lint, tipos y pruebas API. Los
parámetros de prueba se documentan en `.env.example`. Sigue el checkout web
en T-SUS.5b y la comprobación con credenciales del proveedor.

24 nov 2026 · T1.7g2 HECHA. **Ajustes > Tu cuenta > Cambiar de negocio**
lista las membresías vigentes y rota la sesión al cambiar. La app regresa
a Inicio con los permisos del destino e invalida la copia local anterior.
La misma transacción de IndexedDB comprueba los cambios pendientes y protege
la cola al cambiar de empresa. Otra pestaña conserva el contexto que ya
preparó la primera. El recorrido PWA alternó entre Dueño y Vendedor y
comprobó los clientes de cada negocio. Verificar con el build y
`node --test --test-concurrency=1 scripts/equipo-ui.e2e.mjs`. Se revisaron
seis capturas de `docs/capturas/T1.7g2/` con axe.

24 nov 2026 · T1.7g1 HECHA. El formulario de invitación recibe la membresía
confirmada y la pasa al inicio de sesión en el estado de navegación. La API
verifica la contraseña, la pertenencia y la vigencia antes de abrir el negocio.
Pasaron 30 integraciones, dos recorridos PWA, seis vistas con axe, builds,
lint y tipos. El selector quedó en T1.7g2.

24 nov 2026 · T1.7f HECHA. El enlace del correo abre `/acceso/invitacion` y
la app retira el token de la URL. La aceptación exige confirmar los documentos
vigentes y usa la API de invitaciones. La prueba abre el enlace real de un
correo sintético, acepta desde la PWA y comprueba los permisos del Vendedor
tras iniciar sesión. Pasaron 23 pruebas de Equipo e invitaciones con
`node --test --test-concurrency=1 scripts/equipo-ui.e2e.mjs scripts/invitaciones.integration.mjs`,
`pnpm e2e:enlaces`, `pnpm e2e:acceso`, lint, tipos y build. Se revisaron seis
capturas con axe. T1.7g1 agregó la entrada directa al negocio invitador.

24 nov 2026: T1.7e HECHA. **Ajustes > Tu cuenta > Permisos del negocio**
muestra los permisos de la sesión confirmada y el alcance de cada acción.
Pasaron 23 pruebas de Equipo e invitaciones con
`node --test --test-concurrency=1 scripts/equipo-ui.e2e.mjs scripts/invitaciones.integration.mjs`,
`pnpm e2e:ajustes`, build, lint y tipos. Se revisaron seis capturas en
`docs/capturas/T1.7e/` con axe. Esa prueba aceptaba la invitación por la API
antes de iniciar sesión en la app.

24 nov 2026: T-SUS.4 HECHA. El plan de suscripciones queda versionado con la
evidencia del flujo manual y los requisitos de pruebas y producción. Se
comprobaron las referencias locales y Ajustes en el navegador con
`pnpm e2e:ajustes`. Pendientes la aprobación de la primera oferta, el titular
por empresa y la preparación de datos para cobro.

24 nov 2026: T-SUS.3c HECHA. Quedó verificado el recorrido manual de suscripción
con el operador y el Dueño, desde el alta de vigencia y gracia hasta la
consulta, la exportación y la reactivación. Pasaron las 10 pruebas de Plan y
Equipo con `node --test --test-concurrency=1 scripts/plan-ui.e2e.mjs scripts/equipo-ui.e2e.mjs`,
`pnpm test`, lint, tipos y los builds de API y PWA. Se revisaron seis capturas
con axe. La integración de pasarela queda fuera de este alcance.

23 nov 2026: T-SUS.3b HECHA. La API y la consola registran el fin del periodo
y la gracia de una vigencia manual. Pasaron 19 pruebas de administración,
consola y cambio integral, además de 31 pruebas unitarias de API, lint y tipos.
Sigue T-SUS.3c, recorrido del Dueño en la PWA.

23 nov 2026: T-SUS.3a HECHA. Migración aplicada en desarrollo y prueba. Pasaron
las integraciones de administración, usuarios, suscripción y cambio integral,
además de las pruebas de consola, lint, tipos y detector de emojis. Sigue registrar
la vigencia manual en T-SUS.3b.

23 nov 2026: T-SUS.2 HECHA. Se conserva al Dueño activo y verificado más antiguo.
La suspensión de excedentes conserva sus membresías y se confirma en el primer
acceso autenticado o antes de un cambio de plan por API. El Dueño puede reactivar
desde Equipo dentro del cupo actual. Verificar tras el build de API con
`node --test --test-concurrency=1 scripts/usuarios.integration.mjs scripts/sesiones.integration.mjs`.
Pasaron 75 integraciones, 509 pruebas de API y cinco E2E de Equipo.

23 nov 2026: T-SUS.1b HECHA. El Dueño consulta los registros por tipo y descarga
el JSON desde Plan y uso. Verificar con el build de API y PWA y
`node --test --test-concurrency=1 scripts/plan-ui.e2e.mjs`. Las seis capturas
están en [T-SUS.1b](capturas/T-SUS.1b/). La entrega del archivo al selector
nativo se verificó con una prueba unitaria. Queda local el borrador
`docs/PLAN-SUSCRIPCIONES.md`. No hay otra tarea autorizada.

23 nov 2026: T-SUS.1a HECHA. Gratis se aplica por fecha y el Dueño conserva
consulta y descarga del historial. Verificar con build de API y
`node --test --test-concurrency=1 scripts/suscripcion.integration.mjs scripts/planes-cambio-integral.integration.mjs scripts/exportaciones.integration.mjs`.

23 nov 2026: T-SUS.0 HECHA. Verificar con `pnpm --filter api test admin entorno.spec`
y, tras compilar la API, `node --test --test-concurrency=1 scripts/admin-plan.integration.mjs scripts/planes-cambio-integral.integration.mjs scripts/openapi.integration.mjs`.
Las 17 integraciones pasaron en `nucleo_test`. La API deniega por omisión el cambio
manual por HTTP hasta configurar `OPERADORES_PLANES_IDS`. El usuario aprobó como
política futura volver a Gratis con los datos y el historial. Su implementación
requiere una tarea posterior. El borrador `docs/PLAN-SUSCRIPCIONES.md` permanece local,
fuera del commit de esta corrección.

23 nov 2026: T11 cerrada. La fase UX está lista en `codex/mejora-visual-accesibilidad`
para revisión y squash. Verificar con `pnpm test`, `pnpm e2e:panel:compilada`,
`node scripts/panel-calendario-ui.e2e.mjs` y los recorridos indicados en PLAN-UX.

23 nov 2026: T2c3 cerrada. Sigue T11, regresión general y revisión en Android.
Las capturas se generan con build app y las suites `panel-ui`,
`panel-indicadores-ui` y `panel-calendario-ui` con `--capturas --capturas-estilo`.

23 nov 2026: T2c2 cerrada. Sigue T2c3, estilos de Inicio y Resumen.
Verificar con build app y `node scripts/clientes.e2e.mjs --capturas --capturas-estilo`
y `node scripts/crm-tareas-offline.e2e.mjs --capturas --capturas-estilo`.

23 nov 2026: T2c1 cerrada. Sigue T2c2, estilos de CRM. Verificar con build app,
`node scripts/plan-ui.e2e.mjs --capturas --capturas-estilo` y
`node scripts/verificar-ajustes.mjs --capturas`. Rama UX local para squash.

23 nov 2026: T10 cerrada. Sigue T2c1, estilos de Administración y Ajustes.
Verificar Plan y uso con build app, `node scripts/plan-ui.e2e.mjs --capturas`
y `node --test scripts/admin-cambiar-plan.spec.mjs`. Rama UX local para squash.

23 nov 2026: T8c3 cerrada. Sigue T10, confirmar modalidad de cambio de plan.
Verificar Historial con build app, `node scripts/bitacora-ui.e2e.mjs --capturas`
y `node scripts/privacidad-cliente-ui.e2e.mjs`. Rama UX local para squash.

23 nov 2026: T8c2 cerrada. Sigue T8c3, Historial de movimientos en Ajustes.
Verificar con build app y las suites `inventario-existencias-ui` e
`inventario-kardex-ui` con `--capturas`. Rama UX local para squash.

23 nov 2026: T8c1 cerrada. Sigue T8c2, existencias y movimientos de inventario.
Para verificar Cobros, ejecutar build app y las suites `cobranza-ui`,
`cobros-hoy-ui` y `pagos-ui` con `--capturas`. Rama UX local para squash.

23 nov 2026: T8b cerrada. Sigue T8c1, listas de Cobros. Verificar ventas con
build app y `node scripts/ventas-listas-adaptables.e2e.mjs --capturas`.
Rama UX local para squash.

23 nov 2026: T8a cerrada. Sigue T8b, listas de cotizaciones, pedidos y notas.
Verificar Clientes con build app, `node scripts/clientes.e2e.mjs` y
`pnpm e2e:clientes --capturas`. Rama UX local para squash.

23 nov 2026: T9l cerrada. Sigue T8a, lista y tabla de Clientes. Verificar con
build app y `node scripts/cobranza-configuracion-ui.e2e.mjs --capturas`.
Rama UX local para squash.

23 nov 2026: T9k cerrada. Sigue T9l, configuración de recordatorios de cobro.
Verificar con build app, `node scripts/importaciones-ui.e2e.mjs --capturas`
y `node scripts/importaciones-revision.mjs`. Rama UX local para squash.

23 nov 2026: T9j cerrada. Sigue T9k, ayudas de importación. Verificar Equipo con
build app y `node scripts/equipo-ui.e2e.mjs --capturas`. Rama UX local para squash.

23 nov 2026: TC2 cerrada. Sigue T9j, formulario de Equipo. Para verificar la
agenda, ejecutar build app y `node scripts/panel-calendario-ui.e2e.mjs --capturas`.
El resto del alcance sigue en el checklist de PLAN-UX. Rama UX local para squash.

23 nov 2026: TC1 cerrada. Sigue TC2, integración en Resumen. Verificar el
adaptador con `pnpm --filter app test --include '**/agenda-tareas.spec.ts' --include '**/crm-local.spec.ts'`.

23 nov 2026: T9i cerrada. Sigue TC1 y después TC2, calendario en Resumen.
Verificar el formulario con build app y `node scripts/crm-tareas-offline.e2e.mjs --capturas`.
Después del calendario, retomar T9j. Rama UX local para squash.

23 nov 2026: T9h cerrada. Sigue T9i, captura de tareas. Verificar con build app,
`node scripts/inventario-formulario-ui.e2e.mjs --capturas` y las suites
`scripts/inventario-conteo-ui.e2e.mjs` y `scripts/inventario-reverso-ui.e2e.mjs`.
Capturas en `docs/capturas/T-UX.9h/`. Rama UX local para squash.

23 nov 2026: T9g cerrada. Sigue T9h, captura de movimientos de inventario.
Verificar con build app y `node scripts/categorias.e2e.mjs --capturas`.
Capturas en `docs/capturas/T-UX.9g/`. Rama UX local para squash.

23 nov 2026: T9f cerrada. Sigue T9g, categorías. Verificar con build app y
`node scripts/productos-formulario.e2e.mjs --capturas`.
Capturas en `docs/capturas/T-UX.9f/`. Rama UX local para squash.

23 nov 2026: T9e cerrada. Sigue T9f, formulario de productos. Verificar con
build app, `node scripts/pagos-formulario.e2e.mjs --capturas` y
`node --test --test-concurrency=1 scripts/pagos-pendientes-ui.e2e.mjs scripts/venta-cobro-offline.e2e.mjs`.
Capturas en `docs/capturas/T-UX.9e/`. Rama UX local para squash.

23 nov 2026: T9d cerrada. Sigue T9e, formulario de cobros. Verificar con build app,
`node scripts/verificar-formulario-clientes.mjs --capturas` y
`node --test --test-name-pattern 'clientes reales: crear.*375 en claro' scripts/clientes.e2e.mjs`.
Capturas en `docs/capturas/T-UX.9d/`. Rama UX local para squash.

23 nov 2026: T9c cerrada; sigue T9d, formulario de clientes. Verificar con build
app y `node scripts/notas-venta-ui.e2e.mjs --capturas`. Capturas en
`docs/capturas/T-UX.9c/`. Rama UX local, sin archivos pendientes al cerrar.

23 nov 2026: T9b cerrada; sigue T9c, cabecera de notas de venta, después T9d, cliente.
Verificar con build app y `node scripts/pedidos-ui.e2e.mjs --capturas`.
Respuesta perdida revalidada con `node --test --test-name-pattern 'una respuesta perdida de sync' scripts/pedidos-ui.e2e.mjs`.
Lint, tipos y detector aprobados; capturas en `docs/capturas/T-UX.9b/`.
Sin archivos pendientes tras este commit. Misma rama UX para squash, sin push.

23 nov 2026: T9a cerrada; sigue T9b, cabecera de pedidos, después T9c, notas.
Verificar con `pnpm --filter app test`, build app,
`node scripts/campos-cotizacion-ui.e2e.mjs --capturas`,
`node --test --test-name-pattern 'cotizaciones completas' scripts/cotizaciones-ui.e2e.mjs`,
`node --test --test-concurrency=1 --test-name-pattern 'pedidos completos|venta completa' scripts/pedidos-ui.e2e.mjs scripts/notas-venta-ui.e2e.mjs`,
lint, tipos y detector. Las seis cotizaciones se revalidaron tras reparar el
helper de target-size; las doce ventas/pedidos pasaron en la regresión amplia.
Capturas: `docs/capturas/T-UX.9a/`. Sin archivos pendientes tras este commit.
Misma rama UX local para squash; sin cambios de rutas, API, dinero o motor.

23 nov 2026: T3 cerrada; sigue T9a (cotizaciones y campos compartidos), luego T9b/T9c.
Verificar con `pnpm --filter app exec ng test --watch=false --include src/app/shared/campo.component.spec.ts`,
servidor `pnpm --filter app dev --hmr=false --live-reload=false`,
`node scripts/verificar-campo.mjs` y `node scripts/verificar-estilos.mjs T-UX.3`.
Detener el servidor antes de `pnpm typecheck` porque el build compartido limpia
temporalmente sus declaraciones. Build app, lint, tipos y detector aprobados.
Capturas en `docs/capturas/T-UX.3/`. Sin archivos pendientes tras este commit.
Contrato de adopción en PLAN-UX.md; misma rama UX local, sin push.

23 nov 2026: T7b2 cerrada; sigue T3 y después adopción por formulario T9.
Verificar con build app, `pnpm --filter app test`,
`node scripts/guardado-ui.e2e.mjs --capturas`,
`node scripts/verificar-estado-sync.mjs --capturas`, el mismo con `--revision`,
`node scripts/inicio-ui.e2e.mjs --capturas` y `node --test scripts/dinero-rechazos-ui.e2e.mjs`.
Capturas en `docs/capturas/T-UX.7b2/`. Sin archivos sin commit al cierre.
Se mantienen rutas y motor de sincronización, rama UX local y squash del usuario.

23 nov 2026: T7b1 cerrada; sigue T7b2 (navegación, títulos, referencias y regresión
integral del guardado), después T3. Verificar con build app,
`node scripts/verificar-estado-sync.mjs --capturas`, el mismo comando con `--revision`,
`node scripts/inicio-ui.e2e.mjs --capturas` y unitarias de EstadoSync/AvisoGuardado.
Controles lint/tipos/detector. Capturas en `docs/capturas/T-UX.7b1/`.
Sin archivos sin commit al cierre. Se conserva la misma rama UX para squash.

23 nov 2026: T7a4b2b cerrada; sigue T7b, Estado de guardado, después T3.
Verificar con build app, `node scripts/comprobantes-ui.e2e.mjs --capturas`,
`node --test --test-concurrency=1 scripts/dinero-rechazos-ui.e2e.mjs scripts/dinero-conflicto-cliente.e2e.mjs scripts/venta-cobro-offline.e2e.mjs`,
unitarias de revision-pendientes, repositorio-pagos, crm-escritura y comprobante-carga,
lint, tipos y detector. Capturas en `docs/capturas/T-UX.7a4b2b/`.
Sin archivos pendientes tras este commit, sin nuevas decisiones de negocio.
Misma rama UX; el usuario hará squash. Sin push ni merge.

23 nov 2026: T7a4b2a cerrada; sigue T7a4b2b y después T7b.
Verificar con `pnpm --filter app test`, build app,
`node scripts/verificar-consulta-cliente.mjs --capturas`,
`node scripts/verificar-referencias-crm.mjs --cobros --capturas`,
`node scripts/inicio-ui.e2e.mjs --capturas` y regresiones panel-acceso/pagos-pendientes.
Capturas: `docs/capturas/T-UX.7a4b2a/`. Sin cambios pendientes tras este commit.
Las nuevas reglas visuales están en `3b0e5f9`; misma rama UX, sin push.

23 nov 2026: reglas visuales actualizadas por petición expresa del usuario.
AGENTS.md y PLAN-UX.md permiten más colores, radios y elementos de las referencias
sin reducir accesibilidad. Lint, tipos y detector aprobados. Continúa T7a4b2a,
con cambios de interfaz, scripts y capturas aún sin commit; la consulta sintética
ya usa copias completas de cotización/pedido y pasó seis vistas con axe.
Se corrigió el área táctil del enlace de sincronización de la consulta del cliente.
Falta cerrar verificación y documentación de esta tarea; después T7a4b2b y T7b.
Se mantiene `codex/mejora-visual-accesibilidad` para squash posterior. Sin push.

23 nov 2026: T-UX.7a4b1 terminada; sigue T7a4b2 (referencias de Inicio, Clientes,
Notas, Resumen, plan y comprobantes, más auditoría), después T7b.
Rama `codex/mejora-visual-accesibilidad`; todos los commits locales para squash del usuario.
Verificar con build app, `node scripts/cobranza-ui.e2e.mjs --capturas`,
`node scripts/cobros-hoy-ui.e2e.mjs --capturas`,
`node scripts/cobranza-configuracion-ui.e2e.mjs --capturas`,
`node --test scripts/pagos-integrales.e2e.mjs`, unitarias de textos/títulos/migajas
y controles lint/tipos/detector. Capturas en `docs/capturas/T-UX.7a4b1/`.
Archivos sin commit al cierre: ninguno. Sin decisiones pendientes para T7a4b2.

23 nov 2026: T-UX.7a4a terminada; sigue T7a4b1 (cuenta, cobros de hoy,
configuración, títulos y migajas), luego T7a4b2 (referencias) y T7b.
Se reafirmó trabajar y dejar todos los commits en `codex/mejora-visual-accesibilidad`;
el usuario hará squash al final. Sin push ni merge.
Verificar: `pnpm --filter app test`, build app, `node scripts/pagos-formulario.e2e.mjs --capturas`,
los siete E2E de regresión de cobros, comprobantes y captura local, y seis casos
`venta completa` de `scripts/notas-venta-ui.e2e.mjs`. Controles lint, tipos y detector.
Capturas en `docs/capturas/T-UX.7a4a/`; archivos sin commit al cierre: ninguno.
Conservar Pagos en PDF y mensajes al cliente. Sin decisiones pendientes.

23 nov 2026: T-UX.7a3 terminada; sigue T7a4a (formulario y acción Registrar cobro),
después T7a4b (referencias) y T7b (Estado de guardado). Rama de UX sin push.
Verificar con build app, `node scripts/pagos-ui.e2e.mjs --capturas`,
`node scripts/cobranza-ui.e2e.mjs --capturas`, pruebas de textos/títulos/migajas,
`pnpm lint`, `pnpm typecheck` y `pnpm check:emoji`. Capturas en `docs/capturas/T-UX.7a3/`.
Archivos sin commit al cierre: ninguno. Sin cambios de rutas, permisos o datos.

23 nov 2026: T-UX.7a2 terminada; siguen T7a3 y T7a4 (Cobros).
Rama `codex/mejora-visual-accesibilidad`; sin cambios de rutas ni permisos.
Verificar con `pnpm --filter app build`, `node scripts/bitacora-ui.e2e.mjs --capturas`,
pruebas de textos/títulos/migajas, `pnpm lint`, `pnpm typecheck` y `pnpm check:emoji`.
Capturas en `docs/capturas/T-UX.7a2/`. Archivos sin commit al cierre: ninguno.
Sin decisiones pendientes para Cobros; PDF y mensajes al cliente conservan Pagos.

23 nov 2026: T-UX.4c terminada en `codex/mejora-visual-accesibilidad`.
Lateral compacto de solo iconos con nombres flotantes al apuntar o enfocar.
Sigue T7a2 (Historial de movimientos), después T7a3/T7a4 (Cobros) y T7b.
Verificar con servidor `pnpm --filter app dev --hmr=false --live-reload=false`,
`node scripts/verificar-lateral-compacto.mjs --capturas` y
`node scripts/verificar-navegacion.mjs --roles`. Capturas en `docs/capturas/T-UX.4c/`.
Controles: `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`, build app y pruebas
de migajas/destinos/navegación de ventas. Archivos sin commit al cierre: ninguno.
Sin decisiones pendientes para T7a2. No se modificaron rutas, datos ni permisos.

23 nov 2026: T-UX.7a1 terminada; sigue T4c por solicitud del usuario: lateral
compacto de solo iconos con nombre al pasar el mouse y enfocar con teclado.
Después retomar T7a2, Historial de movimientos, y T7a3/T7a4, Cobros.
Verificar Resumen con `pnpm --filter app build`,
`node --test --test-concurrency=1 scripts/panel-ui.e2e.mjs scripts/panel-acceso-ui.e2e.mjs scripts/panel-offline-ui.e2e.mjs`,
y capturas con `node scripts/panel-ui.e2e.mjs --capturas`.
Unitarias: título, migajas, destinos y estado del panel (27 aprobadas).
Capturas en `docs/capturas/T-UX.7a1/`; controles `pnpm lint`, `pnpm typecheck`,
`pnpm check:emoji`. Archivos sin commit al cierre: ninguno. Sin decisiones pendientes.

23 nov 2026: T-UX.6b terminada; sigue T7a por grupos (Cobros, Resumen e Historial
de movimientos), después T7b. Rama `codex/mejora-visual-accesibilidad`.
Título visible Posibles ventas sin modificar archivos de rutas ni sus URL.
Verificar con `pnpm build`, `pnpm --filter app test`,
`node scripts/verificar-referencias-crm.mjs --capturas`,
`node --test --test-concurrency=1 scripts/crm-ui.e2e.mjs scripts/crm-oportunidades-offline.e2e.mjs`,
`pnpm lint`, `pnpm typecheck` y `pnpm check:emoji`.
Capturas en `docs/capturas/T-UX.6b/`; archivos sin commit al cierre: ninguno.
Sin decisiones pendientes para T7a. Conservar Pagos en PDF y mensajes al cliente;
los textos del servidor solo se proponen en el plan, sin cambiar API.

23 nov 2026: T-UX.6a terminada; sigue T6b (título del navegador, Inicio, plan y
regresión CRM real). Rama `codex/mejora-visual-accesibilidad`.
La página y el menú muestran Posibles ventas; ruta y entidades siguen siendo
`/oportunidades` y `oportunidad`. No se modificaron contratos ni permisos.
Verificar con servidor sin HMR y `node scripts/verificar-posibles-ventas.mjs --capturas`,
`pnpm e2e:navegacion`, `pnpm --filter app exec ng test --watch=false --include src/app/core/textos-interfaz.spec.ts --include src/app/core/layout.component.spec.ts`,
`pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`.
Capturas en `docs/capturas/T-UX.6a/`; archivos sin commit al cierre: ninguno.
Sin decisiones de negocio pendientes para T6b. Título HTML todavía se conserva
del metadato anterior y se ajustará sin editar rutas en esa subtarea.

23 nov 2026: T-UX.5 terminada; sigue T6, textos de Posibles ventas y explicación
visible, conservando `/oportunidades`. Rama `codex/mejora-visual-accesibilidad`.
Navegación de ventas: `node scripts/verificar-ventas-navegacion.mjs --capturas`;
regresión: `pnpm e2e:navegacion`. Preparar servidor con
`pnpm --filter app dev --hmr=false --live-reload=false`.
Unitarias: `pnpm --filter app exec ng test --watch=false --include src/app/core/navegacion-ventas.spec.ts --include src/app/core/layout.component.spec.ts`.
Controles: `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`.
Capturas en `docs/capturas/T-UX.5/`; archivos sin commit al cierre: ninguno.
Sin decisiones pendientes para T6. Pasarela, acceso opcional y TalkBack se conservan
como alcances separados de estas entregas.

22 nov 2026: T-UX.4b terminada en `codex/mejora-visual-accesibilidad`.
Sigue T5: grupo desplegable de Ventas y segmentos móviles, respetando las guardas
existentes (Caja solo notas; Contador consulta). No modificar archivos de rutas.
Verificar roles con servidor `pnpm --filter app dev --hmr=false --live-reload=false`
y `pnpm e2e:navegacion --roles --tarea=T-UX.4b`.
Pruebas unitarias: `pnpm --filter app exec ng test --watch=false --include src/app/core/navegacion-roles.spec.ts --include src/app/core/destinos.spec.ts --include src/app/core/acceso.spec.ts`.
Controles: `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`; build: `pnpm --filter app build`.
Capturas en `docs/capturas/T-UX.4b/`; archivos sin commit al cierre: ninguno.
No hay decisiones pendientes para T5. T11 conserva revisión manual de TalkBack.

22 nov 2026: T-UX.4a/T-UX.2b terminada; rama
`codex/mejora-visual-accesibilidad`. Commits previos: `701bee5` (T1), `9814747`
(T2a). Sigue T4b, comprobar los cuatro roles y pérdida de capacidades; después T5.
Verificar con `pnpm e2e:navegacion --tarea=T-UX.4a`,
`pnpm --filter app exec ng test --watch=false --include src/app/core/destinos.spec.ts --include src/app/core/layout.component.spec.ts`,
`pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`.
Capturas en `docs/capturas/T-UX.4a/`. Archivos sin commit al cerrar: ninguno.
Sin decisiones pendientes para la navegación; pasarela y acceso siguen separados.

22 nov 2026: T-UX.1 (`701bee5`) y T-UX.2a terminadas en
`codex/mejora-visual-accesibilidad`. Sigue T4a/T2b: lateral compacto desde 768 px,
completo desde 1200 px y barra móvil con destinos permitidos. El menú actual
todavía es flotante: no se considera resuelto por los cambios globales.
Verificar T2a con `pnpm e2e:estilos T-UX.2a`, `pnpm test:scripts`, `pnpm lint`,
`pnpm typecheck` y `pnpm check:emoji`. Capturas en `docs/capturas/T-UX.2a/`.
Archivos sin commit al cierre de T2a: ninguno. No hay decisiones pendientes para
continuar navegación; pasarela y acceso siguen separados.

22 nov 2026: fase 2 aprobada. Rama `codex/mejora-visual-accesibilidad`.
T-UX.1 terminada: vocabulario central y pruebas; después T2a. Adopción visual por
pantalla, para mantener sus verificaciones juntas. Sin cambios visuales en T1.
Verificar: `pnpm lint`, `pnpm typecheck`, `pnpm --filter app test`, `pnpm check:emoji`.
Archivos sin commit al cerrar T1: ninguno. Commit identificable por `[T-UX.1]`.
Sin decisiones necesarias para continuar; pasarela y acceso quedan fuera del bloque.

22 nov 2026: fase 2 aprobada. Rama `codex/mejora-visual-accesibilidad`.
T-UX.1 en curso: vocabulario central y pruebas; despu?s T2a. La adopci?n visual
se realiza al cambiar cada pantalla, para conservar sus verificaciones juntas.
Verificar: `pnpm lint`, `pnpm typecheck`, `pnpm --filter app test`, `pnpm check:emoji`.
Archivos del bloque: textos-interfaz.ts y .spec.ts, PLAN-UX.md, PROGRESO.md.
Sin decisiones necesarias para continuar; pasarela y acceso siguen fuera de este bloque.
22 nov 2026: T-UX.0 terminada. `docs/PLAN-UX.md` sustituye el borrador
preexistente sin seguimiento por una propuesta compatible con el adjunto: rutas
intactas, Pagos en PDF, permisos reales, sin cambios de API y calendario con tareas
locales paginadas. Compra de planes no implementada; sí existen consulta, endpoint
de cambio y CLI local. No se ejecutaron cambios de suscripción.
Fase 1 documental terminada; implementación pendiente de aprobación según el adjunto.
Archivos sin commit al cerrar: ninguno. Hash del cierre: consultar
`git log -1 --format=%h --grep="\[T-UX.0\]"`.
Verificar con `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji`, `pnpm test:scripts`.
Decisiones pendientes: aprobación de fase 2 y mecanismo de solicitud de cambio de
plan; pasarela y rediseño de acceso requieren decisiones separadas. La secuencia
histórica T9.1 y siguientes conserva su estado; no se marca completada por este análisis.

Los puntos de retoma siguientes son históricos y no sustituyen este bloque.

Sesión 84: señalización visual de estados y navegación (Lote 1 de guía visual, T-gv1).
Implementado y verificado el primer lote de la guía visual (`docs/guia-visual.md`):
(1) Navegación y orientación: iconos únicos por destino en `core/destinos.ts` y `core/iconos.ts`
(se eliminó la colisión de iconos entre Productos/Inventario, Clientes/Oportunidades y Ventas/Tareas/Importar);
insignia numérica de cambios pendientes en navegación móvil ("Más") y menú lateral ("Sincronización")
enlazada a `EstadoSyncService.pendientes`; destinos de "Más" agrupados por Operación, Catálogo y Sistema.
(2) Estados y cobranza: paleta semántica completa de 14 estados en `nu-estado-etiqueta`
(colores diferenciados para enviada/emitida/convertida/confirmado, aceptada/pagada/surtido,
parcial, y vencida/cancelada/rechazada); cifras vencidas en `--nu-danger` con peso medio en resumen
y lista de cobranza; `nu-estado-etiqueta` incorporado en la lista de notas del estado de cuenta.
(3) Tareas y CRM: tareas vencidas identificadas con aviso relativo ("Vence hoy", "Venció ayer",
"Venció hace N días") y estilo danger; botón "Completar" con icono `checkmark-outline`.
(4) Panel de control: tendencia de ventas visible con flecha de dirección (`arrow-up-outline`/`arrow-down-outline`),
porcentaje destacado y color semántico frente al mes anterior completo.
(5) Componente unificado: creación de `nu-estado-local` en `shared/` con punto semántico y texto
("Pendiente de enviar" / "Pendiente por revisar"), eliminando la triplicación de código en ventas
(`estado-cotizacion-local`, `estado-pedido-local`, `estado-nota-venta-local`).
(6) Vitrina y pruebas: `/dev/estilos` actualizada con vitrina de etiquetas y estado local;
3 pruebas unitarias nuevas en `estado-local.component.spec.ts` (1074 pruebas app en verde);
28 capturas generadas con Playwright en `docs/capturas/guia-visual-lote1/` en claro y oscuro
(375x812, 768x1024, 1280x800); presupuesto inicial de 710 kB dentro del límite de 800 kB;
lint, typecheck y check:emoji limpios.
Siguiente tarea: T-gv2 (Lote 2 de la guía visual: tarjetas de indicadores del panel,
gráfica SVG con referencia y relleno, línea de tiempo con iconos, chips de etapa/prioridad,
stepper de importaciones, nivel de existencias, nu-vacio en listas, alternador de contraseñas
UX-016 y zona horaria legible).

Sesión 83: sincronización silenciosa sin cambios y aviso de datos actualizados.
Resuelto el ruido visual en la apertura de la app y en los ciclos ambientales periódicos:
(1) `DescargasLocales.aplicar()` cuenta y retorna los cambios aplicados (escrituras reales en Dexie),
descartando re-envíos del traslape de 2 minutos del servidor; (2) `MotorSync` emite progreso
honesto con `aplicados` y resume la descarga en el resultado de ciclo (`DescargaCicloSync`);
(3) `EstadoSyncService` oculta la franja en pull cuando `aplicados === 0`, manteniéndola visible
en bootstrap o cuando hay escrituras reales; (4) `SyncService` emite avisos con auto-cierre
("Datos descargados." tras bootstrap con datos, "Datos actualizados." tras pull con cambios aplicados,
y silencio en pull de reposo o push puro); (5) `ProgramadorSync` establece una pausa de 15 s
(`PAUSA_CICLOS_MS`) tras un ciclo completo para colapsar ráfagas ambientales de apertura,
primer-plano y conexión, sin retrasar cambios de usuario ni sincronizaciones manuales
('manual' y 'cambio' omiten la pausa ambiental). Verificado: 1071 pruebas app (115 suites) verdes,
`pnpm typecheck` completo sin errores, `pnpm lint` y `pnpm check:emoji` limpios.
Pendiente del usuario: verificación manual con `pnpm dev:app` y capturas de la franja y el toast
en claro y oscuro en `docs/capturas/sync-silenciosa/`.

Sesión 82 (CIERRE): auditoría UX verificada de punta a punta en producción
tras los redeploys del API y del frente. Descarga completa del dispositivo
confirmada (26 páginas/130 cambios; conteos locales exactos: 5 clientes,
10 productos, 4 cotizaciones, 1 pedido, 14 notas, 11 pagos). Verificado en
producción con capturas en `docs/capturas/auditoria-ux/fases/` (02-16): menú
agrupado Operación/Catálogo/Sistema con Panel, chip "Mi cuenta", notas de
venta con 14 filas y estados, cobranza con saldos ($80,236.80, vencido
$18,258.40), panel con indicadores ($158,624.20, +44.89 %), pestaña Saldo con
botones y desglose NV-0013, Registrar pago habilitado con cliente precargado,
guía con 4 pasos "Listo", móvil 375 (lista de clientes y notas) y progreso de
descarga por página en la franja. **Informe final por hallazgo en
docs/AUDITORIA_UX.md sección 8**: 17 de 19 resueltos, UX-016 (ver contraseña)
pendiente por diseño y UX-006 con resto menor (Cobranza muestra
"America/Mexico_City"). Regresión verde: 64 shared, 505 API, 1064 app. El
usuario verificó personalmente los temas claro/oscuro. Deuda técnica
registrada: N+1 de copias por documento (~2.3 s/fila en pooler; subir el lote
cuando se agrupen consultas) y REVISION.txt sin estampar en Dokploy.

Sesión 82 (auditoría UX y Fases A/B/C): recorrido completo de app.y-labs.site
como usuario nuevo (1440/768/375, claro/oscuro, estados y formularios) entregado
en `docs/AUDITORIA_UX.md` (19 hallazgos UX-001..019 + plan por fases) con 48
capturas en `docs/capturas/auditoria-ux/`. El usuario aprobó "la fase completa".
**Implementado en main:** `f69f5a5` grants de db-setup para tablas existentes
(paridad con reiniciar-base-remota; bitácora conserva su REVOKE);
`40c1ff6` Fase A (estados honestos de descarga en notas/pedidos/cotizaciones,
"Sincronizar" unifica los botones "Actualizar X", paginaciones condicionales,
copys sin jerga, pistas de fecha, aviso de avisos con auto-cierre a 8 s,
columna "Sincronización", mensajes del API diferenciados); `c605b03` Fase B.1
(Registrar pago habilita captura inmediata con métodos en segundo plano y
reintento puntual; pestaña Saldo con desglose de notas con saldo + botones
Registrar pago y Ver estado de cuenta; Reintentar en cobranza/cobros-hoy);
`8de64c4` Fase B.2 (chip de cuenta en la cabecera con popover Ajustes/Cerrar
sesión; componente de archivo en español en importaciones, comprobante e
imagen; "Revisar captura pendiente" solo con borrador local);
`7b4c12a` Fase C (menú lateral agrupado Operación/Catálogo/Sistema con Panel en
el menú, hub de Ventas en orden Cotizaciones→Pedidos→Notas, guía con pasos
"Listo" según datos reales, migaja solo con subsección); `2d06215` excepción
documentada de NuevoLogin en contraste.spec. **Diagnóstico clave (actuado tras el redeploy del usuario del 10dcd40):** el
500 del lote 3 PERSISTIÓ con main desplegado; caminando fila por fila con
`limit=1` las 30 filas restantes pasan y el pull COMPLETA — el fallo es el
techo de transacción interactiva de Prisma (`tenant-context`, 15 s) que el
lote 3 rebasa por la latencia por consulta del pooler de Supavisor (~8.6 s con
limit=2, ~15.5 s con limit>=5 y 500). Corregido en `2ffa4e4`: techo
configurable por ruta (`TransaccionLenta`, acotado 15-120 s) aplicado a
`/sync/bootstrap`, `/sync/pull` y `/sync/push`; el frente sí desplegó la nueva
versión (ngsw 23:05, cadenas nuevas presentes) pero `/api/v1/health` sigue
reportando `revision:"sin-revision"` (Dokploy no estampa REVISION.txt).
**Segunda capa (hallada con el registro de red del navegador):** las peticiones
morían a **15.002 s exactos con estado 0** — el `timeout: 15_000` que
`api-client.ts` pasaba a toda petición HTTP (XHR.timeout); por eso curl sí
completaba y el navegador no. Corregido en `e3c4915` (`OpcionesApi.timeoutMs`;
el transporte de sync envía 60 s) y el lote quedó en **5 filas** (`997fcfb`,
~16 s por página de documentos, medido). Caminata completa por curl: 26
páginas/130 cambios sin errores. **Progreso visible (`879813f`):** el motor
informa página y cambios recibidos (`ProgresoDescargaSync`), la franja dice
"Descargando cambios. Página N, X elementos recibidos." y la vista de
Sincronización muestra barra indeterminada mientras trabaja. **Pendiente:
desplegar el FRENTE (Pages) con e3c4915+879813f y verificar la descarga
completa del dispositivo + capturas finales.** Optimización futura registrada:
agrupar las consultas de copia por documento (N+1) para subir el lote. Verificado:
typecheck app/API/scripts, 1064 app + 504 API + 64 shared, lint/prettier/emojis,
build de producción. **Pendiente:** usuario hace push y redeploy (Dokploy API +
Pages app) → repetir caminata del pull por curl, verificar en producción las
vistas corregidas (1440/768/375, claro/oscuro) y guardar capturas en
`docs/capturas/auditoria-ux/fases/`; sin cambios sin commit salvo esa carpeta
en curso.

Sesión 81 (nuevo diseño del acceso): integrado el diseño v2 de `NuevoLogin/`
(carpeta de referencia sin versionar, excluida de lint y de git) a las cuatro
páginas de acceso. `AccesoMarcoComponent` reescrito con panel lateral
decorativo, barra superior con conmutador de tema conectado a `TemaService`
(nueva señal `oscuro`) y columna de formulario; los formularios Ionic y toda
la lógica quedaron intactos. "Núcleo en tu dispositivo" ahora es un botón que
abre un `ion-alert` con toast de resultado (`nu-instalar-pwa`, afecta acceso y
Más). Presupuesto `anyComponentStyle` subido a 20 kB/32 kB. Capturas en
`docs/capturas/nuevo-diseno-acceso/` (3 tamaños, claro/oscuro, registro y
alerta). Verificado: typecheck de app y specs, 31 pruebas de acceso e
instalación, build de producción (197.93 kB inicial), lint/prettier y detector
de emojis; revisión visual de las 4 rutas en claro y oscuro, móvil y
escritorio. **Pendiente:** las decisiones sobre el cambio de tema en el acceso
(aplica preferencia global, incluida "sistema") se tomaron sin nueva tarea en
`docs/TAREAS.md`; el lector de sync y la Fase 2 de producción siguen en la
sesión 80.

Sesión 80 (diagnóstico de sync en producción): cerrada la causa raíz del 500 de
bootstrap con cursor, reproducida desde fuera con token real y caminatas paginadas
que decodifican cursores. El lector 17 (`cotizacion`) revienta al validar
`cotizacionCopiaSyncSchema` contra filas del seed `sembrar-demo-irving.mjs` con
totales de cabecera descuadrados (COT-0001 200.00, COT-0003 230.00, PED-0001
200.00; mismas cifras en local, donde el lector nunca procesa esas filas por la
ventana de 90 días). Los lectores 0-16 funcionan en producción; 18-20 comparten el
patrón. Además confirmado: el push depende del bootstrap en `MotorSync`, el
disparador automático `cambio` muere con sesión `local`/programador `detenido` y
solo el botón manual recupera la sesión; el Worker y el service worker quedaron
descartados como causa. Corregido `x-app-version 0.0.0`: `apps/app/package.json`
sube a `1.0.0` con spec de regresión (`version-app.spec.ts`); la guardia 426
verificada con mínimo configurado. Verificado: spec de la app con el builder,
14 pruebas de la guardia, typecheck de app, lint, prettier y detector de emojis.
**Reconstrucción de producción completada (14/11/26 noche):** limpieza
privilegiada como postgres, propiedad de `public` transferida a
`nucleo_migrator`, 49 migraciones aplicadas (faltaba `GRANT CREATE ON DATABASE`
al migrador: `CREATE SCHEMA` lo exige en PG 17), catálogos sembrados y 70/70
tablas con GRANT para `nucleo_app` (privilegios por defecto incluidos, hoy en
`reiniciar-base-remota.mjs`). Resumen del stack y sus invariantes en
[STACK.md](STACK.md). **Producción operativa (14/11/26):** cuenta del dueño
registrada, demo corregido sembrado (Suministros Zamora: 5 clientes, 10
productos, 4 cotizaciones, 14 notas, 11 pagos, plan Crece activo, cero
descuadres verificados), empresa residual del registro eliminada y los cuatro
miembros del equipo verificados. **SMTP confirmado operativo en producción por el usuario (14/11/26):** la
verificación y las invitaciones llegan; el sondeo `probar-correo.mjs` queda como
herramienta de diagnóstico futuro. El desacoplo del envío fuera de la
transacción queda como mejora de la fase 3 (un SMTP lento aún puede retener la
transacción). Pendiente: fase 3 de endurecimiento (llave de cursor propia,
retención de lápidas, jitter, métricas). El RLS forzado oculta los
datos fuera del contexto de empresa: es el comportamiento esperado al sondear
sin `set_config`. **Causa del bloqueo largo en producción (14/11/26
noche, lo halló el usuario):**
los roles `nucleo_app`/`nucleo_migrator` nunca se crearon en Supabase; sin
usuario no hay permisos ni conexión de la API. `reiniciar-base-remota.mjs` ahora
crea los roles con `--clave-app`/`--clave-migrador` o imprime el SQL exacto, y la
preparación quedó documentada en infra/README.md como paso obligatorio por
proyecto. **Corrección de producción (14/11/26 tarde):** el `options` del pool derribaba
todas las consultas en Supavisor (P2039 en cada petición); retirado y sustituido
por `SET LOCAL timezone='UTC'` al abrir cada transacción (`fijarSesionUtc`) más
`ALTER ROLE nucleo_app SET timezone TO 'UTC'` en db-setup/reinicio. `codigoBase`
ahora se lee de `meta.driverAdapterError.cause` (la ruta real del adaptador).
La salud y el arranque reportan la revisión del build (`scripts/version-api.mjs`,
Dockerfile `ARG NU_REVISION`, comando pre-despliegue `git rev-parse --short HEAD

> REVISION.txt`). 504 pruebas API en verde. **Fase 2 aplicada:** push antes de la descarga en `MotorSync`(21 pruebas),
recuperación de sesión desde el disparador automático`cambio`(16 pruebas),
techo de espera inyectable`ESPERA_SYNC_MS`en el transporte (5 pruebas) y
tolerancia por fila a copias inválidas en los cuatro lectores de documentos
(cinco casos nuevos).`sembrar-demo-irving.mjs`calcula totales desde partidas y`scripts/reparar-totales-documentos.mjs`repara con`--aplicar`/`--forzar`;
`nucleo_dev` quedó sin descuadres tras validar el script. Regresión: 1145 shared,
491 API, 1064 app, lint, prettier, tipos y detector de emojis en verde. Falta:
ejecutar la reparación en Supabase (comando en SINCRONIZACION.md), desplegar la
API y la app, y verificar el sync automático en producción. Hallazgo preexistente resuelto
(`1ef140d`): el aparente "registro sin persistir" era la limpieza del fixture
tras cada prueba; el 500 real de `verificar-correo`era una violación de`auth_token_fechas_check`porque el adaptador envía fechas UTC sin zona y la
sesión heredaba la zona del sistema operativo (México), desalineando creado_en
seis horas. Corregido fijando`timezone=UTC`en el cliente de datos; la suite de
integraciones de sync (bloqueada por ese 500) vuelve a pasar completa. El`codigoBase` de PostgreSQL ya se registra en los 500. Apartado de correo:
instrumentada la causa sanitizada de los 500 (`1bda5bf`) y añadido el sondeo
`scripts/probar-correo.mjs`; los tres envíos ocurren dentro de la transacción
(propuesta de desacoplo pendiente de confirmación). El 500 de `/auth/documentos`en producción era el guardia de documentos borrador con NODE_ENV=production:
añadido el interruptor`DOCUMENTOS_BORRADOR=1`(ocho casos nuevos, 500 pruebas
API en verde; decisión en DECISIONES.md). Reinicio de base remota:`scripts/reiniciar-base-remota.mjs`borra public y nucleo_jobs, aplica migraciones
y siembra catálogos; ciclo completo validado en`nucleo_dev`con cero descuedres;
procedimiento de Supabase en`infra/README.md`. Fase 3 (endurecimientos)
sigue pendiente: llave de cursor propia con `kid`, retención de lápidas, jitter
> de reintentos, persistencia con aviso, criterio determinista del recorte de
> bootstrap y métricas de sync.

Sesión 79 (captura de ventas y sincronización): refactor solicitado por el
usuario. Completado: (1) menú de Ventas con descripciones nuevas y
terminología "productos" en todas las pantallas de ventas; (2) sección de
productos reordenada con "+ Agregar producto" arriba, sin partida libre ni
interruptor de IVA, y NG0956 corregido con `uid` estable por fila en
`partidas-borrador.ts`; (3) `nu-selector-cliente` nuevo (combobox) integrado
en las cabeceras de cotización, pedido y nota de venta; (4) API de sync:
`CursoresSync.leer` separa cursor malformado de contexto cambiado, el servicio
registra con Logger la causa cuando la respuesta no pasa el esquema y el motor
del dispositivo reinicia la descarga completa si una página continuada falla
con 500; (5) `AppComponent` suelta el foco en NavigationStart (aviso
`aria-hidden`); (6) `configurar-http.ts` vuelve a compilar. Verificado:
typecheck de app y API en verde, 64 pruebas de ventas y 90 de sync (app) en
verde, 6 de cursores (API), lint, prettier y check de emojis limpios.
**Pendiente:** capturas con Playwright contra `/dev/ventas` y prueba manual de
la captura de cotización; `pnpm typecheck` raíz sigue fallando solo por
`scripts/sembrar-demo-irving.mjs` (preexistente, ver sesión 76).

Sesión 78 (API): avisos "Duplicate DTO detected" al arrancar en desarrollo. Causa: los
DTO creados con `createZodDto` sin subclase comparten el nombre interno `AugmentedZodDto`,
y había clases genéricas repetidas entre módulos (`IdDto` ×4, `PagoIdDto` ×2, `ConsultaDto`
y `ListaDto` ×2). Corregido: renombres con prefijo de módulo (Avisos, Dispositivo,
Conservacion, Incidente, Conversion, ComprobantePago) y subclases con nombre propio;
los DTO de esquemas de unión no se pueden subclasear (TS2509), así que se quedan como
`const` con `Object.defineProperty(nombre)` para que el esquema OpenAPI quede único
(ArcoSeguimientoDto, PushDto, ClienteRespuestaDto, CotizacionWhatsappDto,
ConversionCotizacion*). Verificado: arranque real con 0 avisos, health OK, typecheck,
lint, prettier y 479 pruebas en verde.

Sesión 78 (infraestructura): despliegue autoalojado con Dokploy. Completado:
(1) `HibridoStorageService` nuevo en `apps/api/src/archivos/` — disco del
contenedor como copia principal, R2 como respaldo con la misma clave, lectura
que cae a R2 y re-materializa en disco; disco y R2 exponen
`escribir(empresa_id, clave, contenido)` y `ArchivosModule` elige híbrido solo
con R2 configurado; (2) `crearClientePrisma` ajustado para Supavisor (6543,
modo transacción): sin sentencias preparadas nombradas, keep-alive y TLS fuera
de localhost; `conexionAplicacionSchema` acepta `/postgres`; (3) trust proxy de
1 salto en producción y CORS con `APP_ORIGIN` en `configurar-http.ts`;
(4) cookie de refresh `SameSite=None; Secure` en producción en
`transporte-sesion.ts`; (5) `.env.example`, `docs/DECISIONES.md` y este
documento actualizados. Verificado: typecheck en verde, 245 pruebas de API
(archivos, common y auth) en verde, lint, prettier y check de emojis limpios.
**Pendiente del
usuario:** variables en Dokploy (ver `.env.example`), Dockerfile/compose en
`infra/` con volumen persistente para `STORAGE_DIR` y el túnel de Cloudflare;
la app web debe enviar `credentials: 'include'` en sus fetch a la API.

Sesión 77 (app Android): cancelación de Google en el inicio de sesión. El botón quedaba
cargando porque, al cerrar la hoja de Google, en algunas rutas el framework solo cancela
la CancellationSignal sin llamar al callback, y la llamada de Capacitor nunca se cerraba;
además todas las causas (cancelado, sin cuenta, bloqueado temporalmente por Google tras
varias cancelaciones) se mostraban como error genérico de conexión. Corregido:
(1) `GoogleAuthNativoPlugin.java` — listener de la señal que rechaza con "CANCELADO",
guard de una sola respuesta y mensaje específico por tipo de excepción
(GetCredentialCancellation/NoCredential/Interrupted/Unsupported/Unauthorized);
(2) `google-auth-nativo.service.ts` — muestra el mensaje real del nativo en vez del
genérico. Sin pruebas nuevas a petición del usuario; las 4 existentes del servicio y el
typecheck en verde. **Pendiente del usuario:** compilar APK (`pnpm android:debug`) y
probar cancelar e iniciar sesión en el dispositivo.

Sesión 76 (infraestructura): envío de correo real por SMTP. La causa raíz del
"no manda los correos" era que solo existía el adaptador de desarrollo
(`LocalMailer` escribe en `tmp/correos`); no había adaptador SMTP y la API
descartaba `SMTP_URL`/`MAIL_FROM` del entorno. Implementado:
(1) `SmtpMailer` en `auth/mailer.ts` con nodemailer y transporte desde `SMTP_URL`;
(2) `AuthModule` elige SMTP si `SMTP_URL` está presente, si no, adaptador local;
(3) `entorno.ts` acepta y valida `SMTP_URL`/`MAIL_FROM` (URL smtp/smtps y correo;
van juntas) y las exige en `NODE_ENV=production`; (4) `.env.example` y README
documentados; (5) pruebas nuevas y ajustadas (479 de la API en verde).
**Pendiente del usuario:** en Render configurar `SMTP_URL`, `MAIL_FROM` y
confirmar `NODE_ENV=production`; sin ellas la API ya no arrancará después de
desplegar este cambio (antes arrancaba y nunca enviaba). Verificar registro,
verificación de correo e invitación recibiendo el correo real.
**Tipo roto preexistente:** `pnpm typecheck` falla solo por `scripts/sembrar-demo-irving.mjs`
(commit 807101f, anterior a esta sesión): literales sin firma de índice. No se tocó en esta
sesión por ser trabajo en curso de otra sesión; conviene tiparlo o excluirlo antes de que
CI corra `typecheck` en la rama `test`.
**Nota de sesión 74 pendiente:** ejecutar `sembrar-catalogos-prod.mjs` contra la BD de
Render con `DATABASE_MIGRATION_URL` y volver a probar `GET /api/v1/empresa/suscripcion`.

Sesión 75 (infraestructura): adaptador de Cloudflare R2 para el almacenamiento, para el
despliegue con disco efímero en Render. Implementado:
(1) `r2-storage.service.ts` — implementación de `StorageService` sobre S3 con
`@aws-sdk/client-s3` 3.1165.0 (fija); mismas claves `empresa_id/uuidv7`, límite de 10 MB,
borrado idempotente y limpieza por antigüedad con `ListObjectsV2` paginado;
(2) `archivos.module.ts` — con las cuatro variables `R2_*` completas usa R2; sin ellas,
disco local; (3) `entorno.ts` — valida las cuatro `R2_*` juntas o ninguna;
(4) `.env.example`, README y `docs/DECISIONES.md` documentados;
(5) `scripts/probar-r2.mjs` con comando `pnpm r2:check` (sube, lee y elimina un objeto de
prueba; no imprime credenciales); (6) 9 pruebas unitarias de `r2-storage.service.spec.ts`.
El usuario recogió esta entrega en el commit 145c31d y ajustó `ci.yml` a la rama `test`;
después se corrigieron los tipos de `scripts/probar-r2.mjs` para `tsconfig.scripts.json`.
**Pendiente del usuario:** crear el cubo en el panel de Cloudflare (R2, cubo privado),
generar el token de API y configurar las cuatro variables `R2_*` en `.env` (local) y en
Render; verificar con `pnpm r2:check`. La tarea queda lista para producción en cuanto
las credenciales existan.
**Tipo roto preexistente:** `pnpm typecheck` falla solo por `scripts/sembrar-demo-irving.mjs`
(commit 807101f, anterior a esta sesión): literales sin firma de índice. No se tocó en esta
sesión por ser trabajo en curso de otra sesión; conviene tiparlo o excluirlo antes de que
CI corra `typecheck` en la rama `test`.
**Nota de sesión 74 pendiente:** ejecutar `sembrar-catalogos-prod.mjs` contra la BD de
Render con `DATABASE_MIGRATION_URL` y volver a probar `GET /api/v1/empresa/suscripcion`.

Sesión 74 (incidencia prod): 500 en GET /api/v1/empresa/suscripcion diagnosticado y corregido.
Commit 5f846f0. Cambios: (1) `derechos.service.ts` — el `Error` genérico ahora incluye
`plan_id`, clave del plan y nombre del límite faltante para que los logs de Render muestren
la causa exacta; (2) `db-seed.mjs` — `ON CONFLICT DO NOTHING` cambiado a `DO UPDATE SET valor`
en `plan_limite` para que `sembrar-catalogos-prod.mjs` corrija datos faltantes sin borrado manual.
**Próximo paso inmediato:** ejecutar `sembrar-catalogos-prod.mjs` contra la BD de Render con
`DATABASE_MIGRATION_URL` y volver a probar el endpoint. Si sigue en 500, ver en los logs de
Render el mensaje exacto con el `plan_id` y la clave del límite que falta.

Sesión 73: T8.7 HECHA. Se implementó la mejora de experiencia de uso para usuarios
nuevos y la navegación general según el sistema de diseño de la sección 6:

1. Guía de bienvenida para nuevos usuarios (`nu-guia-bienvenida`): se muestra al primer
   inicio de sesión con 4 pasos clave ("Agrega tu primer cliente", "Crea tu catálogo de
   productos", "Crea tu primera cotización", "Emite una nota y registra pagos") con
   iconos outline de Ionicons, botones de acción directa, opción de omitir y enlace para
   reabrirla en cualquier momento desde Ajustes.
2. Ayuda contextual en pantallas clave (`nu-ayuda-contextual`): botón con icono de ayuda
   outline (`help-circle-outline`) en formularios con lógica no obvia (precios con IVA e
   impuestos) con popover explicativo sobrio, y refuerzo con descripción detallada en
   estados vacíos (`nu-vacio`).
3. Navegación más clara: etiquetas de texto visibles siempre en barra móvil y menú lateral,
   migajas de pan automáticas (`resolverMigaja`) en cabeceras de pantallas internas y
   marcado visual destacado de la sección activa.
   Entregables verificados:

- 14 capturas en claro y oscuro en 375x812, 768x1024 y 1280x800 en `docs/capturas/T8.7/`.
- Pruebas unitarias de `GuiaBienvenidaService`, `GuiaBienvenidaComponent`,
  `AyudaContextualComponent` y `resolverMigaja`.
- Prueba E2E de Playwright (`scripts/bienvenida-ui.e2e.mjs`) aprobada con recorrido de
  bienvenida, navegación, reapertura desde Ajustes, ayuda contextual y auditoría axe limpia.
- 114 archivos de prueba unitaria de la app aprobados (1054 pruebas).
- `pnpm lint`, `pnpm typecheck`, `scripts/check-no-emoji.mjs` y contraste de tokens limpios.
  Siguiente tarea pendiente: T9.1 Pruebas transversales (Fase 9).

## Cinco entregas del verificador

El usuario solicita cinco tareas adicionales. Se divide T7.1p antes de implementar;
las pruebas integrales preceden al cierre documental. T7.1q sigue después del lote.

| ID     | Tarea                                           | Estado | Commit  | Notas                                                                                                                                                                            |
| ------ | ----------------------------------------------- | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.1p1 | Persistencia técnica y evidencia RLS            | HECHA  | ecef63a | Migración aplicada dos veces en ambas bases; tres integraciones RLS y controles de lint, tipos y detector aprobados.                                                             |
| T7.1p2 | Verificar saldos contra aplicaciones históricas | HECHA  | b47245f | Verificación exacta y por lotes sin reparar dinero; cuatro integraciones y 375 pruebas API aprobadas; lint, tipos y detector en verde.                                           |
| T7.1p3 | Programación nocturna y consumo del worker      | HECHA  | af488f6 | Despacho a las 03:00 locales, pg-boss real y continuidad por lotes; cuatro integraciones y 381 pruebas API, lint, tipos y detector aprobados.                                    |
| T7.1p4 | Pruebas integrales y regresión del verificador  | HECHA  | 55605e3 | 2222 pruebas generales, 211 integraciones PostgreSQL y 12 E2E aprobados; 21 casos del verificador incluidos. Lint, tipos, detector y build verdes; CI descubre los nuevos casos. |
| T7.1p5 | Documentación y punto de retoma                 | HECHA  | d31198e | README, modelo, decisiones y retoma actualizados después de p4. Controles documentales, tipos, detector, 1024 pruebas shared y 24 de scripts aprobados. Sigue T7.1q.             |

## Orden autorizado: vistas, API e integración

El 24 oct 2026 el usuario autorizó otras quince tareas después de cerrar el lote
actual T6.6s4a-T6.6s11. Registrar su desglose al terminar este lote, continuando
desde la primera PENDIENTE y priorizando vistas y API, con pruebas antes de documentación.

El usuario solicita quince tareas adicionales: T6.3i3-T6.3i17. Se completan
en orden, con verificaciones y un commit por tarea.

Sesión 48: cinco entregas de vencimiento terminadas. El usuario autorizó otras
veinte, terminadas en T6.5n11b; sigue T6.3i, sin rehacer vistas ni API terminadas.

Sesión 47: terminadas las dos entregas iniciales y la ampliación de veinte tareas.
Se conservó la prioridad: contratos y API, vistas, integración y regresiones
específicas. Las quince entregas de notas de la sesión 46 permanecen terminadas.

## Tareas

| ID       | Tarea                                       | Estado    | Commit    | Notas                                                                                                                                                                               |
| -------- | ------------------------------------------- | --------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0.1     | Crear el repositorio                        | HECHA     | d14c8c4   |                                                                                                                                                                                     |
| T0.2     | Persistir este prompt                       | HECHA     | dc93125   | 60 tareas e instrucciones literales.                                                                                                                                                |
| T0.3     | Verificar el entorno                        | HECHA     | 52dca12   | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                                                                                |
| T0.4     | Calidad de código                           | HECHA     | 04bcb95   | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                                                                               |
| T0.5     | Base de datos local                         | HECHA     | 3e1313e   | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                                                                               |
| T0.6     | CI y plantillas de GitHub                   | HECHA     | 9d7d0ff   | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                                                                               |
| T0.7     | Plantillas de infraestructura               | HECHA     | 4902417   | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.                                                          |
| T1.1     | Paquete compartido                          | HECHA     | 1e3afe4   | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                                                                                   |
| T1.1a    | Reglas puras y utilidades compartidas       | HECHA     | 1cf6c8b   | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                                                                      |
| T1.1b    | Esquemas de dominio y entradas de API       | HECHA     | 1e3afe4   | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.                                                                  |
| T1.2     | Base del API                                | HECHA     | 7c2c027   | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                                                                            |
| T1.2a    | Arranque y configuración del API            | HECHA     | 878bc60   | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.                                                                |
| T1.2b    | Seguridad HTTP, errores y observabilidad    | HECHA     | 7c2c027   | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente.                                                       |
| T1.3     | Esquema y migración inicial                 | HECHA     | bc7ab4e   | Completadas las partes a, b y c con migración, siembra y consultas reales en ambas bases.                                                                                           |
| T1.3a    | Prisma y esquema inicial                    | HECHA     | 8a95064   | Esquema validado, cliente CommonJS generado y herramientas seguras probadas.                                                                                                        |
| T1.3b    | Migración inicial y pruebas de base         | HECHA     | 3a4d2fd   | Aplicada dos veces en ambas bases; diez pruebas reales de estructura, triggers, permisos y RLS aprobadas.                                                                           |
| T1.3c    | Siembra y conexión Prisma del API           | HECHA     | bc7ab4e   | Cuatro planes y catálogos en ambas bases, Prisma como nucleo_app, siembra idempotente y CI preparada; 377 pruebas aprobadas.                                                        |
| T1.4     | RLS y contexto de empresa                   | HECHA     | be6cd88   | Contexto CLS, transacción por petición, aislamiento y concurrencia real, rollback del controlador/serialización y pool sin fugas.                                                   |
| T1.5     | Autenticación                               | HECHA     | d01b92b   | Siete partes completas; registro, sesiones, recuperación y perfil comprobados con 511 pruebas.                                                                                      |
| T1.5a    | Seguridad y correo local                    | HECHA     | 726fcea   | Argon2id, JWT, tokens aleatorios y Mailer local; 392 pruebas, lint, tipos y detector en verde.                                                                                      |
| T1.5b    | Persistencia para registro                  | HECHA     | 6c4231a   | Segunda migración en ambas bases; 30 tablas, 29 pruebas PostgreSQL/HTTP aprobadas y comprobaciones en verde.                                                                        |
| T1.5c    | Registro y verificación de correo           | HECHA     | ada0fb5   | Alta atómica, documentos versionados y verificación de un uso; 433 pruebas aprobadas y comprobaciones en verde.                                                                     |
| T1.5d    | Acceso con bloqueo temporal                 | HECHA     | 7df721d   | Identidad global mínima, login, JWT/cookies, bloqueo y concurrencia real; 442 pruebas aprobadas.                                                                                    |
| T1.5e    | Rotación y revocación de sesiones           | HECHA     | 84f21b3   | Rotación, reutilización, cierre actual/todos y protección de cookies; 458 pruebas aprobadas.                                                                                        |
| T1.5f    | Recuperación de acceso                      | HECHA     | 6540d8d   | Recuperación de un uso, reenvío, bloqueo uniforme y carreras reales verificadas; 474 pruebas aprobadas.                                                                             |
| T1.5g    | Guardia JWT y perfil de sesión              | HECHA     | d01b92b   | JWT verificado, vigencia real dentro de la transacción y perfil mínimo; 511 pruebas aprobadas.                                                                                      |
| T1.6     | Autorización, capacidades y límites         | HECHA     | 5b6c532   | Derechos, matriz por rol, capacidades, modos y cupos transaccionales; 599 pruebas aprobadas.                                                                                        |
| T1.6a    | Derechos vigentes y suscripción             | HECHA     | 675a3ac   | GET /empresa/suscripcion, ajustes/fechas/uso y aislamiento verificados; 555 pruebas aprobadas.                                                                                      |
| T1.6b    | Autorización y alcance por rol              | HECHA     | 226634a   | Protección global, matriz, alcances, cobro opcional y límite por usuario completos.                                                                                                 |
| T1.6b1   | Autenticación global y membresía            | HECHA     | 6936ca2   | Protección por omisión y contexto con JWT/sesiones reales; verificaciones en verde.                                                                                                 |
| T1.6b2   | Permisos y alcance por rol                  | HECHA     | 7539a79   | 21 permisos por cuatro roles, alcance de clientes, /me y campos restringidos; 571 pruebas aprobadas.                                                                                |
| T1.6b3   | Ajustes y límite por usuario                | HECHA     | 226634a   | Quinta migración aplicada y repetida en ambas bases, permisos y límites por usuario; 576 pruebas aprobadas.                                                                         |
| T1.6c    | Capacidades y límites transaccionales       | HECHA     | 5b6c532   | Capacidades/modos y exclusión mutua por empresa comprobados con PostgreSQL real.                                                                                                    |
| T1.6c1   | Capacidades y modos de acceso               | HECHA     | 6518b2a   | Capacidades/ajustes, lectura/exportación, gracia y aislamiento; 586 pruebas aprobadas.                                                                                              |
| T1.6c2   | Cupos y concurrencia                        | HECHA     | 5b6c532   | Conteos, último cupo concurrente, lotes, bytes y rollback; 599 pruebas aprobadas.                                                                                                   |
| T1.7     | Usuarios e invitaciones                     | HECHA     | 705d460   | Membresías, invitaciones y selección de empresa; 654 pruebas aprobadas.                                                                                                             |
| T1.7a    | Consultar y editar membresías               | HECHA     | 8ff6bfc   | Listado y edición, RLS, cuotas y carreras de suspensión/último dueño; 617 pruebas aprobadas.                                                                                        |
| T1.7b    | Invitaciones y aceptación                   | HECHA     | 002fee6   | Localizador protegido, correo local, credenciales, consentimiento y cupo atómicos.                                                                                                  |
| T1.7b1   | Persistencia de invitaciones                | HECHA     | b0c42cb   | Sexta migración, localizador protegido y políticas dentro de una transacción; 622 pruebas aprobadas.                                                                                |
| T1.7b2   | Envío y aceptación de invitaciones          | HECHA     | 002fee6   | Diecisiete casos HTTP nuevos; 639 pruebas aprobadas, lint, tipos y detector en verde.                                                                                               |
| T1.7c    | Selección de empresa                        | HECHA     | 705d460   | Consulta propia, cookies, rotación, aislamiento y concurrencia verificados; 654 pruebas aprobadas.                                                                                  |
| T1.8     | Bitácora de auditoría                       | HECHA     | bae01f3   | Persistencia inmutable, interceptor, consulta y autenticación; 695 pruebas aprobadas.                                                                                               |
| T1.8a    | Persistencia de auditoría                   | HECHA     | 549e768   | Séptima migración repetida, RLS, privilegios y contratos; 661 pruebas aprobadas.                                                                                                    |
| T1.8b    | Registro y consulta de auditoría            | HECHA     | 4c8ffb5   | Corrección de bloqueos, interceptor y consulta terminados.                                                                                                                          |
| T1.8b1   | Referencia del actor sin bloqueo redundante | HECHA     | 3450619   | Octava migración repetida y prueba concurrente; 26 casos SQL pertinentes aprobados.                                                                                                 |
| T1.8b2   | Interceptor y consulta de auditoría         | HECHA     | 4c8ffb5   | Eventos seguros, filtros, roles, aislamiento y rollback; 686 pruebas aprobadas.                                                                                                     |
| T1.8c    | Auditoría de autenticación                  | HECHA     | bae01f3   | Identidad comprobada, privacidad y rollback de accesos públicos; 695 pruebas aprobadas.                                                                                             |
| T1.8d    | Contratos OpenAPI únicos                    | HECHA     | f6b45d6   | DTO por dominio, documento completo correcto y 39 pruebas HTTP pertinentes aprobadas.                                                                                               |
| T2.1     | Crear la app                                | HECHA     | f998f7b   | Base, herramientas y rutas diferidas comprobadas.                                                                                                                                   |
| T2.1a    | Base Ionic y compilación                    | HECHA     | 02c696b   | CLI, versiones compatibles, arranque, proxy, compilación y seis capturas revisadas.                                                                                                 |
| T2.1b    | Estructura, rutas y utilidades              | HECHA     | f998f7b   | Herramientas, fuente local y seis módulos diferidos.                                                                                                                                |
| T2.1b1   | Herramientas y fuente local                 | HECHA     | 64c5663   | Tailwind/PostCSS sin preflight, CDK y fuente latina local; seis capturas y verificaciones en verde.                                                                                 |
| T2.1b2   | Rutas diferidas y páginas vacías            | HECHA     | f998f7b   | 696 pruebas, ocho rutas en ambos colores, build y seis capturas revisadas.                                                                                                          |
| T2.2     | Tokens y paletas                            | HECHA     | 57963e9   | Tokens AA, escalas y mapeo Ionic/Tailwind; 483 pruebas y seis capturas revisadas.                                                                                                   |
| T2.3     | Tema claro, oscuro y sistema                | HECHA     | caf18a5   | Arranque, persistencia, selector, teclado y build con CSP comprobados.                                                                                                              |
| T2.3a    | Arranque, servicio de tema y CSP            | HECHA     | 4d9b6af   | Arranque sin Angular y build con CSP comprobados; 19 pruebas y seis capturas.                                                                                                       |
| T2.3b    | Selector de tema en Ajustes                 | HECHA     | caf18a5   | Selección/recarga/teclado y error de guardado; seis capturas revisadas.                                                                                                             |
| T2.4     | Navegación, layout e iconos                 | HECHA     | 4d41408   | Componentes, menú adaptable, guardias, red y 18 capturas; 500 pruebas y cuatro comprobaciones de navegador en verde.                                                                |
| T2.4a    | Componentes, iconos y galería               | HECHA     | e316c45   | Cinco componentes, galería excluida de producción, 24 capturas y verificaciones en verde. Diseño aprobado por el usuario.                                                           |
| T2.4b    | Navegación y guardias de rutas              | HECHA     | 4d41408   | Completadas b1, b2a y b2b; contrato de acceso preparado para T2.5.                                                                                                                  |
| T2.4b1   | Estado de acceso, guardias y red            | HECHA     | c69148d   | Once pruebas Angular; memoria sin tokens, guardias antes de cargar módulos y eventos de red. Sesión HTTP en T2.5.                                                                   |
| T2.4b2   | Layout y navegación adaptables              | HECHA     | 4d41408   | Menú móvil/escritorio, rutas protegidas y revisión visual completa.                                                                                                                 |
| T2.4b2a  | Layout y vista de desarrollo                | HECHA     | 068755d   | Menú móvil/escritorio, Más, red y doce capturas revisadas; teclado y seis vistas comprobados.                                                                                       |
| T2.4b2b  | Integración de rutas protegidas             | HECHA     | 4d41408   | Cinco pruebas Angular nuevas, 18 rutas, derechos limitados y producción sin vistas/datos sintéticos.                                                                                |
| T2.5     | Cliente HTTP y sesión                       | HECHA     | 3842827   | Todas las partes completas; 601 pruebas, navegador y doce capturas revisadas.                                                                                                       |
| T2.5a    | Cliente HTTP y errores                      | HECHA     | d55587a   | 24 pruebas nuevas; versión, esquemas, rutas y errores comprobados.                                                                                                                  |
| T2.5b    | Transporte seguro de sesión                 | HECHA     | 7a1820c   | Cookie web y almacén nativo, 22 pruebas nuevas y build comprobados.                                                                                                                 |
| T2.5c    | Renovación, integración y avisos            | HECHA     | 3842827   | Sesión en memoria, coordinación e integración cerradas.                                                                                                                             |
| T2.5c1   | Sesión en memoria y renovación única        | HECHA     | 092bdc5   | 17 pruebas nuevas; concurrencia, derechos, cierre y limpieza comprobados.                                                                                                           |
| T2.5c2   | Coordinación web, integración y avisos      | HECHA     | 3842827   | Dos pestañas, arranque, errores y avisos comprobados.                                                                                                                               |
| T2.5c2a  | Coordinación entre pestañas                 | HECHA     | d936f91   | 15 pruebas nuevas; bloqueo web, canal en memoria y mensajes viejos comprobados.                                                                                                     |
| T2.5c2b  | Integración HTTP, arranque y avisos         | HECHA     | 3842827   | Cliente activo con restauración y revisión visual.                                                                                                                                  |
| T2.5c2b1 | Integración de sesión e interceptores       | HECHA     | ab1160f   | 18 pruebas nuevas; renovación HTTP y cambios de contexto comprobados.                                                                                                               |
| T2.5c2b2 | Arranque, avisos y revisión visual          | HECHA     | 3842827   | Cinco pruebas nuevas, doce capturas y verificaciones en navegador.                                                                                                                  |
| T2.6     | Pantallas de acceso                         | HECHA     | 3c4dd22   | Cuatro partes completas; 622 pruebas y ciclo real con API/nucleo_test aprobado.                                                                                                     |
| T2.6a    | Inicio y cierre de sesión                   | HECHA     | ba234e3   | 124 pruebas Angular, teclado y errores en seis vistas; cierre respeta pendientes y comunica fallas remotas.                                                                         |
| T2.6b    | Registro y documentos                       | HECHA     | 5b2c579   | 129 pruebas Angular, documentos versionados y 18 capturas revisadas.                                                                                                                |
| T2.6c    | Verificación y recuperación                 | HECHA     | d59d424   | 138 pruebas Angular, cuatro rutas y 24 capturas revisadas.                                                                                                                          |
| T2.6d    | E2E real de acceso                          | HECHA     | 3c4dd22   | Registro, verificación, login, renovación, recuperación y logout; CI preparada y seis capturas del reintento.                                                                       |
| T2.7     | PWA                                         | HECHA     | 8232966   | Instalación, estructura sin red y actualización real aprobadas; 641 pruebas y 18 capturas revisadas.                                                                                |
| T2.7a    | Estructura y caché PWA                      | HECHA     | 83fd19a   | Manifest/iconos, worker solo web, módulos diferidos, preview y prueba Chromium/sin red aprobados.                                                                                   |
| T2.7b    | Instalación y actualizaciones               | HECHA     | 382862a   | 153 pruebas Angular, ayuda en Acceso/Más y doce capturas revisadas; cambio real en c.                                                                                               |
| T2.7c    | Verificación PWA                            | HECHA     | 8232966   | Chromium instalable, API fuera de caché, actualización real en seis vistas, CI y regresión de acceso real aprobados.                                                                |
| T2.8     | Ajustes                                     | HECHA     | d7b7e0d   | Preferencias, contador local, perfil, privacidad y cierre; 664 pruebas y 24 capturas revisadas.                                                                                     |
| T2.8a    | Preferencias del dispositivo                | HECHA     | 765ab8d   | Escala 15 %, persistencia, pestañas, política de ahorro, CSP y seis capturas; 167 pruebas Angular aprobadas.                                                                        |
| T2.8b    | Contador mensual de descargas               | HECHA     | ba569ad   | Diez casos nuevos, 177 pruebas Angular; medición local parcial, sin datos personales.                                                                                               |
| T2.8c    | Pantalla y verificación de Ajustes          | HECHA     | d7b7e0d   | Teclado, persistencia/pestañas, contador del navegador, documentos y cierre en seis vistas; 18 capturas.                                                                            |
| T2.9     | Vista de escritorio                         | HECHA     | 69071f1   | Composición y patrón adaptable, 672 pruebas, 32 capturas y verificación en cuatro anchos y ambas escalas.                                                                           |
| T2.9a    | Composición de escritorio                   | HECHA     | 3e9228d   | Acceso/Más/Ajustes, foco, teclado y ancho variable; 16 combinaciones, 24 capturas revisadas.                                                                                        |
| T2.9b    | Patrón adaptable de datos                   | HECHA     | 69071f1   | Lista/tabla con orden compartido, comparación decimal, cabecera fija y ocho capturas; galería completa aprobada.                                                                    |
| T3.1     | Dexie y repositorios                        | HECHA     | 0f7304e   | Esquema/contexto y repositorios/cola terminados; 694 pruebas, tipos, lint, detector y build aprobados.                                                                              |
| T3.1a    | Esquema local y contexto                    | HECHA     | 344eb5c   | Dexie v1, 25 entidades, outbox/meta; 183 pruebas Angular, lint, tipos y detector aprobados.                                                                                         |
| T3.1b    | Repositorios reactivos y outbox             | HECHA     | 0f7304e   | Signals con DestroyRef, cliente con cola atómica, revisión/versión separadas y 22 pruebas locales.                                                                                  |
| T3.2     | API de sincronización                       | HECHA     | bc80248   | Contratos, persistencia, push y descarga cerrados; 739 pruebas generales y 268 integraciones aprobadas.                                                                             |
| T3.2a    | Contratos y versión mínima                  | HECHA     | 083d181   | Contratos de push/bootstrap/pull, checkpoint y guardia 426; 733 pruebas, tipos, lint y build aprobados.                                                                             |
| T3.2b    | Persistencia de sincronización              | HECHA     | 21ba52a   | Cliente/operacion_sync, RLS, FK, versión, inmutabilidad y Prisma; 225 integraciones en verde.                                                                                       |
| T3.2c    | Push idempotente y primer manejador         | HECHA     | f90da66   | c1: 503f132; c2: push y primer manejador con 733 pruebas y 251 integraciones aprobadas.                                                                                             |
| T3.2c1   | Versiones por campo y conteo real           | HECHA     | 503f132   | Metadatos internos y contador efectivo; 733 pruebas generales y 227 integraciones aprobadas.                                                                                        |
| T3.2c2   | Endpoint push y primer manejador            | HECHA     | f90da66   | Registro, idempotencia, conflictos, permisos y cupos; 23 pruebas HTTP nuevas y OpenAPI.                                                                                             |
| T3.2d    | Bootstrap, pull y cierre de API             | HECHA     | bc80248   | Lectores, contexto firmado, microsegundos, traslape y 17 integraciones nuevas; lint, tipos, pruebas y build en verde.                                                               |
| T3.3     | Motor de sincronización                     | HECHA     | 3ee143c   | Motor activo, estado/bandeja/contador y captura sin red con API real; 930 pruebas y E2E en seis vistas aprobados.                                                                   |
| T3.3a    | Aplicación local de descargas               | HECHA     | c1d3c91   | Dexie v2, copias oficiales/páginas atómicas, caja, borrados y cola preservada; 755 pruebas y regresión HTTP aprobadas.                                                              |
| T3.3b    | Confirmación atómica de la cola             | HECHA     | 128d51b   | Selección y confirmación causales, incidencias y reconciliación; 776 pruebas generales aprobadas.                                                                                   |
| T3.3c    | Motor e integración con sesión              | HECHA     | 77f99aa   | Motor activo con sesión/eventos, esperas, exclusión, persistencia y contador; T3.3d conserva UI/bandeja/E2E real.                                                                   |
| T3.3c1   | Motor y transporte HTTP                     | HECHA     | dab283c   | Motor finito, transporte HTTP y 23 pruebas nuevas; lint, tipos, 799 pruebas, detector y build aprobados.                                                                            |
| T3.3c2   | Contexto local y sesión                     | HECHA     | c000779   | Contexto/derechos, lectura sin red y proveedores activos; cierre/recarga protegidos y E2E de sesión local aprobado.                                                                 |
| T3.3c2a  | Ciclo de vida del contexto local            | HECHA     | f7b55f9   | Ámbitos/derechos, limpieza y enlace de preparación; 816 pruebas y regresión E2E real aprobadas.                                                                                     |
| T3.3c2b  | Restauración y pendientes                   | HECHA     | c000779   | Cerradas b1 y b2; 850 pruebas generales y 18 capturas revisadas.                                                                                                                    |
| T3.3c2b1 | Restauración de lectura local               | HECHA     | 9195f45   | Lectura sin credenciales, vigencia/contexto y 24 pruebas nuevas; 840 pruebas generales aprobadas.                                                                                   |
| T3.3c2b2 | Avisos de pendientes y proveedores          | HECHA     | c000779   | Proveedores activos, consulta local, confirmaciones, PWA/actualización con cola preservada y regresiones aprobadas.                                                                 |
| T3.3c3   | Disparadores y coordinación                 | HECHA     | 77f99aa   | Programación, activación y contador terminados; 906 pruebas generales aprobadas.                                                                                                    |
| T3.3c3a  | Coordinación y programación de sync         | HECHA     | 6dab156   | Agrupación, reloj monotónico, esperas, exclusión y cancelación; 27 pruebas nuevas, 877 generales y build aprobados.                                                                 |
| T3.3c3b  | Activación del motor y medición             | HECHA     | 77f99aa   | Activación y medición terminadas, con regresiones y capturas revisadas.                                                                                                             |
| T3.3c3b1 | Activación con sesión y eventos             | HECHA     | 24c8e59   | Activación real, observación de cola, bloqueo y persistencia; 895 pruebas y E2E aprobados.                                                                                          |
| T3.3c3b2 | Medición de envíos y contador               | HECHA     | 77f99aa   | UTF-8 por intento, descargas sin duplicar, 906 pruebas y seis capturas revisadas.                                                                                                   |
| T3.3d    | Bandeja y E2E real de sincronización        | HECHA     | 3ee143c   | Estado, bandeja y captura/reconexión con API/PostgreSQL real terminados.                                                                                                            |
| T3.3d1   | Estado visible y sincronización manual      | HECHA     | 153aa11   | Contadores/franja/pantalla, doce pruebas nuevas, 918 generales y seis capturas revisadas.                                                                                           |
| T3.3d2   | Pendientes por revisar                      | HECHA     | d097f2e   | Bandeja, reintento transitorio seguro, nueve pruebas nuevas, 927 generales y seis capturas revisadas.                                                                               |
| T3.3d3   | Captura y reconexión con API real           | HECHA     | 3ee143c   | Dos pestañas, seis vistas, SQL sin duplicados, arnés fuera de producción; tres pruebas de guardia nuevas y 930 generales.                                                           |
| T3.4     | Pruebas de caos de sincronización           | HECHA     | f0a4bcb   | Pérdida de respuesta real, reenvío idéntico, doble envío y dos sesiones con relojes opuestos; 24 integraciones y E2E aprobados.                                                     |
| T4.1     | API de catálogo e inventario base           | HECHA     | cierre    | Persistencia, catálogos, CRUD, imágenes, cuota, inventario y sync completos; cierre en f.                                                                                           |
| T4.1a    | Persistencia de catálogo e inventario       | HECHA     | ddcadc0   | Once migraciones y 39 tablas; siete pruebas nuevas de catálogo, precisión, inmutabilidad y aislamiento (39 de estructura).                                                          |
| T4.1b    | Registro idempotente de movimientos         | HECHA     | 065706f   | InventarioService; 29 pruebas de contrato y 16 integraciones de exactitud, concurrencia, negativos, reversas y rollback.                                                            |
| T4.1c    | API de catálogos auxiliares                 | HECHA     | 5d02c56   | Lectura común, categorías, impuestos propios y almacenes completos; lectores restantes en T4.1f.                                                                                    |
| T4.1c1   | Consultar unidades e impuestos              | HECHA     | f88dd36   | GET de unidades/impuestos; diez pruebas de contrato y quince HTTP con roles, cursor, búsqueda y RLS.                                                                                |
| T4.1c2   | CRUD de categorías                          | HECHA     | e29b146   | Jerarquía concurrente sin ciclos, borrado lógico, versión, permisos y auditoría; 28 contratos y 24 integraciones nuevas.                                                            |
| T4.1c3   | Administrar impuestos propios               | HECHA     | 44080f3   | Alta, detalle, edición y retirada propias completas; globales protegidos.                                                                                                           |
| T4.1c3a  | Alta de impuestos propios                   | HECHA     | 9c82cef   | Alta estricta/auditada; 50 contratos y 18 integraciones nuevas; globales intactos y sincronización existente verificada.                                                            |
| T4.1c3b  | Editar y retirar impuestos propios          | HECHA     | 44080f3   | Persistencia y mutaciones HTTP completas en b1/b2.                                                                                                                                  |
| T4.1c3b1 | Persistencia y descarga de impuestos        | HECHA     | ad6a7d5   | Metadatos, autores, privilegios y sync; 41 pruebas de estructura y 352 integraciones aprobadas.                                                                                     |
| T4.1c3b2 | Detalle y mutaciones de impuestos propios   | HECHA     | 44080f3   | Detalle/versiones, mutaciones, auditoría y sync; 21 pruebas generales nuevas y 33 HTTP de impuestos aprobadas.                                                                      |
| T4.1c4   | CRUD de almacenes                           | HECHA     | 5d02c56   | Principal activo, versión, stock, auditoría y concurrencia; 17 contratos y 16 integraciones nuevas.                                                                                 |
| T4.1d    | API de productos                            | HECHA     | 0510e18   | Consultas y CRUD completos en d1/d2; costos, cuota real, relaciones y libro protegidos.                                                                                             |
| T4.1d1   | Consultas de productos y costos             | HECHA     | 2e972d8   | GET, filtros, costos y aislamiento: 39 contratos y 17 integraciones nuevas aprobadas.                                                                                               |
| T4.1d2   | Mutaciones y cuota de productos             | HECHA     | 0510e18   | CRUD, versiones, auditoría, cuota real y concurrencia: 13 contratos nuevos, 25 integraciones de mutaciones y regresión 426/426.                                                     |
| T4.1e    | Imágenes y almacenamiento local             | HECHA     | f438ba2   | Dividida antes de implementar en almacenamiento/procesamiento y rutas autenticadas.                                                                                                 |
| T4.1e1   | Almacenamiento privado y procesamiento      | HECHA     | 35dc0ee   | Disco privado, imágenes regeneradas y configuración; 1183 pruebas y 52 integraciones focalizadas aprobadas.                                                                         |
| T4.1e2   | Carga y consulta de imagen de producto      | HECHA     | f438ba2   | Dividida en persistencia/mantenimiento y rutas HTTP con cuota y asociación.                                                                                                         |
| T4.1e2a  | Miniatura y mantenimiento de archivos       | HECHA     | 998fa6f   | 13 migraciones, cuota de ambas salidas y limpieza conservadora; 1186 pruebas y 80 integraciones aprobadas.                                                                          |
| T4.1e2b  | Rutas de imagen de producto                 | HECHA     | f438ba2   | Multipart, lectura privada, asociación/versiones, permisos, cuota y auditoría.                                                                                                      |
| T4.1f    | Descarga de catálogo por sincronización     | HECHA     | 074d70e   | Catálogo, costos protegidos y caché; 1192 pruebas, 475 integraciones y E2E real aprobados.                                                                                          |
| T4.2     | API de clientes                             | HECHA     | a6e690c   | API, alcance, cuotas y sync completos; 1354 pruebas generales, 703 integraciones y tres E2E aprobados.                                                                              |
| T4.2a    | Persistencia de relaciones de clientes      | HECHA     | fe50814   | Cuatro tablas con RLS y versiones; 1192 pruebas generales y 482 integraciones aprobadas.                                                                                            |
| T4.2b    | Consultas y CRUD de clientes                | HECHA     | b289fb5   | CRUD, alcance/roles, búsqueda, cuota y versión; 1206 pruebas, 501 integraciones y E2E de caos aprobados.                                                                            |
| T4.2c    | API de contactos, direcciones y etiquetas   | HECHA     | 5d6ad85   | CRUD de relaciones y catálogo completos; sincronización y regresión de cierre en T4.2d.                                                                                             |
| T4.2c1   | API de contactos de clientes                | HECHA     | c2f72f0   | CRUD y acceso al padre completos; 1217 pruebas, 21 integraciones nuevas y regresión 522/522 aprobadas.                                                                              |
| T4.2c2   | API de direcciones de clientes              | HECHA     | 22f5d20   | CRUD, cp textual, alcance y versiones; 1234 pruebas, 21 integraciones nuevas y regresión focalizada 136/136 aprobadas.                                                              |
| T4.2c3   | API de etiquetas y asociaciones             | HECHA     | 5d6ad85   | Catálogo y asociaciones completos; identidad, versiones, permisos y concurrencia verificados.                                                                                       |
| T4.2c3a  | Catálogo de etiquetas                       | HECHA     | d4b954e   | CRUD, alcance, nombres reservados y versiones; 1245 pruebas y 89 integraciones aprobadas.                                                                                           |
| T4.2c3b  | Etiquetas de cada cliente                   | HECHA     | 5d6ad85   | Asignación/retiro/reactivación sin duplicados; 1258 pruebas y 179 integraciones aprobadas.                                                                                          |
| T4.2d    | Sincronización de relaciones de clientes    | HECHA     | a6e690c   | Push, lectores y repositorios locales completos; regresión integrada aprobada en d4c.                                                                                               |
| T4.2d1   | Push de contactos                           | HECHA     | d003967   | Conflictos por campo, idempotencia, bajas y reglas REST compartidas; 1268 pruebas generales y 156 integraciones aprobadas.                                                          |
| T4.2d2   | Push de direcciones                         | HECHA     | 25b73e4   | Conflictos por campo, reenvíos y bajas con domicilio textual; 1283 pruebas generales y 202 integraciones aprobadas.                                                                 |
| T4.2d3   | Push de etiquetas y asociaciones            | HECHA     | cierre    | Completadas a catálogo y b asociaciones; lectores/adaptadores siguen en d4.                                                                                                         |
| T4.2d3a  | Push del catálogo de etiquetas              | HECHA     | 7aea83c   | Conflictos por campo, nombres reservados y reglas REST compartidas; 1296 pruebas generales y 179 integraciones aprobadas.                                                           |
| T4.2d3b  | Push de asociaciones cliente/etiqueta       | HECHA     | 848bb41   | Identidad por par, reactivación explícita e idempotencia; 1306 pruebas generales y 253 integraciones aprobadas.                                                                     |
| T4.2d4   | Lectores, caché y cierre de clientes        | HECHA     | a6e690c   | Descarga, caché, comandos y regresión real completos; seis capturas revisadas.                                                                                                      |
| T4.2d4a  | Descarga de relaciones y vigencia de caché  | HECHA     | 6a22cae   | Lectores y bajas heredadas con marcas de visibilidad; 1311 pruebas generales, 282 integraciones y E2E de caos aprobados.                                                            |
| T4.2d4b  | Comandos y conciliación local de relaciones | HECHA     | 108da8d   | B1 en 079a26d y b2 en 108da8d: contactos, direcciones, etiquetas y asociaciones locales completos.                                                                                  |
| T4.2d4b1 | Comandos de contactos y direcciones         | HECHA     | 079a26d   | Repositorios, permisos, padres, adaptadores y marcas; 1334 pruebas generales aprobadas.                                                                                             |
| T4.2d4b2 | Etiquetas y asociaciones locales            | HECHA     | 108da8d   | Catálogo, identidad canónica, reactivación y dependientes; 1351 pruebas generales aprobadas.                                                                                        |
| T4.2d4c  | Regresión y cierre de clientes              | HECHA     | a6e690c   | Arnés real, convergencia, respuesta perdida y baja/reactivación; 1354 pruebas y 703 integraciones aprobadas.                                                                        |
| T4.3     | Importación de CSV y Excel                  | HECHA     | 16447f1   | Plantillas HTTP según derechos y regresión completa CSV/xlsx; 1452 pruebas generales y 93 integraciones aprobadas.                                                                  |
| T4.3a    | Persistencia de importaciones               | HECHA     | 47bbd1e   | Persistencia y conservación listas; 1358 pruebas generales y 61 integraciones aprobadas.                                                                                            |
| T4.3b    | Lectura y validación de CSV/Excel           | HECHA     | 157df6b   | CSV/xlsx, mapeo, vista previa, catálogos y plantillas; 1414 pruebas generales y 66 integraciones focalizadas en verde.                                                              |
| T4.3c    | Carga y validación con worker               | HECHA     | a07610e   | Reporte, muestra acotada, permisos y OpenAPI; 617 pruebas shared, 364 API y 61 integraciones aprobadas.                                                                             |
| T4.3c1   | Carga y consulta autenticadas               | HECHA     | 2cb397b   | Multipart, RLS, cuotas concurrentes, metadatos/OpenAPI y rollback; 1429 pruebas generales y 102 integraciones en verde.                                                             |
| T4.3c2   | Worker y reporte de validación              | HECHA     | a07610e   | Reporte, muestra acotada, permisos y OpenAPI; 617 pruebas shared, 364 API y 61 integraciones aprobadas.                                                                             |
| T4.3c2a  | Cola transaccional de validación            | HECHA     | 06068b0   | Cola durable y transaccional, permisos técnicos y rollback; 38 integraciones en verde.                                                                                              |
| T4.3c2b  | Worker de validación                        | HECHA     | 935ff4e   | Worker real, RLS, integridad, errores y recuperación; 364 pruebas API y 116 integraciones en verde.                                                                                 |
| T4.3c2c  | Reporte y vista previa HTTP                 | HECHA     | a07610e   | Reporte, muestra acotada, permisos y OpenAPI; 617 pruebas shared, 364 API y 61 integraciones aprobadas.                                                                             |
| T4.3d    | Aplicación por lotes y cierre               | HECHA     | 16447f1   | Plantillas HTTP según derechos y regresión completa CSV/xlsx; 1452 pruebas generales y 93 integraciones aprobadas.                                                                  |
| T4.3d1   | Aplicación por lotes                        | HECHA     | 99b196a   | Aplicación atómica en lotes, cuotas e idempotencia; 1447 pruebas generales y 236 integraciones aprobadas.                                                                           |
| T4.3d2   | Plantillas y regresión final                | HECHA     | 16447f1   | Plantillas HTTP según derechos y regresión completa CSV/xlsx; 1452 pruebas generales y 93 integraciones aprobadas.                                                                  |
| T4.4     | UI de clientes                              | HECHA     | e366eb3   | Cierre real de clientes: 9 E2E con NestJS/PostgreSQL, 1505 pruebas generales y 18 capturas finales con axe.                                                                         |
| T4.4a    | Lista local de clientes                     | HECHA     | 5151a34   | Lista local con búsqueda/filtros, páginas de 50, CDK/tabla y permisos; seis pruebas nuevas y E2E con axe/capturas.                                                                  |
| T4.4b    | Alta y edición de clientes                  | HECHA     | e04498d   | Formulario local, validación, permisos/propiedad, revisiones y descarte sin red; 1468 pruebas generales y E2E en seis vistas.                                                       |
| T4.4c    | Detalle y relaciones de clientes            | HECHA     | a3a49a7   | Notas/documentos/saldo de consulta con permisos y disponibilidad; 1505 pruebas, E2E sin red, 18 capturas y axe.                                                                     |
| T4.4c1   | Resumen y acciones del cliente              | HECHA     | a717933   | Ficha local con permisos/proyección, tel/wa.me y preparación para abrir sin red; 1474 pruebas generales y E2E en seis vistas.                                                       |
| T4.4c2   | Relaciones del cliente                      | HECHA     | bda1100   | Direcciones y etiquetas locales con guardas y paginación; 1493 pruebas, E2E sin red y 12 capturas con axe.                                                                          |
| T4.4c2a  | Contactos del cliente                       | HECHA     | 4ec4315   | Contactos locales con permisos, revisiones, baja y descarte; 1484 pruebas generales y E2E en seis vistas con axe/capturas.                                                          |
| T4.4c2b  | Direcciones y etiquetas                     | HECHA     | bda1100   | Direcciones y etiquetas locales con guardas y paginación; 1493 pruebas, E2E sin red y 12 capturas con axe.                                                                          |
| T4.4c3   | Notas, documentos y saldo                   | HECHA     | a3a49a7   | Notas/documentos/saldo de consulta con permisos y disponibilidad; 1505 pruebas, E2E sin red, 18 capturas y axe.                                                                     |
| T4.4d    | Regresión completa de clientes              | HECHA     | e366eb3   | Cierre real de clientes: 9 E2E con NestJS/PostgreSQL, 1505 pruebas generales y 18 capturas finales con axe.                                                                         |
| T4.5     | UI de productos                             | HECHA     | f67a199   | Cierra T4.5: alta con imagen antes de guardar, edición conservando foto, centavos y lectura sin red; roles reales. 1525 pruebas y nueve E2E con 12 capturas/axe.                    |
| T4.5a    | Lista local de productos                    | HECHA     | 17717b7   | Lista local de catálogo, filtros/orden exacto y costos por permiso; 1513 pruebas generales y E2E en seis vistas con axe/capturas.                                                   |
| T4.5b    | Formulario de productos en línea            | HECHA     | c17e9bc   | Formulario REST en línea; precio/IVA/costo/unidad/impuesto/inventario; versión, permisos y descarte. Cinco pruebas y seis E2E reales con capturas/axe.                              |
| T4.5c    | Imagen de producto comprimida               | HECHA     | d21a885   | Canvas 1024 px/150 KiB, JPEG sin metadatos, imagen privada con versión y ahorro de datos; cinco pruebas nuevas y seis E2E reales.                                                   |
| T4.5d    | Categorías de productos                     | HECHA     | d56aa50   | CRUD en línea con versión/jerarquía; consulta local, búsqueda/páginas y selector acotado. Dos pruebas y seis E2E reales con ciclos, baja y producto asociado.                       |
| T4.5e    | Regresión integral de productos             | HECHA     | f67a199   | Cierra T4.5: alta con imagen antes de guardar, edición conservando foto, centavos y lectura sin red; roles reales. 1525 pruebas y nueve E2E con 12 capturas/axe.                    |
| T4.6     | UI de importación                           | HECHA     | ace8b0d   | Cierra T4.6 y ocho entregas: confirmación/versionado, aplicación sin duplicados, respuesta perdida, cuota y resultado. 1545 pruebas generales y diez E2E reales, seis capturas/axe. |
| T4.6a    | Carga y plantillas de importación           | HECHA     | 64f6680   | Archivo/plantillas e inspección efímera de encabezados CSV/xlsx con lector seguro; permisos/red/ahorro/contexto. 1536 pruebas y ocho E2E reales, seis capturas/axe.                 |
| T4.6b    | Mapeo y vista previa de importación         | HECHA     | 3307ecb   | Mapeo autorizado, carga definitiva y revisión por URL; pg-boss real, errores paginados y muestra privada. 522 pruebas Angular y seis E2E, 12 capturas/axe.                          |
| T4.6c    | Aplicación y cierre de importación          | HECHA     | ace8b0d   | Cierra T4.6 y ocho entregas: confirmación/versionado, aplicación sin duplicados, respuesta perdida, cuota y resultado. 1545 pruebas generales y diez E2E reales, seis capturas/axe. |
| T5.1     | API del CRM                                 | HECHA     | 823383d   | Partes completas y verificadas.                                                                                                                                                     |
| T5.1a    | Persistencia y RLS del CRM                  | HECHA     | c03737d   | Cuatro tablas, RLS/actores compuestos, versiones y cinco integraciones reales; siembra conservada.                                                                                  |
| T5.1b    | API de notas de clientes                    | HECHA     | bddba9d   | CRUD de notas básico, alcance, versión y auditoría; ocho contratos y 24 integraciones nuevos aprobados.                                                                             |
| T5.1c    | API de etapas y oportunidades               | HECHA     | 22fe7c8   | Partes completas y verificadas.                                                                                                                                                     |
| T5.1c1   | Consultar y configurar etapas               | HECHA     | c219505   | Etapas conservadas y configuración atómica con versión; siete integraciones y contratos aprobados.                                                                                  |
| T5.1c2   | Consultar y editar oportunidades            | HECHA     | a3f42ba   | CRUD de oportunidades, alcance independiente y versión; siete integraciones nuevas y catorce de regresión aprobadas.                                                                |
| T5.1c3   | Mover oportunidades y registrar eventos     | HECHA     | 22fe7c8   | Mover con cierre/motivo y evento atómico; once integraciones aprobadas, incluyendo concurrencia y rollback.                                                                         |
| T5.1d    | API de tareas y filtros                     | HECHA     | 255380c   | Tareas con filtros locales a zona de empresa, responsables, vínculos y completar; once integraciones de regresión aprobadas.                                                        |
| T5.1e    | Actividades y línea de tiempo               | HECHA     | 304d089   | Actividades manuales, línea de tiempo con alcance y puerto documental atómico; once integraciones aprobadas.                                                                        |
| T5.1f    | Plantillas y render                         | HECHA     | 1df32da   | Plantillas con configuración versionada, render cerrado y consentimiento; siete integraciones y cuatro contratos aprobados.                                                         |
| T5.1g    | Sincronización y cierre del CRM             | HECHA     | 823383d   | Partes completas y verificadas.                                                                                                                                                     |
| T5.1g1   | Lectura y retirada de datos CRM             | HECHA     | 83acfd9   | Seis lectores CRM con marcas, presupuesto y retirada; cuarenta y cuatro integraciones y 364 pruebas API aprobadas.                                                                  |
| T5.1g2   | Push de notas                               | HECHA     | 11a1e3c   | Altas append-only de notas, reenvío y autorización tras espera; treinta y dos integraciones aprobadas.                                                                              |
| T5.1g3   | Push de oportunidades                       | HECHA     | 9f310fa   | Oportunidades por campo, movimientos y bajas con reenvío; dieciocho integraciones y contratos aprobados.                                                                            |
| T5.1g4   | Push de tareas y actividad; cierre          | HECHA     | 823383d   | Altas de tareas/actividad y lote atómico; 1565 pruebas generales y 900 integraciones aprobadas. API del CRM completa.                                                               |
| T5.2     | UI del CRM                                  | HECHA     | e6d1184   | Cuatro partes completas y siete E2E reales aprobados.                                                                                                                               |
| T5.2a    | Notas y línea de tiempo                     | HECHA     | 8cda1f9   | Notas e historial Dexie, alta REST, protección de borrador; 529 pruebas Angular, regresión de consulta y seis E2E con axe y capturas revisadas.                                     |
| T5.2b    | Tareas y recordatorios                      | HECHA     | 05d6aab   | Tareas Hoy/Vencidas/Mías, recordatorio en zona de empresa y completar con versión; 532 pruebas Angular y seis recorridos reales con capturas y axe.                                 |
| T5.2c    | Oportunidades por etapa                     | HECHA     | 5f1ce0a   | Alta y lista por etapa, búsqueda de cliente, importe decimal y movimiento versionado con historial; 533 pruebas Angular y seis E2E con axe y capturas revisadas.                    |
| T5.2d    | WhatsApp y cierre de UI                     | HECHA     | e6d1184   | WhatsApp con plantillas autorizadas, consentimiento vigente e historial; siete E2E reales y seis capturas revisadas con axe.                                                        |
| T5.3     | CRM sin conexión                            | HECHA     | 72846c1   | Once partes completas; 26 E2E CRM y 1593 pruebas generales aprobadas.                                                                                                               |
| T5.3a    | Contexto y referencias locales CRM          | HECHA     | daefb98   | Reglas de contexto, permisos, plan y alcance; referencias a oportunidades y padres. 537 pruebas Angular aprobadas.                                                                  |
| T5.3b    | Notas locales y confirmación                | HECHA     | 2cfa2e6   | Notas y outbox atómicas, dependencia del cliente y confirmación duplicada. 539 pruebas Angular aprobadas.                                                                           |
| T5.3c    | Tareas locales y confirmación               | HECHA     | ab7958a   | Tareas locales con asignación y referencias; confirmación sin duplicados. 541 pruebas Angular aprobadas.                                                                            |
| T5.3d    | Actividad local y confirmación              | HECHA     | ff1c3de   | Actividades manuales append-only, autoría de sesión y hora oficial al confirmar. 543 pruebas Angular aprobadas.                                                                     |
| T5.3e    | Alta local de oportunidades                 | HECHA     | 0ad8e9b   | Oportunidades locales en etapa abierta, centavos exactos y cadena cliente-oportunidad-tarea. 546 pruebas Angular aprobadas.                                                         |
| T5.3f    | Cambios locales de oportunidades            | HECHA     | 3abdaa4   | Ediciones por campo, movimiento y baja con revisión; reconstrucción ordenada y servidor ante conflicto. 549 pruebas Angular aprobadas.                                              |
| T5.3g    | Notas y actividad desde la interfaz         | HECHA     | eb4f1f0   | Notas y actividades desde UI pasan a la cola; seis E2E sin red/reconexión con PostgreSQL, capturas revisadas y axe. 549 pruebas Angular aprobadas.                                  |
| T5.3h    | Tareas desde la interfaz sin red            | HECHA     | 9e1f0a7   | Tareas desde UI sin red y completar solo tras confirmación; seis E2E reales, hora UTC comprobada, capturas revisadas y axe. 549 pruebas Angular aprobadas.                          |
| T5.3i    | Oportunidades desde la interfaz sin red     | HECHA     | 3dd0753   | Alta y movimiento desde UI sin red con revisión de copia; seis E2E reales, centavos y un evento de etapa, capturas revisadas y axe. 549 pruebas Angular aprobadas.                  |
| T5.3j    | Revisión de pendientes CRM                  | HECHA     | 95599fc   | Pendientes CRM con títulos seguros y reintento solo transitorio con derechos/alcance actuales. 554 pruebas Angular aprobadas.                                                       |
| T5.3k    | Regresión y cierre CRM sin conexión         | HECHA     | 72846c1   | Cierra T5.3: 26 E2E reales del CRM, respuesta perdida y 1593 pruebas generales aprobadas; CI y guía actualizadas.                                                                   |
| T6.1     | API de cotizaciones y folios                | HECHA     | ca07c67   | API, folios, estados, conversiones, vencimiento diario y sync de borradores terminados; aislamiento, límites e idempotencia verificados.                                            |
| T6.1a    | Persistencia de cotizaciones y series       | HECHA     | 77cbef1   | Persistencia de cotizaciones y partidas, RLS y snapshots; migraciones repetidas en ambas bases y 59 integraciones aprobadas. Series existentes conservadas.                         |
| T6.1b    | Asignación transaccional de folios          | HECHA     | 4ee3f2a   | Folios con UPDATE RETURNING en la transacción vigente; veinte asignaciones concurrentes sin saltos, rollback, aislamiento y agotamiento verificados en PostgreSQL.                  |
| T6.1c    | Borradores REST de cotizaciones             | HECHA     | ce2a76f   | Borradores REST, cálculo servidor, snapshots, permisos, aislamiento y versiones; 1596 pruebas generales y 74 integraciones aprobadas. Lote de quince entregas completado.           |
| T6.1d    | Estados y vencimiento de cotizaciones       | HECHA     | d9f5138   | Estados REST y vencimiento diario terminados. Veinte integraciones específicas y regresión de 183 casos aprobadas.                                                                  |
| T6.1d2   | Vencimiento diario de cotizaciones          | HECHA     | d9f5138   | Estados REST y vencimiento diario terminados. Veinte integraciones específicas y regresión de 183 casos aprobadas.                                                                  |
| T6.1e    | Sincronización de cotizaciones              | HECHA     | ca07c67   | Contratos, push, bootstrap/pull, cola y vistas persistentes integrados; UUID estable, conflictos, alcance y reconexión verificados.                                                 |
| T6.2     | PDF de cotización                           | HECHA     | ca07c67   | Plantilla, PDF privado, visor/compartir y PDF de captura o borrador persistido sin red terminados; ejemplo y cifras verificados.                                                    |
| T6.3     | API de pedidos                              | HECHA     | 937ba0d   | API, estados, surtidos, conversiones, PDF y borradores persistentes completos; regresión de pedidos aprobada en T6.3i20a.                                                           |
| T6.3i    | Sincronización de pedidos                   | HECHA     | 937ba0d   | API, estados, surtidos, conversiones, PDF y borradores persistentes completos; regresión de pedidos aprobada en T6.3i20a.                                                           |
| T6.4     | API de notas de venta                       | HECHA     | 1ddf037   | REST, emisión, cancelación, conversiones, PDF y sync de borradores completos; 98 integraciones de ventas y 2079 pruebas generales aprobadas.                                        |
| T6.5     | UI de cotizaciones                          | HECHA     | 69108f0   | Lista, detalle, editor, PDF/compartir, conversiones, borradores persistentes y WhatsApp terminados; pruebas específicas de o3 aprobadas antes de documentar.                        |
| T6.5o    | WhatsApp desde la cotización                | HECHA     | 69108f0   | Uso, endpoint privado, consentimiento y evidencia CRM documentados después de o3. T6.5 y T6.5o cerradas; lint, tipos y detector verdes. Sigue la API sync de borradores de notas.   |
| T6.6     | UI de pedidos y notas de venta              | HECHA     | f3382d9   | Vistas persistentes cerradas en T6.6s11; no rehacer. La emisión y los pagos sin conexión conservan T7.6.                                                                            |
| T7.1     | API de pagos y saldos                       | HECHA     | 2d16141   | Pagos, saldos, verificador y sync terminados. 2264 pruebas generales, 73 integraciones pertinentes y build aprobados. T7.6 conserva captura sin red.                                |
| T7.2     | Recordatorios de cobro                      | HECHA     | f787fc6   | Contratos, persistencia RLS, configuración, generación, consulta, confirmación y worker terminados. 37 integraciones específicas y regresión completa aprobadas.                    |
| T7.3     | UI de cobranza                              | HECHA     | 5fe9f2e   | Vistas, configuración, comprobantes y captura sin red terminadas.                                                                                                                   |
| T7.4     | API de inventario                           | HECHA     | 9cb2c2d   | Partes a-o terminadas; ver regresión y documentación del lote.                                                                                                                      |
| T7.5     | UI de inventario                            | HECHA     | 9778d46   | Partes a-j terminadas, incluida d1-d2; ver regresión y retoma.                                                                                                                      |
| T7.6     | Notas de venta y pagos sin conexión         | HECHA     | 5fe9f2e   | Quince partes a-o terminadas; ver regresión y retoma.                                                                                                                               |
| T8.1     | Panel                                       | HECHA     | 4df21ae   | Diecinueve partes b-t; Inicio operativo terminado previamente.                                                                                                                      |
| T8.2     | Notificaciones                              | HECHA     | aff41ff   | Diez partes a-j; se reutilizan productores y tablas previas.                                                                                                                        |
| T8.3     | Android con Capacitor                       | HECHA     | 049877e   | Veinte partes a-t; detalles y verificaciones en ANDROID.md.                                                                                                                         |
| T8.4     | Privacidad                                  | HECHA     | PENDIENTE | Quince partes a-o terminadas; reutiliza aceptación, avisos y bitácora existentes. Documentos y procedimientos jurídicos se mantienen como borradores.                               |
| T8.5     | Plan, uso y administración                  | HECHA     | a0ab41c   | Partes a-g terminadas: pantalla Plan y uso, guard de sistema, endpoint admin, comando CLI, API de exportación y pruebas integrales.                                                 |
| T8.6     | Autenticación con Google (OAuth2)           | HECHA     | Local     | Seis partes cerradas: API, PWA, Android y pruebas integrales; guía operativa y CI incluidos.                                                                                        |
| T9.1     | Pruebas transversales                       | PENDIENTE |           |                                                                                                                                                                                     |
| T9.2     | Rendimiento y datos                         | PENDIENTE |           |                                                                                                                                                                                     |
| T9.3     | Accesibilidad y revisión visual             | PENDIENTE |           |                                                                                                                                                                                     |
| T9.4     | Seguridad                                   | PENDIENTE |           |                                                                                                                                                                                     |
| T9.5     | Respaldos y restauración                    | PENDIENTE |           |                                                                                                                                                                                     |
| T9.6     | Documentación final                         | PENDIENTE |           |                                                                                                                                                                                     |
| T9.7     | Datos de demostración                       | HECHA     | 30e3b76   | Carga transaccional por correo con 50 clientes, 80 productos y flujos integrados. Guion en DEMO.md.                                                                                 |

## Entregas del lote de vistas y API

| ID     | Tarea                              | Estado | Commit  | Notas                                                                                                                                                                     |
| ------ | ---------------------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.1d1 | API de estados de cotizaciones     | HECHA  | df2559c | Estados REST con versión y auditoría; migración aplicada en ambas bases y flujo real enviar/aceptar aprobado. Vencimiento continúa en d2.                                 |
| T6.5a  | Vista de entrada de ventas         | HECHA  | 72e3c83 | Entrada de Ventas con navegación diferida hacia cotizaciones, sin datos de ejemplo. Integración de lista en h.                                                            |
| T6.5b  | Vista de lista de cotizaciones     | HECHA  | 06591be | Lista y tabla adaptables con orden de página, búsqueda, estados, carga, error y paginación; presentación revisable en /dev/ventas.                                        |
| T6.5c  | Vista de detalle de cotización     | HECHA  | 42ee552 | Detalle de presentación con fechas de calendario, snapshots, IVA, condiciones y totales compartidos; disponible en /dev/ventas.                                           |
| T6.5d  | Vista de datos del borrador        | HECHA  | 027105e | Cabecera reutilizable con búsqueda de cliente, fechas, validación de vigencia, condiciones y notas internas; vista de desarrollo actualizada.                             |
| T6.5e  | Editor de partidas y totales       | HECHA  | 51a22cf | Editor de hasta cien partidas con controles decimales, IVA 16/8/0/exento, descuentos, cálculo compartido y totales reactivos.                                             |
| T6.5f  | Selector de productos para cotizar | HECHA  | d1a9143 | Selector modal accesible con búsqueda, precio/unidad/IVA, páginas acotadas y contrato sin costos; vista sintética de desarrollo conectada al editor.                      |
| T6.1g  | API de consulta para las vistas    | HECHA  | f491a8f | Lista y detalle incluyen nombre autorizado del cliente; búsqueda por folio o cliente con alcance y cursores conservados.                                                  |
| T6.5g  | Cliente REST de cotizaciones       | HECHA  | 6044011 | Cliente REST por pantalla con validación de contratos, identidad antes/después de la respuesta, acceso, red y mutaciones con versión.                                     |
| T6.5h  | Integrar consulta y filtros        | HECHA  | c755d71 | Lista conectada a REST con filtros, cursores y orden de página; descarta respuestas antiguas y limpia datos al cambiar la sesión.                                         |
| T6.5i  | Integrar detalle de cotización     | HECHA  | 30bcb73 | Detalle conectado por id con nombre del cliente, snapshots y totales oficiales, navegación al cliente, errores y recarga sin mezclar respuestas.                          |
| T6.5j  | Integrar alta de borradores        | HECHA  | f101ded | Alta REST integrada: clientes y productos activos, cálculo compartido, fecha de empresa, guardado único en curso y revisión de resultado incierto para evitar duplicados. |
| T6.5k  | Integrar edición y conflictos      | HECHA  | 72a0115 | Edición por autor y versión integrada; conflicto conserva captura y exige recarga confirmada. Cambiar cliente informa la desvinculación de oportunidad.                   |
| T6.5l  | Integrar acciones y permisos       | HECHA  | ff57ed4 | Acciones confirmadas conectadas a estados REST, guardias por rol/plan, Contador de consulta y protección al salir/recargar con cambios.                                   |
| T6.5m  | Pruebas integrales de cotizaciones | HECHA  | d0a13a4 | Regresión completa: 1601 pruebas generales, 82 comprobaciones PostgreSQL, 10 E2E y 12 capturas revisadas; axe sin violaciones graves.                                     |

## Entregas de pedidos: API, vistas e integración

Se conserva el orden solicitado por el usuario. T6.3g concentra la nueva regresión integral y capturas; lint, tipos y pruebas existentes pasan por commit. T6.3/T6.6 conservan pendientes sync y conversión a nota de venta hasta T6.4.

| ID    | Tarea                                    | Estado | Commit  | Notas                                                                                                                                                                                             |
| ----- | ---------------------------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.3a | Persistencia y contratos de pedidos      | HECHA  | 2d44a39 | Migraciones aplicadas en ambas bases; contratos estrictos y 54 comprobaciones SQL aprobadas. Lint, tipos, 1601 pruebas existentes y build en verde.                                               |
| T6.3b | Reutilizar cálculo y snapshots de ventas | HECHA  | 1fd343a | Preparador compartido sin cambiar reglas de cotización; 20 casos HTTP/SQL y 364 pruebas API aprobados. Lint, tipos, compilación y detector en verde.                                              |
| T6.3c | Borradores REST de pedidos               | HECHA  | bc5aa67 | CRUD de borradores autorizado y paginado; comprobación real de alta, consulta, edición y conflicto aprobada. Lint, tipos, 1018 pruebas shared/API, detector y compilación API en verde.           |
| T6.3d | Confirmar y cancelar pedidos             | HECHA  | aec6a80 | Confirmar y cancelar con versión, permiso y motivo; transiciones reales y bloqueo de edición verificados. Lint, tipos, 364 pruebas API, detector y compilación en verde.                          |
| T6.3e | Surtir pedidos parcialmente              | HECHA  | c29245a | Surtidos exactos de 0.125 y 1.375 verificados; exceso y cancelación parcial rechazados. Lint, tipos, 1018 pruebas shared/API, detector y compilación API en verde.                                |
| T6.3f | Convertir cotización aceptada a pedido   | HECHA  | b0aa59e | Conversión histórica y único destino verificados contra PostgreSQL; origen pasa a convertida. Lint, tipos, 364 pruebas API, detector y compilación en verde; decisión registrada.                 |
| T6.6a | Vista de lista de pedidos                | HECHA  | a7f0f17 | Lista/tabla con filtros y estados disponible en /dev/pedidos; conexión reservada para T6.6f. Lint, tipos, 559 pruebas de app y detector en verde.                                                 |
| T6.6b | Vista de detalle de pedido               | HECHA  | 3400188 | Detalle con partidas históricas, surtidos, notas, origen y motivo de cancelación disponible en desarrollo. Lint, tipos, 559 pruebas app y detector en verde.                                      |
| T6.6c | Vista de captura de pedido               | HECHA  | 7687183 | Cabecera de pedido y editor compartido con etiquetas de pedido; captura de fechas y notas validada. Lint, tipos, 559 pruebas app y detector aprobados.                                            |
| T6.6d | Vista de surtido de pedido               | HECHA  | ef0a84d | Vista de surtido con pendientes exactos, validación por partida y confirmación; cálculo decimal compartido. Lint, tipos, 1213 pruebas shared/app y detector en verde.                             |
| T6.6e | Cliente REST de pedidos                  | HECHA  | 8306a8b | Cliente REST por identidad con contratos y comandos, permisos y catálogo compartido; no transfiere sin red. Lint, tipos, 559 pruebas app y detector aprobados.                                    |
| T6.6f | Integrar consulta de pedidos             | HECHA  | 0f4f58d | Lista y detalle REST conectados con permisos, filtros, cursores y descarte de respuestas antiguas. Lint, tipos, 559 pruebas app y detector en verde.                                              |
| T6.6g | Integrar captura y acciones de pedidos   | HECHA  | 6d1d4d6 | Alta/edición y acciones conectadas con versión, confirmaciones, captura conservada y bloqueo tras respuesta incierta; guardia de salida. Lint, tipos, 559 pruebas app, detector y build en verde. |
| T6.6h | Integrar conversión desde cotizaciones   | HECHA  | ab95b5a | Conversión desde cotización con confirmación y navegación al pedido oficial; bloquea repetición incierta. Lint, tipos, 559 pruebas app, detector y build en verde.                                |
| T6.3g | Pruebas integrales de pedidos            | HECHA  | c590b7e | 1617 pruebas de paquetes, 109 casos SQL/HTTP y 24 E2E aprobados; doce capturas revisadas y axe sin incidencias graves. Lint, tipos, detector y build en verde.                                    |

## Entregas de notas de venta: API, vistas e integración

Quince entregas por la prioridad solicitada. T6.4g concentra la nueva regresión integral y revisión visual; las pruebas existentes, lint y tipos pasan en cada commit. PDF quedó completado en la ampliación de la sesión 47; sync conserva sus tareas pendientes.

| ID    | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                                                                                    |
| ----- | ------------------------------------------ | ------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.4a | Persistencia y contratos de notas de venta | HECHA  | 2d63866 | Tablas y contratos estrictos; migración aplicada en ambas bases tras validar con rollback la corrección del nombre de CHECK. 54 casos SQL y 1617 pruebas existentes aprobados; lint, tipos, detector y build en verde.                   |
| T6.4b | Borradores REST de notas de venta          | HECHA  | efe7641 | Borradores REST con permisos, versión y costos filtrados; alta y edición reales por Dueño/Caja comprobadas. Lint, tipos, 364 pruebas API, detector y compilación aprobados.                                                              |
| T6.4c | Preparar emisión segura                    | HECHA  | 8cbda46 | Preparación comprobada con PostgreSQL: costo vigente, almacén principal y vencimiento a 15 días; no modifica el borrador. Lint, tipos, 1029 pruebas shared/API, detector y compilación aprobados.                                        |
| T6.4d | Emitir con inventario y saldo              | HECHA  | a2f3275 | Emisión real con clave repetida sin duplicar: existencia 3.500, saldo 34.80 y costo histórico 12.34; stock insuficiente revierte todo. Lint, tipos, 364 pruebas API, detector y compilación aprobados.                                   |
| T6.4e | Cancelar notas con reversos                | HECHA  | f64da83 | Cancelación real restaura existencia 5.000 y saldo 0.00 con una sola reversa; repetir emisión conserva cancelada sin efectos. Lint, tipos, 1029 pruebas shared/API, detector y compilación aprobados.                                    |
| T6.4f | Convertir cotizaciones y pedidos a nota    | HECHA  | 20a15ff | Conversiones reales desde cotización y pedido, vínculo a nota existente y cabecera editable sin sustituir partidas. Swagger y 18 casos anteriores de estados aprobados; lint, tipos, 1029 pruebas shared/API, detector y build en verde. |
| T6.6i | Vista de lista de notas de venta           | HECHA  | 3c558c3 | Lista/tabla con total, saldo, estados y filtros disponible en /dev/notas-venta. Lint, tipos, 564 pruebas de app y detector aprobados; conexión reservada para T6.6n.                                                                     |
| T6.6j | Vista de detalle de nota de venta          | HECHA  | 7941441 | Detalle con partidas históricas, condición, vencimiento, pagado y saldo; distingue borradores y canceladas. Lint, tipos, 564 pruebas app y detector aprobados.                                                                           |
| T6.6k | Vista de captura de nota de venta          | HECHA  | 95a9d42 | Captura con cliente, fecha de emisión, contado o crédito y editor decimal compartido. Lint, tipos, 564 pruebas de app y detector aprobados; revisión visual integral en T6.4g.                                                           |
| T6.6l | Vistas de emisión y cancelación            | HECHA  | a9a5554 | Confirmaciones explícitas: emitir afecta saldo y existencias; cancelar requiere motivo y devuelve inventario. Reintento conserva el contexto. Lint, tipos y 564 pruebas verdes; revisión visual en T6.4g.                                |
| T6.6m | Cliente REST de notas de venta             | HECHA  | 52e715e | Cliente REST validado, identidad fija, Caja autorizada, catálogo sin costos y emisión con clave recibida del llamador para repetir la misma operación. Lint, tipos, 564 pruebas y detector verdes.                                       |
| T6.6n | Integrar consultas de notas                | HECHA  | 3db1611 | Lista y detalle REST con guardas para Caja, enlaces de origen según rol, cursores y descarte de respuestas anteriores. Orden de saldo corregido. Lint, tipos, 564 pruebas y detector aprobados.                                          |
| T6.6o | Integrar captura y acciones de notas       | HECHA  | 8b9fdad | Formularios reales con guardas de salida y conflictos; origen inmutable; emisión reutiliza clave y versión; cancelación exige recarga ante incertidumbre. Sync refresca saldos/existencias. Lint, tipos, 564 pruebas y build aprobados.  |
| T6.6p | Integrar conversiones a nota               | HECHA  | 7d18b7d | Conversión sin recaptura desde cotización aceptada y pedido confirmado/parcial/surtido; condición de pago explícita y enlace a nota existente. Pérdida de respuesta exige actualizar. Lint, tipos, 564 pruebas y build verdes.           |
| T6.4g | Pruebas integrales de notas de venta       | HECHA  | c6ec9b1 | 1653 pruebas generales, 131 integraciones SQL/API (22 nuevas), 39 E2E (15 nuevos), 18 capturas revisadas y axe sin incidencias graves o críticas. Lint, tipos, detector y build verdes. Reintentos y partidas de origen verificados.     |

## PDF de cotización: entregas pequeñas

| ID    | Tarea                                        | Estado | Commit  | Hecho cuando                                                                                                                                                              |
| ----- | -------------------------------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.2a | Plantilla compartida y renderizador PDF      | HECHA  | 1db17da | Plantilla estricta, cifras validadas, renderizador y ejemplo de dos páginas ($2,706.43) revisado completo. 703 pruebas shared, 364 API, lint, tipos y detector aprobados. |
| T6.2b | Descarga REST privada de cotización          | HECHA  | fe0935d | Descarga privada y contenido verificados; 38 casos API, 1663 pruebas generales, lint, tipos, detector y build aprobados.                                                  |
| T6.2c | Vista previa y compartir PDF                 | HECHA  | 03367a9 | Vista previa, compartir, descarga y cierre por identidad verificados con 7 E2E y seis capturas.                                                                           |
| T6.2d | PDF local de borradores y regresión integral | HECHA  | ca07c67 | PDF de captura y borrador persistente verificados tras reiniciar sin conexión; permisos, aviso local y exclusión de notas internas comprobados.                           |

## Ampliación autorizada: veinte entregas de PDF

Primero contratos y API, luego vistas y su integración; las nuevas regresiones
completas tienen tareas específicas. Cada entrega mantiene lint, tipos y pruebas
existentes en verde. Esta ampliación inicial no implementó persistencia ni sync; ese alcance quedó
en T6.1e. La ampliación posterior lo completó y cerró también T6.2d.

| ID     | Tarea                                  | Estado | Commit  | Hecho cuando                                                                                                                                                              |
| ------ | -------------------------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.3h1 | Contrato y plantilla PDF de pedido     | HECHA  | 93f7740 | Plantilla pública de pedido, estados y entrega estimada; 707 pruebas shared y controles por commit aprobados.                                                             |
| T6.3h2 | Descarga privada PDF de pedido         | HECHA  | 673fb53 | Descarga privada de pedido con proyección mínima y auditoría; 12 casos PDF y 364 pruebas API aprobados.                                                                   |
| T6.4h1 | Contrato y plantilla PDF de nota       | HECHA  | 88c3b1f | Plantilla de nota con crédito, vencimiento, pagos y saldo validados; 713 pruebas shared y controles aprobados.                                                            |
| T6.4h2 | Descarga privada PDF de nota           | HECHA  | 520888f | Descarga de nota con saldo y sin costos; Caja propia y aislamiento comprobados. 14 casos PDF y 364 pruebas API aprobados.                                                 |
| T6.2c1 | Cliente REST de PDF de cotización      | HECHA  | 57ceec2 | Cliente PDF por identidad, validación de binario y nombre seguro; 577 pruebas app, lint, tipos y detector aprobados.                                                      |
| T6.6q1 | Cliente REST de PDF de pedido          | HECHA  | 4f2c922 | Cliente de PDF de pedido con capacidad y rol comprobados; 581 pruebas app, lint, tipos y detector aprobados.                                                              |
| T6.6r1 | Cliente REST de PDF de nota            | HECHA  | a437f96 | Cliente de nota PDF para Caja y Contador, identidad y capacidad; 587 pruebas app y controles por commit aprobados.                                                        |
| T6.2c2 | Motor diferido de vista previa         | HECHA  | 4f8f08b | PDF.js 6.4.299 diferido, worker propio y liberación de recursos; 587 pruebas app, lint, tipos y detector aprobados.                                                       |
| T6.2c3 | Vista reutilizable de PDF              | HECHA  | 7c7d110 | Modal PDF con páginas, zoom, texto accesible y limpieza; 587 pruebas app y controles aprobados. Capturas integrales en c6/q3/r3.                                          |
| T6.2c4 | Compartir y descargar archivos         | HECHA  | e1d56e6 | Web Share de archivo, cancelación y descarga con URL temporal; 591 pruebas app, lint, tipos y detector aprobados.                                                         |
| T6.2c5 | Integrar PDF de cotización             | HECHA  | e02d14b | Cotización conectada a visor y descarga; prueba real de render, archivo y foco aprobada. 591 pruebas app, lint, tipos y build verdes.                                     |
| T6.6q2 | Integrar PDF de pedido                 | HECHA  | 14c2e3d | Vista previa y compartir conectados al detalle de pedido; 591 pruebas app, lint, tipos y detector aprobados. Regresión visual en q3.                                      |
| T6.6r2 | Integrar PDF de nota                   | HECHA  | 9e1270d | PDF conectado al detalle de nota, con rol y capacidad; 591 pruebas app, lint, tipos y detector aprobados. Regresión visual en r3.                                         |
| T6.2e1 | Regresión específica de API PDF        | HECHA  | 1aa165e | 24 integraciones PDF, alcance, planes, auditoría y Caja sin datos fiscales aprobados; 364 pruebas API, lint, tipos y detector verdes.                                     |
| T6.2c6 | Regresión visual PDF de cotización     | HECHA  | 03367a9 | 7 E2E y seis capturas revisadas, axe sin incidencias graves, páginas/zoom/descarga/foco verificados; 591 pruebas app y build verdes.                                      |
| T6.6q3 | Regresión visual PDF de pedido         | HECHA  | d59a147 | 7 E2E de pedido, seis capturas revisadas y axe sin incidencias graves; total, entrega, páginas, descarga y foco comprobados.                                              |
| T6.6r3 | Regresión visual PDF de nota           | HECHA  | 722e4c4 | 8 E2E de nota, seis capturas y PDF de dos páginas revisados; cancelación, saldo, crédito, axe y descarga aprobados.                                                       |
| T6.2d1 | Contrato de PDF de captura local       | HECHA  | a9ec443 | Contrato de captura sin guardar, aviso Borrador local y cálculo exacto sin datos internos; 718 pruebas shared y controles aprobados.                                      |
| T6.2d2 | Generar PDF local desde captura        | HECHA  | 66350bc | PDF local desde captura autorizada sin guardar ni enviar; prueba real conserva versión y condiciones del servidor. 591 pruebas app, 5 PWA, lint, tipos y build aprobados. |
| T6.2d3 | Regresión de generación local y cierre | HECHA  | 3446b8a | 1700 pruebas generales, 155 integraciones, 67 E2E y 3 comprobaciones de recursos aprobadas; 24 capturas y PDF revisados. CI y retoma actualizados.                        |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.
- pnpm e2e:sesion; pnpm e2e:sesion --capturas; pnpm e2e:tema --produccion.

## Vencimiento diario: cinco entregas de la sesión 48

T6.1d2 se divide antes de implementar por abarcar persistencia, servicio,
programación, worker e integración. Las nuevas pruebas integrales se concentran
en d2e; cada entrega ejecuta los controles y las pruebas pertinentes existentes.

| ID      | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                            |
| ------- | ------------------------------------------ | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.1d2a | Persistencia técnica y cola de vencimiento | HECHA  | 9ef3e30 | Migración repetida en ambas bases; tres integraciones y 364 pruebas API aprobadas. Privilegios, lint, tipos, detector y build en verde.                                          |
| T6.1d2b | Vencer cotizaciones dentro de su empresa   | HECHA  | 9be7d42 | Servicio RLS por lotes, vigencia inclusiva y auditoría automática. Diez integraciones y 364 pruebas API aprobadas; lint, tipos, detector y build verdes.                         |
| T6.1d2c | Despachar revisión diaria por empresa      | HECHA  | 2431d1b | Publicación y próxima medianoche atómicas; diez despachos concurrentes crean un trabajo. Seis integraciones, 364 pruebas API y controles verdes.                                 |
| T6.1d2d | Conectar el worker de vencimiento          | HECHA  | 555968b | Worker conectado sin HTTP; consumo real y cierre comprobados. Seis integraciones, 364 pruebas API y controles verdes. Sigue regresión dedicada.                                  |
| T6.1d2e | Pruebas integrales de vencimiento diario   | HECHA  | d9f5138 | 1711 pruebas generales y 183 integraciones pertinentes aprobadas, incluidas veinte específicas. Worker real, RLS, fechas, rollback y recuperación verificados; controles verdes. |

## Cotizaciones sin conexión: veinte entregas adicionales

Ampliación autorizada durante el cierre de las cinco entregas anteriores.
Se continúa T6.1e por partes pequeñas: contratos y API, datos y vistas,
integración y dos tareas específicas de regresión (e8 y n11).

| ID       | Tarea                                    | Estado | Commit  | Notas                                                                                                                                                                                                                                                                   |
| -------- | ---------------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.1e1   | Contrato de operaciones de borradores    | HECHA  | f4d653b | Operaciones estrictas de captura completa con UUID y base_version. 729 pruebas shared, lint, tipos y detector aprobados.                                                                                                                                                |
| T6.1e2   | Contrato de copia atómica de cotización  | HECHA  | d21af63 | Copia completa con integridad de referencias, partidas únicas y cálculos exactos; 741 pruebas shared, lint, tipos y detector aprobados.                                                                                                                                 |
| T6.1e3   | Identidad estable al guardar en la API   | HECHA  | 05947a6 | Identidad local validada en el servicio, folio oficial y REST sin ids elegibles. 375 pruebas API y regresión real de cotizaciones/folios aprobadas; controles verdes.                                                                                                   |
| T6.1e4   | Manejador sync para crear cotizaciones   | HECHA  | b107ad5 | Altas sync con UUID estable, folio oficial y repetición reautorizada. Dos integraciones, 375 pruebas API, lint, tipos, detector y build verdes.                                                                                                                         |
| T6.1e5   | Manejador sync para editar borradores    | HECHA  | a63b75e | Edición propia por versión con copia oficial en conflictos y bloqueo de enviadas. Trece integraciones, 375 pruebas API y controles verdes.                                                                                                                              |
| T6.1e6   | Descarga inicial de cotizaciones         | HECHA  | 68d5459 | Bootstrap atómico por alcance y ventana histórica, con compatibilidad local. 23 integraciones, 595 pruebas app, 375 API y controles/build verdes.                                                                                                                       |
| T6.1e7   | Descarga incremental de cotizaciones     | HECHA  | ff4417e | Pull completo, retiros sin datos personales y alcance firmado. Migración repetida en ambas bases; 31 integraciones, 375 pruebas API y controles verdes.                                                                                                                 |
| T6.1e8   | Regresión específica de sync en API      | HECHA  | a952db5 | 21 casos específicos; 199 integraciones y 1735 pruebas generales aprobadas. Roles, idempotencia, folios, rollback y conversiones verificados; controles y build verdes.                                                                                                 |
| T6.5n1   | Confirmar cotizaciones en la cola local  | HECHA  | 5cb3bb7 | Proyección decimal y adaptador de confirmación con propuestas encadenadas; 602 pruebas app, lint, tipos, detector y build verdes.                                                                                                                                       |
| T6.5n2   | Crear borradores persistentes            | HECHA  | ecbb09b | Captura y outbox atómicas, derechos persistidos y referencias comprobadas. Reapertura de IndexedDB verificada; 611 pruebas app y controles/build verdes.                                                                                                                |
| T6.5n3   | Editar borradores persistentes           | HECHA  | 764b64e | Edición por revisión local y operaciones encadenadas; concurrencia, rollback y confirmación atrasada verificados. 616 pruebas app y controles/build verdes.                                                                                                             |
| T6.5n4   | Aplicar descargas de cotizaciones        | HECHA  | ef9458d | Copias completas, estados no editables, retiro/restauración y adopción REST sin retrocesos. Propuestas conservadas; 620 pruebas app y controles/build verdes.                                                                                                           |
| T6.5n5   | Consultar cotizaciones locales           | HECHA  | daa7db1 | Lector reactivo paginado y detalle con identidad, alcance, cliente vigente y pendientes. Siete casos nuevos; 627 pruebas app, lint, tipos, detector y build verdes.                                                                                                     |
| T6.5n6   | Vistas de folio local y pendientes       | HECHA  | 2ec8bb8 | Folios locales y pendientes con texto en lista y detalle; seis capturas revisadas y axe sin violaciones graves. 627 pruebas app, lint, tipos, detector y build verdes.                                                                                                  |
| T6.5n7   | Conectar lista con datos locales         | HECHA  | d665688 | Lista conectada al lector local con filtros, cursores y pendientes; descarga real y corte de red verificados. Seis capturas revisadas y axe limpio; 627 pruebas app y controles/build verdes.                                                                           |
| T6.5n8   | Conectar detalle con datos locales       | HECHA  | 0d78a88 | Detalle reactivo local; acciones requieren copia oficial limpia y adoptan el estado confirmado. Envío real y corte de red verificados; seis capturas y axe limpios, 627 pruebas app y controles/build verdes.                                                           |
| T6.5n9   | Guardar desde el formulario sin conexión | HECHA  | 04cc677 | Formulario y selectores locales, revisión y cola atómicas; derechos restaurados solo para capturas. Guardado sin red y confirmación real verificados; seis capturas y axe, 629 pruebas app y controles/build verdes.                                                    |
| T6.2d4   | PDF de borrador persistente              | HECHA  | d830761 | PDF desde borrador persistido con empresa y permisos locales; reinicio PWA sin red y visor real comprobados. Aviso propio y sin notas internas; seis capturas/axe, 741 shared y 632 app, controles/build verdes.                                                        |
| T6.5n10  | Revisar rechazos y dependencias          | HECHA  | 53c567a | Partes a y b terminadas: lotes, reintentos, alcance de actividad automática, consulta CRM y enlace de revisión verificados.                                                                                                                                             |
| T6.5n10a | Acotar envíos y revalidar reintentos     | HECHA  | 37e0850 | Lotes de 200 KiB y capturas de 128 KiB UTF-8; comprobantes heredados recuperables y reintentos con derechos/referencias vigentes. 742 shared, 635 app y controles/build verdes.                                                                                         |
| T6.5n10b | Integrar revisión y alcance CRM          | HECHA  | 53c567a | Consulta CRM completa y actividad automática propia en REST, sync y local; conflicto real abre revisión. Trece integraciones de vencimiento, seis capturas/axe, 637 app y 375 API, controles/build verdes.                                                              |
| T6.5n11  | Regresión integral de borradores sin red | HECHA  | ca07c67 | Partes a y b terminadas: PWA sin red, reconexión, PDF, conversiones y recuperación del almacén; regresión general y documentación cerradas.                                                                                                                             |
| T6.5n11a | Regresión E2E de capturas persistentes   | HECHA  | 3eceae7 | Dieciséis E2E de cotización y seis vistas de sesión/PWA en verde; persistencia, PDF, reenvío y conversiones reales. Corregida carrera del detalle y reautenticación. Seis capturas/axe revisadas; 638 app y controles/build verdes.                                     |
| T6.5n11b | Regresión general y punto de retoma      | HECHA  | ca07c67 | 1779 pruebas generales, 134 integraciones, 74 E2E y tres comprobaciones de recursos aprobadas; seis vistas de sesión/PWA verificadas. Lint, tipos, detector y build verdes. Fallo de almacenamiento recuperable, seis capturas/axe revisadas, CI y retoma actualizados. |

Cierre de integración: lotes de 200 KiB, captura de 128 KiB y dependencias de
clientes/oportunidades confirmadas. La actividad automática propia se comprobó
por documento en REST, sync y lector local. Las veinte entregas están HECHAS;
T6.3i y T6.5o conservan los pendientes del producto sin alterar tareas terminadas.

## Sincronización de pedidos: entregas de la sesión 49

Desglose registrado antes de escribir código. Cada entrega tiene su ficha en
docs/TAREAS.md y un commit propio; i8 e i20 concentran las regresiones integrales.
Las acciones de confirmar, surtir, cancelar y convertir conservan sus servicios
transaccionales y requieren conexión y una copia oficial sin cambios pendientes.

| ID      | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------ | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.3i1  | Contrato de operaciones de borradores      | HECHA  | 96ad8e4 | Captura estricta de 128 KiB; 50 casos nuevos y 1829 pruebas generales aprobadas. Lint, tipos, detector y build verdes.                                                                                                                        |
| T6.3i2  | Contrato de copia atómica de pedido        | HECHA  | 40ab1dc | Copia coherente de cabecera/partidas/surtidos; 54 casos nuevos y 1883 pruebas generales aprobadas. Lint, tipos, detector y build verdes.                                                                                                      |
| T6.3i3  | Identidad estable al guardar en la API     | HECHA  | 620ce3a | UUID local validado, REST estricto y folio conservado; 16 integraciones y 375 pruebas API aprobadas; lint y tipos verdes.                                                                                                                     |
| T6.3i4  | Manejador sync para crear pedidos          | HECHA  | cee22a9 | Alta sync con UUID, folio e idempotencia; dos integraciones RLS y 375 pruebas API aprobadas; lint, tipos y build API verdes.                                                                                                                  |
| T6.3i5  | Manejador sync para editar borradores      | HECHA  | 3e4a7cc | Edición propia por versión con copia oficial en conflictos y estados protegidos; cinco integraciones y 375 pruebas API aprobadas; controles verdes.                                                                                           |
| T6.3i6  | Descarga inicial de pedidos                | HECHA  | 3da6c50 | Bootstrap atómico por alcance y ventana histórica, con compatibilidad local; nueve integraciones, 639 pruebas app y 375 API aprobadas; controles y build API verdes.                                                                          |
| T6.3i7  | Descarga incremental y retiros de pedidos  | HECHA  | f15a873 | Pull completo, retiros privados y alcance firmado; migración repetida en ambas bases; 30 integraciones y 375 pruebas API aprobadas; controles verdes.                                                                                         |
| T6.3i8  | Regresión específica de sync en API        | HECHA  | 382cb9c | 24 casos específicos y 55 integraciones conjuntas aprobados; 375 pruebas API, lint, tipos, detector y compilación completa verdes.                                                                                                            |
| T6.3i9  | Confirmar pedidos en la cola local         | HECHA  | eb3a86c | Proyección decimal y confirmación causal con propuestas conservadas; nueve casos nuevos, 648 pruebas app, lint, tipos y detector aprobados.                                                                                                   |
| T6.3i10 | Crear borradores persistentes de pedido    | HECHA  | 8466c67 | Alta local y outbox atómicos; referencias de cliente/dirección y reapertura verificadas; once casos nuevos, 659 pruebas app y controles verdes.                                                                                               |
| T6.3i11 | Editar borradores persistentes de pedido   | HECHA  | 2132b9a | Edición por revisión, operaciones encadenadas, confirmación atrasada y dirección efectiva verificadas; seis casos nuevos, 665 pruebas app y controles verdes.                                                                                 |
| T6.3i12 | Aplicar descargas y copias REST de pedidos | HECHA  | 8b058cf | Copias, estados oficiales, retiros y adopción REST sin retrocesos; cuatro casos nuevos y 669 pruebas app aprobadas; controles verdes.                                                                                                         |
| T6.3i13 | Consultar pedidos locales                  | HECHA  | fb14512 | Lector reactivo local con identidad, alcance, filtros y pendientes; nueve casos nuevos, 678 pruebas app y controles verdes.                                                                                                                   |
| T6.3i14 | Vistas de folio local y pendientes         | HECHA  | 7157211 | Folios locales y pendientes visibles; seis capturas revisadas, axe sin incidencias graves, 678 pruebas app y controles verdes. Verificar con node scripts/pedidos-pendientes-ui.e2e.mjs.                                                      |
| T6.3i15 | Conectar lista de pedidos a datos locales  | HECHA  | e92b905 | Lista local con filtros y cursores: 52 pedidos, corte de red y cero lecturas REST; tres E2E, seis capturas/axe y 678 pruebas app; controles y build verdes.                                                                                   |
| T6.3i16 | Conectar detalle y acciones de pedidos     | HECHA  | 937886c | Detalle local y adopción de acciones; recuperación de respuestas inciertas y surtido conservado al sincronizar. Quince E2E, seis capturas/axe, 679 pruebas app y controles/build verdes.                                                      |
| T6.3i17 | Guardar pedidos desde el formulario local  | HECHA  | 4f3a6c7 | Formulario, clientes y productos locales; reapertura PWA y rollback con campos conservados. Dieciocho E2E, seis capturas/axe, 679 pruebas app y controles/build verdes.                                                                       |
| T6.3i18 | PDF de pedido persistente                  | HECHA  | 48b84cd | PDF de copia persistida con aviso local y datos autorizados; seis E2E PWA, seis capturas/axe revisadas, 847 pruebas shared y 681 app; controles y build verdes.                                                                               |
| T6.3i19 | Revisar rechazos y dependencias de pedido  | HECHA  | e6b8ccf | Partes a y b terminadas. CRM admite copias completas y actividad automática propia; conflicto real conserva propuesta y abre revisión. Catorce integraciones, un E2E, seis capturas/axe, 691 pruebas app y 375 API; controles y build verdes. |
| T6.3i20 | Regresión integral de pedidos sin red      | HECHA  | 937ba0d | Partes a y b terminadas. README, decisiones y alcance de pedidos actualizados después de la regresión; T6.3 y T6.3i cerradas. Lint, tipos y detector verdes; notas de venta y pagos sin red conservan sus pendientes.                         |

## Ampliación de veinte tareas: vistas y API

Autorizada por el usuario después del lote T6.3i3-T6.3i17. El orden concreto
vive en docs/TAREAS.md: primero pedidos y WhatsApp, después API de notas y
persistencia local. Las pruebas integrales preceden al cierre de documentación.
Se conservan lint, tipos, pruebas tocadas, capturas y commit por entrega.
T6.3i18 permanece en la tabla anterior; i19 e i20 se cierran por sus partes.

| ID       | Tarea                                                       | Estado | Commit  | Notas                                                                                                                                                                                                                                                      |
| -------- | ----------------------------------------------------------- | ------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.3i19a | Reintentos de pedidos con derechos y dependencias vigentes. | HECHA  | 2f2b9d3 | Reintentos transitorios con autor, estado, alcance, captura y referencias vigentes; ocho casos nuevos y 689 pruebas app, lint, tipos y detector aprobados.                                                                                                 |
| T6.3i19b | Vista de revisión y enlaces del pedido en CRM.              | HECHA  | e6b8ccf | CRM admite copias completas y actividad automática propia; conflicto real conserva propuesta y abre revisión. Catorce integraciones, un E2E, seis capturas/axe, 691 pruebas app y 375 API; controles y build verdes.                                       |
| T6.3i20a | Tarea de pruebas integrales de pedidos persistentes.        | HECHA  | be2b63a | Regresión: 1937 pruebas generales, 66 integraciones y 50 E2E aprobados por suite; selector ambiguo corregido y suite de 14 E2E repetida en verde. Seis capturas/axe revisadas; lint, tipos, detector y build verdes; CI y comando sin red actualizados.    |
| T6.3i20b | Documentación y cierre de pedidos sin conexión.             | HECHA  | 937ba0d | README, decisiones y alcance de pedidos actualizados después de la regresión; T6.3 y T6.3i cerradas. Lint, tipos y detector verdes; notas de venta y pagos sin red conservan sus pendientes.                                                               |
| T6.5o1   | Preparar contacto autorizado de la cotización.              | HECHA  | 0e7d0c3 | Endpoint privado de preparación con versión, permisos, consentimiento y número vigente; no modifica estado ni envía mensajes. Seis integraciones, 851 pruebas shared y 375 API; lint, tipos, detector y build API verdes.                                  |
| T6.5o2   | Acción de WhatsApp en el detalle de cotización.             | HECHA  | 132d4b9 | Acción directa con mensaje, solicitud CRM persistida y apertura cancelada al cambiar sesión o navegar. Nueve casos nuevos, 700 pruebas app, un E2E y seis capturas/axe; controles y build verdes.                                                          |
| T6.5o3   | Tarea de pruebas de WhatsApp desde cotización.              | HECHA  | 8e911fb | Siete integraciones y cuatro E2E comprueban consentimiento vigente, número, versión, roles, plan, salida y red sin contactar personas. Seis capturas/axe revisadas, 700 pruebas app y controles verdes; CI y comando específico actualizados.              |
| T6.5o4   | Documentación y cierre de la acción de WhatsApp.            | HECHA  | 69108f0 | Uso, endpoint privado, consentimiento y evidencia CRM documentados después de o3. T6.5 y T6.5o cerradas; lint, tipos y detector verdes. Sigue la API sync de borradores de notas.                                                                          |
| T6.4i1   | Contrato de operaciones de borrador de nota de venta.       | HECHA  | 4c93859 | Contrato estricto de captura completa con UUID y base_version, límite UTF-8 de 128 KiB y campos de emisión/cobro/costos prohibidos. Cincuenta y ocho casos nuevos, 909 pruebas shared, lint, tipos y detector aprobados.                                   |
| T6.4i2   | Contrato de copia atómica de nota de venta.                 | HECHA  | 215d746 | Copia completa sin costos con referencias únicas, totales, emisión, cancelación y cobro coherentes; cincuenta y nueve casos nuevos, 968 pruebas shared, lint, tipos y detector aprobados.                                                                  |
| T6.4i3   | Identidad local estable en el servicio de notas.            | HECHA  | 1d690ca | UUID local validado con folio oficial y contrato REST intacto; 23 integraciones, 375 pruebas API, lint, tipos, detector y build API verdes.                                                                                                                |
| T6.4i4   | Alta de borrador de nota mediante sync.                     | HECHA  | 6132272 | Alta sync con UUID y folio únicos, repetición reautorizada y copia sin costos; dos integraciones y 375 pruebas API, lint, tipos, detector y build verdes.                                                                                                  |
| T6.4i5   | Edición de borrador de nota mediante sync.                  | HECHA  | 32cac8c | Edición propia por versión y copia de conflicto sin costos; conversiones solo cambian cabecera. Seis integraciones sync, 23 REST/orígenes, 968 shared y 375 API; controles verdes.                                                                         |
| T6.4i6   | Descarga inicial atómica de notas.                          | HECHA  | 78355f6 | Bootstrap atómico con saldo, alcance y ventana histórica; caja y contador autorizados sin costos. Once integraciones, 701 pruebas app y 375 API; controles y build API verdes.                                                                             |
| T6.4i7   | Descarga incremental y retiros de notas.                    | HECHA  | 8b44411 | Pull agrega partidas y saldos, retira sin datos personales e invalida cursores al reasignar. Migración repetida en ambas bases; 16 integraciones, 375 pruebas API y controles/build verdes.                                                                |
| T6.4i8   | Tarea de pruebas de la API sync de notas.                   | HECHA  | 1ddf037 | Regresión específica: 98 integraciones de ventas y 2079 pruebas generales aprobadas; autoría, permisos, folios concurrentes, rollback, origen y costos verificados. Comando sync registrado; controles/build verdes.                                       |
| T6.6s1   | Proyección y confirmación de notas en la cola local.        | HECHA  | c95be1c | Proyección decimal y confirmación causal sin costos; las copias emitidas prevalecen y el origen conserva sus partidas. Once casos nuevos, 712 pruebas app, lint, tipos y detector aprobados.                                                               |
| T6.6s2   | Crear borrador persistente de nota.                         | HECHA  | d11ee2c | Alta local y outbox atómicos, con cliente y almacén vigentes y referencia mínima de Caja; reapertura, rollback y dependencia de cliente verificados. Doce casos nuevos, 724 pruebas app y controles verdes.                                                |
| T6.6s3   | Editar borrador persistente de nota.                        | HECHA  | 7dbc3a0 | Edición por revisión, autor, alcance y estado; origen y almacén preservados, concurrencia y confirmaciones atrasadas sin sobrescrituras. Catorce casos nuevos, 2116 pruebas generales y build completos aprobados; documentación posterior a la regresión. |

## Continuación pendiente: vistas persistentes de notas

Fuera de las veinte entregas terminadas. Fichas y Hecho cuando en docs/TAREAS.md.

| ID      | Tarea                                         | Estado | Commit  | Notas                                                                                                                                                                                                                                                             |
| ------- | --------------------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.6s4  | Lector local y adopción REST de notas         | HECHA  | 32c5539 | Lector reactivo con identidad, alcance, ficha mínima de Caja, filtros y saldos sin costos; doce casos nuevos y 753 pruebas app, lint, tipos y detector aprobados.                                                                                                 |
| T6.6s5  | Lista de notas conectada a datos locales      | HECHA  | 19ad622 | Lista local con 52 notas, paginación/filtros sin red y cero lecturas REST; Caja y Contador comprobados. Tres E2E, seis capturas revisadas, axe limpio, 753 pruebas app y controles/build verdes.                                                                  |
| T6.6s6  | Detalle local y acciones en línea             | HECHA  | f61ae8d | Adopción ligada a usuario, empresa, membresía y sesión; respuestas tardías y rollback comprobados. Seis casos nuevos, 760 pruebas app y cinco E2E de respuestas perdidas/conversiones verdes; lint, tipos, detector y build aprobados.                            |
| T6.6s7  | Formulario y selectores locales de notas      | HECHA  | 72430e7 | Reinicio PWA en ambos temas conserva identidad, captura y edición; reconexión sin duplicados. Fallo de espacio prueba rollback y campos conservados. Tres E2E, seis capturas/axe, 763 pruebas app y controles aprobados.                                          |
| T6.6s8  | PDF de nota persistida                        | HECHA  | d638324 | Visor y recursos PDF preparados con confirmación visible; reinicio sin red imprime borrador y emisión sin recaptura. Revisión local invalida PDF obsoleto. Seis E2E/capturas revisadas, axe, 767 pruebas app y controles/build verdes.                            |
| T6.6s9  | Revisión, reintentos y enlaces CRM            | HECHA  | 8c7da66 | Ficha del cliente y actividades automáticas admiten notas completas con alcance; conflicto conserva propuesta y enlaza revisión. 785 pruebas app, 375 API, una integración nueva y 26 CRM, E2E, seis capturas/axe y controles/build verdes.                       |
| T6.6s10 | Pruebas integrales de notas persistentes      | HECHA  | 7d40713 | Regresión aprobada: 2166 pruebas generales, 98 integraciones, 45 E2E de ventas y tres de cierre. Seis capturas finales revisadas y axe limpio; lint, tipos, detector y build verdes. CI usa el lote compilado de notas persistentes.                              |
| T6.6s11 | Documentación y cierre de vistas persistentes | HECHA  | f3382d9 | Lote de quince cerrado tras s10a/s10b: README, decisiones y retoma actualizados; 2166 pruebas generales, 98 integraciones y 63 E2E por suites aprobadas. Sigue T7.1 y el desglose de otras quince entregas ya autorizado. Emisión y pagos sin red conservan T7.6. |

## Lote de quince: vistas persistentes de notas

Desglose registrado antes de escribir código. Una entrega a la vez; pruebas
específicas antes del cierre documental. Fichas completas en docs/TAREAS.md.

| ID       | Tarea                                                 | Estado | Commit  | Notas                                                                                                                                                                                                                                                             |
| -------- | ----------------------------------------------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T6.6s4a  | Adoptar copias REST y descargas de notas              | HECHA  | a32f2dd | Adopción REST sin avanzar cursor ni retroceder copias; retiros con marca, emisión y cancelación oficiales conservan propuestas. Tres casos nuevos, 741 pruebas app, lint, tipos y detector aprobados.                                                             |
| T6.6s4b  | Consulta reactiva local de notas                      | HECHA  | 32c5539 | Lector reactivo con identidad, alcance, ficha mínima de Caja, filtros y saldos sin costos; doce casos nuevos y 753 pruebas app, lint, tipos y detector aprobados.                                                                                                 |
| T6.6s5a  | Folio local y pendientes en vistas de notas           | HECHA  | 5cd651d | Folio local y pendientes visibles en lista/detalle; seis capturas revisadas y axe sin incidencias graves. 753 pruebas app, lint, tipos, detector y compilación de desarrollo aprobados.                                                                           |
| T6.6s5b  | Conectar lista a datos locales                        | HECHA  | 19ad622 | Lista local con 52 notas, paginación/filtros sin red y cero lecturas REST; Caja y Contador comprobados. Tres E2E, seis capturas revisadas, axe limpio, 753 pruebas app y controles/build verdes.                                                                  |
| T6.6s6a  | Conectar detalle y acciones a la copia local          | HECHA  | a5448a0 | Detalle local y respuestas oficiales adoptadas antes de navegar; motivo conservado y bloqueo circular de descarga/emisión corregido. 49 integraciones, 15 E2E, 754 pruebas app y 375 API; seis capturas, axe y controles verdes.                                  |
| T6.6s6b  | Recuperar respuestas inciertas y conversiones         | HECHA  | f61ae8d | Adopción ligada a usuario, empresa, membresía y sesión; respuestas tardías y rollback comprobados. Seis casos nuevos, 760 pruebas app y cinco E2E de respuestas perdidas/conversiones verdes; lint, tipos, detector y build aprobados.                            |
| T6.6s7a  | Conectar formulario y selectores locales              | HECHA  | aa32816 | Formulario y selectores usan IndexedDB/outbox con revisión local, captura restaurada y permisos de Caja. Dos E2E locales y 15 de regresión, 763 pruebas app y controles verdes; seis capturas revisadas y axe aprobado.                                           |
| T6.6s7b  | Captura tras reinicio PWA y errores de almacenamiento | HECHA  | 72430e7 | Reinicio PWA en ambos temas conserva identidad, captura y edición; reconexión sin duplicados. Fallo de espacio prueba rollback y campos conservados. Tres E2E, seis capturas/axe, 763 pruebas app y controles aprobados.                                          |
| T6.6s8a  | Generar PDF desde nota persistida                     | HECHA  | 7e0ceeb | PDF local proyecta folio, estado, abonos y saldo sin costos ni notas internas; revalida empresa, cliente, capacidad y pendientes. 982 pruebas shared, 767 app, dos integraciones PDF y controles verdes.                                                          |
| T6.6s8b  | Integrar PDF local en PWA                             | HECHA  | d638324 | Visor y recursos PDF preparados con confirmación visible; reinicio sin red imprime borrador y emisión sin recaptura. Revisión local invalida PDF obsoleto. Seis E2E/capturas revisadas, axe, 767 pruebas app y controles/build verdes.                            |
| T6.6s9a  | Revalidar reintentos de notas                         | HECHA  | 50d4d74 | Reintento valida sobre, captura UTF-8, autor, almacén, cliente, origen y derechos sin alterar propuesta ni identidad. Dieciséis casos nuevos; 783 pruebas app, lint, tipos y detector aprobados.                                                                  |
| T6.6s9b  | Integrar revisión de notas y vínculos CRM             | HECHA  | 8c7da66 | Ficha del cliente y actividades automáticas admiten notas completas con alcance; conflicto conserva propuesta y enlaza revisión. 785 pruebas app, 375 API, una integración nueva y 26 CRM, E2E, seis capturas/axe y controles/build verdes.                       |
| T6.6s10a | Pruebas integrales de notas persistentes              | HECHA  | 4a40603 | Lote integral de 18 E2E aprobado con API real: persistencia, respuesta perdida tras reinicio, duplicados, roles, PDF y fallos. Acceso denegado disponible sin red. 785 pruebas app, 24 scripts y controles/build verdes; comandos agrupados.                      |
| T6.6s10b | Regresión general y controles de entrega              | HECHA  | 7d40713 | Regresión aprobada: 2166 pruebas generales, 98 integraciones, 45 E2E de ventas y tres de cierre. Seis capturas finales revisadas y axe limpio; lint, tipos, detector y build verdes. CI usa el lote compilado de notas persistentes.                              |
| T6.6s11  | Documentar y cerrar vistas persistentes               | HECHA  | f3382d9 | Lote de quince cerrado tras s10a/s10b: README, decisiones y retoma actualizados; 2166 pruebas generales, 98 integraciones y 63 E2E por suites aprobadas. Sigue T7.1 y el desglose de otras quince entregas ya autorizado. Emisión y pagos sin red conservan T7.6. |

## Lote de quince: pagos y vistas de cobranza

Desglose registrado antes de escribir código. T7.1m/n preceden a documentación.

| ID     | Tarea                                      | Estado | Commit  | Notas                                                                                                                                                                                                                                                                                                                                                       |
| ------ | ------------------------------------------ | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T7.1a  | Reglas exactas de aplicación y saldos      | HECHA  | f6d179f | Reglas de abonos y saldos exactos con sugerencia por antigüedad, saldo a favor y límites NUMERIC. Veintiún casos nuevos, 1003 pruebas compartidas, lint, tipos y detector aprobados.                                                                                                                                                                        |
| T7.1b  | Contratos REST de pagos y cobranza         | HECHA  | fe1dbe4 | Contratos públicos estrictos de pago, cancelación, detalle, cuenta, resumen y vencidas; sin identidad elegida ni claves internas. Dieciséis casos nuevos, 1019 pruebas compartidas, lint, tipos y detector aprobados.                                                                                                                                       |
| T7.1c  | Persistencia de pagos y aplicaciones       | HECHA  | bafae64 | Pago y aplicaciones con RLS forzado, llaves compuestas, idempotencia, historia protegida y verificaciones diferidas. Migración y repetición en ambas bases, seis integraciones, 375 pruebas API, Prisma y controles/build aprobados.                                                                                                                        |
| T7.1d  | Consulta autorizada de pagos               | HECHA  | f9680ea | Consulta privada con cursor, filtros, catálogo de métodos y ficha mínima de Caja; seis integraciones de roles, alcance, RLS y OpenAPI, 1019 pruebas shared y 375 API aprobadas junto con lint, tipos y detector.                                                                                                                                            |
| T7.1e  | Registrar pago transaccional               | HECHA  | 889ee0e | Registro REST atómico con idempotencia, aplicaciones y saldo a favor conservado al emitir o cancelar notas. Cuatro integraciones de cobro y concurrencia, 16 de notas y 375 pruebas API; lint, tipos, detector y build aprobados.                                                                                                                           |
| T7.1f  | Cancelar pago y revertir saldos            | HECHA  | 8206f9e | Cancelación con versión, motivo y permiso; conserva aplicaciones históricas, restaura saldos y permite cancelar la nota después. Tres integraciones, 1019 pruebas shared y 375 API; controles y build verdes.                                                                                                                                               |
| T7.1g  | Estado de cuenta JSON                      | HECHA  | a986dd1 | Estado de cuenta privado y paginado; saldo vigente independiente del periodo, alcance explícito y sin costos. Tres integraciones, 1019 pruebas shared, 375 API y controles/build aprobados. Los importes propios se calculan sobre el alcance autorizado.                                                                                                   |
| T7.1h  | Resumen de cobranza y vencidas             | HECHA  | 1eec408 | Resumen y vencidas con zona horaria de empresa, agregados exactos, cursor y alcance; bloqueo de lectura consistente con escrituras de dinero. Tres integraciones, 1019 pruebas shared y 375 API; controles/build aprobados.                                                                                                                                 |
| T7.1i  | PDF privado de estado de cuenta            | HECHA  | 207ee52 | PDF privado completo por periodo, hasta 2000 filas por tipo, con auditoría, alcance y saldos exactos; dos integraciones, tres casos nuevos y 1022 pruebas shared, 375 API y controles/build aprobados.                                                                                                                                                      |
| T7.1j  | Vistas de lista y detalle de pagos         | HECHA  | b99795a | Lista y detalle REST con filtros, cursor, tabla ordenable, historial y cancelación confirmada. Tres E2E reales de Dueño, Caja y Contador; seis capturas y detalle revisados, axe limpio, 785 pruebas app y controles/build aprobados.                                                                                                                       |
| T7.1k  | Vista para registrar pago                  | HECHA  | 8d390f7 | Formulario en línea con catálogo, sugerencia por antigüedad y saldo a favor; intento en IndexedDB antes de enviar, recuperación tras respuesta perdida y recarga sin duplicados. Cuatro E2E, cuatro casos de persistencia, seis capturas/axe, 789 pruebas app y controles/build aprobados.                                                                  |
| T7.1l  | Vistas de cobranza y estado de cuenta      | HECHA  | 7ae0b17 | Resumen, vencidas, cuenta paginada, filtros y visor PDF con permisos; regreso a vistas Ionic refresca saldos y limpia capturas confirmadas. Diez E2E, capturas revisadas y axe limpio; 1023 pruebas shared, 789 app y controles/build aprobados. Se divide el cierre con T7.1l2 para reforzar correcciones de intentos antes de m.                          |
| T7.1l2 | Proteger correcciones de intentos de cobro | HECHA  | 0ea32bf | Comprobación privada por cabecera y corrección con la misma clave; respuesta perdida más bloqueo y cambio de monto recuperan un solo recibo. Dos integraciones, cinco E2E, seis capturas/axe, 790 pruebas app, 375 API y controles/build aprobados.                                                                                                         |
| T7.1m  | Pruebas integrales de pagos en API         | HECHA  | a7a2ae0 | Lote de 34 integraciones PostgreSQL aprobado: tres notas y dos pagos, cancelaciones históricas, saldo a favor, concurrencia, rollback de auditoría/folios, fuga entre empresas y agregados mayores que una fila. 375 pruebas API, lint, tipos y detector verdes; comandos agrupados añadidos.                                                               |
| T7.1n  | Pruebas de vistas y regresión general      | HECHA  | b2469d2 | Regresión final aprobada: 2213 pruebas generales, 1139 integraciones PostgreSQL y 45 E2E (18 PWA, 12 cobranza, 15 ventas). Cobro y cancelación refrescan clientes/notas locales; captura nueva y descarte verificados. Seis capturas revisadas, axe limpio; lint, tipos, detector y build verdes. CI incorpora cobros y conserva la batería con 45 minutos. |
| T7.1o  | Documentar pagos y punto de retoma         | HECHA  | 6bea109 | Cierre posterior a m/n: README, modelo, decisiones, contratos y retoma actualizados. Ambos bloques de quince terminados, más refuerzo l2. Verificación final: 2213 generales, 1139 integraciones y 45 E2E; controles documentales y 24 pruebas de scripts aprobados. Sigue T7.1p; q y T7.6 permanecen pendientes.                                           |

| Continuación | Estado | Falta                                                                 |
| ------------ | ------ | --------------------------------------------------------------------- |
| T7.1p        | HECHA  | Verificador cerrado en p1-p5, con evidencia RLS y regresión aprobada. |
| T7.1q        | HECHA  | Terminada mediante q1-q5 y q6a-f; ver 2d16141.                        |

## Punto de retoma de la PWA publicada (2026-12-02)

- T9.8d HECHA. Se declaró el enlace `ASSETS` del Worker de Cloudflare. Se reprodujo el HTTP 500 antes del cambio y Chromium confirmó HTTP 200 para `/acceso`, `/inicio`, `/acceso/olvide-password` y `/acceso/restablecer` en Wrangler local con el cambio. El commit se localiza con `git log -1 --grep=T9.8d`. Queda pendiente publicar el Worker y repetir `node scripts/verificar-rutas-pwa.mjs https://app.y-labs.site`.
- T9.8e HECHA. Se retiró el bloqueo de recuperación por entorno. La API usa el SMTP configurado y el adaptador de correo local sigue restringido a desarrollo. Pasaron 16 integraciones en `nucleo_test`, cuatro pruebas del adaptador de correo y un recorrido de Chromium con una cuenta sintética. Se verificaron la solicitud HTTP 202, el cambio HTTP 200 y el rechazo HTTP 400 al reutilizar el enlace. El commit se localiza con `git log -1 --grep=T9.8e`. Tras publicar la API, queda por comprobar la recepción con el SMTP del despliegue y la apertura del enlace en el dominio público.
