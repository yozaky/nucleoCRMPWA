# Mejora visual y de accesibilidad de Núcleo

Análisis: 22 nov 2026. Base: `d87e6d2`, rama `main`.
Estado: fase 2 aprobada el 22 nov 2026; implementación en curso.

## Alcance

El adjunto es la especificación de la propuesta. Esta entrega analiza y documenta;
la petición adicional incorpora referencias visuales, diagnóstico de compra de
planes y calendario de tareas en el dashboard.

- Conservar todas las rutas: sin alias, redirecciones ni cambios en `negocio.routes.ts`.
- Implementación posterior en `apps/app`, pruebas y documentación; sin modificar
  API, Zod, base de datos, permisos, claves de Dexie ni motor de sincronización.
- Sin dependencias nuevas. Mantener Ionic, Ionicons, tokens, claro/oscuro y offline.
- Diagnosticar planes; no implementar compras ni pasarela sin autorización.
- Rediseño de acceso opcional al final, sujeto a aprobación específica.

Se corrigió el borrador anterior: se retiraron renombrado de URLs, cambios en
PDF/API, anuncios de cada envío y combinación de `role="alert"` con
`aria-live="polite"`. No se deducen permisos por nombre de rol ni se considera
que una prueba unitaria verifique TalkBack.

## Dirección visual

Se revisaron ambas imágenes y fotogramas a los segundos 4 y 18 del video
`musemindagency_pindown.io_1795405814.mp4`. Fotogramas de trabajo en
`tmp/ux-referencias/`, ignorado por Git; originales conservados fuera del repositorio.

| Referencia                                                 | Aplicación propuesta                                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Intelly, primera imagen                                    | Calendario lateral y agenda del día, jerarquía entre cifras y pendientes.                 |
| Finexy, segunda imagen, señalada como similar a Cloudflare | Menú lateral legible, indicadores alineados, tabla amplia y acción principal reconocible. |
| Video de Krafts                                            | Separación entre indicadores, gráfica y registros; columnas numéricas consistentes.       |

Actualización autorizada el 23 nov 2026: adoptar esa organización con la identidad
de Núcleo, superficies sólidas, varios acentos coordinados y fondos suaves para
indicadores y categorías. Se permiten controles de 8 a 12 px y paneles de 12 a
24 px, píldoras funcionales, sombras sutiles y motivos visuales discretos según
AGENTS.md actualizado. Los valores anteriores de 6/8 px y el límite de un acento
dejan de ser restricciones para las tareas pendientes; las entregas anteriores
permanecen como registro histórico. Mantener gráficas comerciales existentes,
texto legible, contraste AA, teclado, foco y áreas táctiles; evitar degradados,
ruido visual y datos inventados.
Calendario a la derecha del resumen en computadora y agenda debajo en móvil.
No incorporar imágenes de terceros como recursos de la aplicación.

Ajuste solicitado el 23 nov 2026: lateral compacto de 72 px, solo iconos, con
nombre al pasar el mouse o enfocar con teclado. Etiqueta flotante de alto
contraste, persistente al apuntarla y descartable con Escape. La referencia
nueva orienta esta presentación; los nombres accesibles y las restricciones se
conservan.

## Inventario por pantalla

Archivos relativos a `apps/app/src/app/`. Las rutas solo localizan pantallas.
En cada subtarea se revisarán también sus componentes compartidos y pruebas.

| Pantalla                         | Archivos principales                                                                                                                                                                  | Contenido y cambio previsto                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Inicio `/inicio`                 | `features/panel/inicio.page.ts`, `inicio.css`                                                                                                                                         | Inicio, Registrar, Tu trabajo, Ver panel del negocio; simplificar superficies y enlazar Resumen.                           |
| Resumen `/panel`                 | `features/panel/panel.page.ts`, `panel.css`, `indicadores-panel.component.ts`, `indicadores-panel.css`, `ventas-panel.component.ts`                                                   | Panel del negocio, Sincronizar, Seguimiento; conservar definiciones y copias guardadas, integrar calendario autorizado.    |
| Posibles ventas `/oportunidades` | `features/crm/oportunidades.page.ts`, `.html`, `crm-ui.css`                                                                                                                           | Título, monto, etapa, motivo de pérdida; explicación visible, rótulos sencillos.                                           |
| Tareas `/tareas`                 | `features/crm/tareas.page.ts`, `.html`                                                                                                                                                | Título, prioridad, vencimiento, recordatorio, filtros y completar; explicar diferencia entre recordar y vencer.            |
| Clientes `/clientes`             | `features/crm/clientes.page.ts`, `.html`, `clientes.page.css`                                                                                                                         | Búsqueda, filtros, saldo y vacío; tabla/lista exclusiva según ancho.                                                       |
| Ficha `/clientes/:id`            | `features/crm/cliente-detalle.page.ts`, `.html`                                                                                                                                       | Resumen y seguimiento; vocabulario de cobros y errores accionables.                                                        |
| Captura de cliente               | `features/crm/cliente-formulario.page.ts`, `.html`, `shared/campo-telefono.component.ts`                                                                                              | Tipo, nombre, razón social, correo, teléfono, etapa y crédito; conservar etiquetas y validación existentes, añadir ayudas. |
| Ventas `/ventas`                 | `features/ventas/ventas.page.ts`                                                                                                                                                      | Cotizaciones, Pedidos, Notas de venta; navegación contextual sin cambiar enlaces.                                          |
| Listas de ventas                 | `features/ventas/cotizaciones.page.ts`, `pedidos.page.ts`, `notas-venta.page.ts`                                                                                                      | Búsqueda, filtros y estados compartidos; segmentos y representación exclusiva.                                             |
| Capturas de ventas               | `features/ventas/cotizacion-formulario.page.ts`, `.html`, `pedido-formulario.page.ts`, `.html`, `nota-venta-formulario.page.ts`, `.html`, `cotizacion-partidas.component.ts`, `.html` | Cliente, productos, cantidad, precio, descuento e IVA; adoptar campo sin duplicar controles ni modificar cálculos.         |
| Detalles de ventas               | `features/ventas/cotizacion.page.ts`, `pedido.page.ts`, `nota-venta.page.ts`                                                                                                          | Estados, conversiones, cancelación y PDF; revisar rótulos/foco conservando flujos.                                         |
| Cobros `/cobranza`               | `features/cobranza/cobranza.page.ts`                                                                                                                                                  | Cobranza, saldos, vencidas y búsqueda; renombrar rótulo conservando importes y permisos.                                   |
| Cobros de hoy                    | `features/cobranza/cobros-hoy.page.ts`                                                                                                                                                | Búsqueda y seguimiento; conservar confirmación del envío por WhatsApp.                                                     |
| Historial de cobros              | `features/cobranza/pagos.page.ts`                                                                                                                                                     | Pagos, filtros y recibos; rótulos para el negocio.                                                                         |
| Captura/detalle de cobro         | `features/cobranza/pago-formulario.page.ts`, `pago.page.ts`                                                                                                                           | Cliente, monto, fecha, método, referencia y abonos; ayuda y verbo específico al cancelar.                                  |
| Estado de cuenta                 | `features/cobranza/estado-cuenta.page.ts`                                                                                                                                             | Periodo, notas y pagos; PDF del cliente conserva Pagos.                                                                    |
| Productos                        | `features/productos/productos.page.ts`, `.html`, `producto-formulario.page.ts`, `.html`                                                                                               | Búsqueda, precios, costo, IVA, existencias e imagen; respetar ocultamiento de costos.                                      |
| Categorías                       | `features/productos/categorias.page.ts`, `.html`                                                                                                                                      | Nombre, vacío y confirmación específica.                                                                                   |
| Inventario                       | `features/inventario/existencias.page.ts`, `.html`, `inventario.css`                                                                                                                  | Búsqueda, cantidades y mínimos; alertas textuales y tabla/lista exclusiva.                                                 |
| Movimiento/kardex                | `features/inventario/movimiento-formulario.page.ts`, `.html`, `kardex.page.ts`, `.html`                                                                                               | Tipo, producto, cantidad, motivo y filtros; explicar ajustes sin modificar libro mayor.                                    |
| Importar                         | `features/importaciones/importaciones.page.ts`, `.html`, `.css`                                                                                                                       | Archivo, mapeo y pasos; etiquetas y ayuda de formato, errores recuperables.                                                |
| Notificaciones                   | `features/notificaciones/notificaciones.page.ts`                                                                                                                                      | Lectura y prueba de avisos; solo textos locales.                                                                           |
| Más                              | `features/mas/mas.page.ts`, `core/destinos.ts`                                                                                                                                        | Destinos agrupados; Ajustes y guardado siempre alcanzables.                                                                |
| Estado de guardado               | `features/sync/sync.page.ts`, `revision.component.ts`, `core/estado-sync.service.ts`, `shared/franja-red.component.ts`                                                                | Cuatro rótulos desde cola existente; conservar acciones de revisión y reintento.                                           |
| Ajustes                          | `features/ajustes/ajustes.page.ts`, `ajustes.css`                                                                                                                                     | Tema, texto y administración; conservar Sistema/Claro/Oscuro, explicar acceso a planes.                                    |
| Ajustes de cobros                | `features/ajustes/configuracion-cobranza.page.ts`                                                                                                                                     | Hora, días y zona; ayudas con ejemplos sin cambiar programación.                                                           |
| Equipo                           | `features/ajustes/equipo.page.ts`, `administracion.css`                                                                                                                               | Correo, rol, alcance y permisos configurables; no ampliar autorización.                                                    |
| Plan y uso                       | `features/ajustes/plan.page.ts`, `administracion.css`                                                                                                                                 | Suscripción, límites, capacidades y vigencia; diagnóstico abajo.                                                           |
| Historial de movimientos         | `features/ajustes/bitacora.page.ts`                                                                                                                                                   | Bitácora y filtros; renombrado visual.                                                                                     |
| Acceso                           | `features/acceso/*page.ts`, `acceso-marco.css`                                                                                                                                        | Controles principales etiquetados; estética con degradados y blur, T2d opcional.                                           |

## Hallazgos de accesibilidad y estilos

Auditoría estática: no certifica comportamiento en navegador. No se ejecutaron
Playwright, axe ni TalkBack para declarar resultados visuales de una implementación
que todavía no existe.

- `core/layout.component.css:33`, `:315` y `:333`: blur en elementos estructurales.
  Sombras en barra inferior (165), lateral (335) y selector de tema (494).
  Menú con mínimo de 40 px (432) y selector de tema 36 px (476): comprobar área
  efectiva y llevarla a 44 px. Lateral actual desde 992 px (274).
- Tokens ya definen radios de 6/8 px. Persisten valores literales 7/10/12 px;
  consolidarlos sin crear tokens duplicados. Etiquetas pueden conservar su radio especial.
- Apariciones de `box-shadow`: 7 en `global.css`, 4 en layout, 4 en
  `administracion.css`, 1 en `ajustes.css`, 2 en `crm-ui.css` y 2 en
  `indicadores-panel.css`. Clasificar selectores: una aparición no implica defecto.
  Conservar capas flotantes y reemplazar selección por borde cuando corresponda.
- `acceso-marco.css` contiene degradados, filtros y resplandores; no modificar
  acceso como efecto secundario de tareas iniciales.
- `cliente-formulario.page.html:98` ya explica importes y `:109` crédito.
  `cotizacion-partidas.component.html` etiqueta cantidad/precio/IVA/descuento;
  `pago-formulario.page.ts:183` enlaza etiqueta de abono al folio. No hay base
  para afirmar que todos los formularios carecen de etiquetas.
- Tareas ya tiene etiquetas superiores; hace falta ayuda uniforme sobre fechas.
  Revisar validación al salir y relación de errores con cada control efectivo.
- `shared/vacio.component.ts` centra todos los vacíos; revisar alineación en su
  contexto, conservar una frase y una acción. Mantener esqueletos y errores específicos.
- Clientes contiene lista y tabla en su plantilla. El objetivo es no instanciar
  ambas representaciones, también en ventas, cobros, inventario e historial.
- Foco, contraste efectivo, tabulación y ARIA del Shadow DOM de Ionic requieren
  navegador. Un rastreo de atributos no prueba que un campo carezca de etiqueta.

Medir contraste de controles sobre `--nu-bg`, `--nu-surface` y `--nu-surface-2`,
no solo sobre blanco/negro. Bordes actuales: claro `#8a867e`, oscuro `#737b74`.
Separar bordes suaves estructurales de bordes de controles (3:1). Registrar cálculo
de luminancia WCAG; verificar textos a 4.5:1 y foco visible de 2 px.

Cálculo ejecutado sobre esos tokens, en orden fondo/superficie/superficie secundaria:
claro **3.33/3.63/3.10:1**; oscuro **4.17/3.81/3.38:1**. Los seis pares de
borde base superan 3:1. Esto no valida mezclas/transparencias ni estados efectivos
de controles; esas variantes requieren revisión durante la implementación.

## T10: diagnóstico de planes

**Causa principal (b): el flujo de compra no está implementado.** La vista consulta
el plan actual; no hay botón de compra que espere una clave de pasarela.

| Archivo y línea                                                            | Evidencia                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/ajustes/plan.page.ts:218`                                        | Indica contactar a administración para cambiar de plan; plantilla sin checkout.                                                                                                                                                                      |
| `features/ajustes/plan.page.ts:275`, `:278`                                | Consulta `GET /empresa/suscripcion` con sesión, conexión y `plan.administrar`.                                                                                                                                                                       |
| `features/ajustes/ajustes.routes.ts:70`                                    | Guarda `canMatch` por `plan.administrar`. No cambiarla para mostrar una explicación.                                                                                                                                                                 |
| `features/ajustes/ajustes.page.ts:81`, `features/panel/inicio.page.ts:270` | Los enlaces al plan se ocultan por permiso. Es una condición adicional de visibilidad de la sección, no la causa de que falte comprar al dueño.                                                                                                      |
| `apps/api/src/planes/suscripcion.controller.ts:13`, `:17`                  | Endpoint autenticado de consulta de suscripción.                                                                                                                                                                                                     |
| `apps/api/src/admin/admin.controller.ts:16`                                | Existe `POST /api/v1/admin/cambiar-plan`; cambia plan, no cobra dinero.                                                                                                                                                                              |
| `apps/api/src/admin/admin.guard.ts:41`, `:57`                              | Exige permiso y rol con `es_sistema=true`, `empresa_id=null`. No asumir que esto identifica un administrador comercial exclusivo: `scripts/db-seed.mjs:55` marca roles fijos como de sistema. Revisar separación en seguridad antes de autoservicio. |
| `package.json:23`, `scripts/admin-cambiar-plan.mjs:29`                     | Existe `pnpm admin:cambiar-plan <empresa_id                                                                                                                                                                                                          | nombre> <gratis | inicio | negocio | crece> [motivo] [--dev | --test]`. Valida bases locales; no usar como herramienta de producción sin adaptación. |

No se ejecutó cambio de plan ni se consultaron datos de una cuenta real. No hay
evidencia de un error de datos ni feature flag de checkout en `PlanPage`.

| Opción                                | Esfuerzo orientativo                                          | Costo/dependencias                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Cambio manual con mecanismo existente | Bajo; endpoint y CLI local ya existen                         | Sin proveedor adicional; administración humana y verificación de quién administra. Apropiado para pruebas del MVP.                        |
| Solicitud por WhatsApp/correo         | Bajo para enlace; medio con historial                         | Puede usar enlace directo sin API de WhatsApp; falta contacto oficial y proceso de atención. No simular envío ni activar automáticamente. |
| Pasarela de pago                      | Alto: backend, webhooks, renovaciones, idempotencia y pruebas | Cuenta, credenciales y comisiones por cotizar. No se eligió proveedor ni verificaron tarifas; requiere decisión de negocio y aprobación.  |

Decisión para el MVP: conservar el cambio manual por la administración de
Núcleo. Plan y uso explica este trámite. Para pruebas locales, el comando
administrativo existente usa las bases de desarrollo o pruebas. Para publicar
un enlace de solicitud se requiere el contacto oficial y un proceso de atención.
La pasarela de pago queda fuera del MVP. Los precios, límites y capacidades se
consultan de la suscripción.

## Calendario de tareas

`/panel` conserva el indicador de tareas de hoy y muestra un calendario con
agenda para las cuentas que pueden consultar las tareas.

- Crear `features/panel/calendario-tareas.component.ts`, CSS y pruebas. Integrar
  en `panel.page.ts`; Inicio conserva su acceso al resumen.
- Mes anterior/siguiente, Hoy, fecha seleccionada y agenda con título/hora/prioridad.
  Separar tareas sin fecha y señalar pendientes de enviar. Enlazar a `/tareas` para operar.
- En móvil, agenda y selector de fecha compacto si siete columnas impiden 44 px
  de zona táctil a 375 px. En escritorio, columna lateral con calendario mensual.
- Leer con `CrmLocal` y `DatosDispositivoService`, manteniendo `crm.tareas`,
  `crm_avanzado`, empresa y alcance. No consultar Dexie directamente para omitir
  autorización ni habilitar panel a planes sin capacidad `panel`.
- `data/crm-local.ts:222` pagina a 50 elementos. Su filtro `hoy` usa fecha actual,
  no seleccionada. Recorrer páginas autorizadas y agrupar en la presentación,
  con adaptador `features/panel/agenda-tareas.ts` si hace falta. Sin cambios al contrato.
- Reaccionar a cambios locales, cerrar suscripciones al salir y limpiar datos
  al cambiar empresa o perder permiso. No presentar 50 tareas como agenda completa.
- Distinguir vacío real, falta de acceso y almacén no disponible; conservar lectura
  offline y zona horaria de empresa.
- Probar >50 tareas, meses/años, febrero bisiesto, zona horaria, tareas sin fecha,
  alcance propio/todos, vendedor, cambio de empresa y desconexión.
- Teclado completo y foco visible. Si se usa cuadrícula, flechas y foco único;
  no decenas de tabulaciones. Fechas seleccionadas y con tareas requieren texto accesible.

## Subtareas y criterios de terminado

Un commit por subtarea; actualizar checklist y PROGRESO. Dividir antes de superar
unos 15 archivos. T7a/T8b/T8c/T2c se cierran por pantalla o familia en commits separados.

| ID      | Archivos/trabajo                                                    | Criterio                                                                                                                              |
| ------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| T1      | Nuevo `core/textos-interfaz.ts` y `.spec.ts`                        | Términos únicos probados; adoptar en cada pantalla sin sustituir claves.                                                              |
| T2a     | `theme/tokens.css`, `global.css`, contraste                         | Radios reutilizados, sombras solo flotantes y controles 3:1 en ambos temas.                                                           |
| T4a/T2b | `core/layout.component.ts`, `.css`, `.spec.ts`, `destinos.ts`       | Móvil <768, lateral compacto 768–1199, completo >=1200; fondos sólidos, 44 px, hasta cinco destinos permitidos.                       |
| T4b     | Layout, `features/mas/mas.page.ts`, pruebas de roles                | Cuatro roles/capacidades; <=5 destinos sin Más forzado; Ajustes y guardado alcanzables.                                               |
| T5      | Layout y nuevo `features/ventas/ventas-subnav.component.ts`, listas | Grupo Ventas contextual y segmentos móviles sin alterar URLs.                                                                         |
| T6      | Oportunidades y navegación                                          | Posibles ventas y explicación visible exigida; datos intactos.                                                                        |
| T7a     | Cobranza, panel y bitácora, por grupo                               | Cobros, Resumen, Historial de movimientos coherentes; PDF conserva Pagos.                                                             |
| T7b     | EstadoSync, franja y vista sync, pruebas                            | Cuatro estados derivados; atención inmediata, Al día solo tras pendientes sostenidos; silencio en carga inicial y Enviando.           |
| T3      | Nuevo `shared/campo.component.ts` y `.spec.ts`                      | Proyección Ionic, Obligatorio/Opcional, ayuda, 44 px, ARIA, Esc/foco; sin duplicar etiqueta.                                          |
| T9a     | Formulario cotización y campos compartidos                          | Ayudas accesibles; cálculos y captura existentes pasan.                                                                               |
| T9b     | Formulario pedido                                                   | Mismo criterio; conversión intacta.                                                                                                   |
| T9c     | Formulario nota de venta                                            | Mismo criterio; borradores e idempotencia intactos.                                                                                   |
| T9d     | Formulario cliente                                                  | Crédito explicado, selector de teléfono conservado.                                                                                   |
| T9e     | Formulario cobro                                                    | Saldo/abono claros; recuperación del intento intacta.                                                                                 |
| T9f     | Formulario producto                                                 | Ayudas IVA/costos/existencias según permisos.                                                                                         |
| T9g     | Categorías                                                          | Ayudas y confirmación específica.                                                                                                     |
| T9h     | Movimiento inventario                                               | Cantidad/motivo claros, sin modificar libro mayor.                                                                                    |
| T9i     | Tareas                                                              | Fechas y recordatorio explicados, validación al salir.                                                                                |
| T9j     | Equipo                                                              | Ayudas sin ampliar permisos.                                                                                                          |
| T9k     | Importación                                                         | Archivo/mapeo etiquetados, errores accionables.                                                                                       |
| T9l     | Ajustes de cobros                                                   | Días/hora/zona explicados sin cambiar programación.                                                                                   |
| T8a     | Clientes                                                            | Solo lista <768 o tabla >=768 en DOM; cifras a la derecha.                                                                            |
| T8b     | Cotizaciones/pedidos/notas, por pantalla                            | Mismo criterio, sin avatares móviles ni desbordamiento.                                                                               |
| T8c     | Cobros/inventario/historial, por pantalla                           | Mismo criterio; tabla semántica, cabecera fija y orden conservado.                                                                    |
| T10     | Plan y uso                                                          | Diagnóstico aprobado y mecanismo elegido; no implementar pago sin autorización.                                                       |
| TC1     | Calendario y adaptador nuevos                                       | Fechas, paginación completa, permisos, teclado y offline probados.                                                                    |
| TC2     | `panel.page.ts`, `panel.css`                                        | Integración adaptable, seis capturas y alcance verificados.                                                                           |
| T2c     | Administración/ajustes/CRM/indicadores, por familia                 | Tokens coherentes de color, radios y elevación según AGENTS.md actualizado; retirar alias obsoletos y verificar pantallas auxiliares. |
| T2d     | `acceso-marco.css`, opcional al final                               | Aprobación específica y regresión de acceso.                                                                                          |
| T11     | Pruebas/documentación                                               | Controles, accesibilidad, offline y evidencia completa.                                                                               |

Checklist:

- [x] Fase 1: inventario estático, diagnóstico y propuesta corregida.
- [x] Referencias y calendario incorporados.
- [x] Aprobación de fase 2 (22 nov 2026).
- [x] T1: vocabulario central y pruebas; adopción por pantalla en sus tareas.
- [x] T2a: radios globales, superficies sin elevación y fondos semánticos AA.
- [x] T4a/T2b: lateral fijo adaptable, superficies sólidas y destinos móviles autorizados.
- [x] T4b: cuatro roles, 24 vistas, pérdida de acceso y build sin fixtures.
- [x] T5: grupo Ventas, segmentos móviles y regreso a listas conservadas por Ionic.
- [x] T6a: página, navegación, vocabulario y capturas.
- [x] T6b: título del navegador, referencias y regresión CRM.
- [x] T7a1: Resumen y referencias.
- [x] T4c: barra compacta de solo iconos, nombres al pasar el mouse o enfocar.
- [x] T7a2: Historial de movimientos.
- [x] T7a3: listas y detalle de Cobros.
- [x] T7a4a: formulario de cobro y controles de captura.
- [x] T7a4b1: cuenta, cobros de hoy, configuración y títulos.
- [x] T7a4b2a: referencias de registro en Inicio, Clientes, Notas, Resumen y plan.
- [x] T7a4b2b: auditoría final de textos y selectores restantes.
- [x] T7b1: cuatro estados derivados y anuncios globales sin duplicados.
- [x] T7b2: navegación, títulos, referencias y regresión integral.
- [x] T3: ayuda en línea, marca de obligatoriedad y descripción del control nativo.
- [x] T9a: cotizaciones y campos compartidos de productos.
- [x] T9b: cabecera de pedidos.
- [x] T9c: cabecera de notas de venta.
- [x] T9d: formulario de clientes.
- [x] T9e: formulario de cobros.
- [x] T9f: formulario de productos.
- [x] T9g: categorías.
- [x] T9h: movimientos de inventario.
- [x] T9i: fechas y recordatorio del formulario de tareas.
- [x] T9j: ayudas de invitaciones, rol y acceso del equipo.
- [x] T9k: formatos de archivo y asignación de columnas explicados.
- [x] T9l: días, hora y zona de los recordatorios de cobro.
- [x] T8a: lista virtual de clientes en móvil y tabla desde 768 px.
- [x] T8b: listas y tablas de cotizaciones, pedidos y notas de venta.
- [x] T8c1: Cobros, Cobros de hoy, estado de cuenta e historial de cobros.
- [x] T8c2: existencias y movimientos de inventario.
- [x] T8c3: historial de movimientos de Ajustes.
- [x] T10: cambio de plan manual explicado en Plan y uso.
- [x] TC1: componente, navegación de fechas y lectura paginada con alcance del CRM.
- [x] TC2: integración y verificación visual en Resumen.
- [x] T2c1: Administración y Ajustes.
- [x] T2c2: CRM.
- [x] T2c3: Inicio, indicadores y agenda del Resumen.
- [ ] T2d, opcional con aprobación específica.
- [x] T11: regresión general, accesibilidad, modo sin conexión y revisión en Android.

### Resultado del cierre UX

- `pnpm test` aprobó 2,840 pruebas (50 scripts, 1,145 shared, 1,137 app y 508 API).
- Navegación de cuatro roles en 24 vistas, galería de estilos en seis vistas
  y patrón de tablas en 16 combinaciones de tamaño, tema y escala de texto.
- Once E2E del Resumen. La agenda comprueba selección, 52 tareas de un día y
  reapertura offline. También se repitió la persistencia de notas: guardado
  local sin red, sincronización desde el control manual y lectura tras recargar.
- En Chrome Android con un Pixel 9 Pro emulado, se abrió el calendario con
  datos sintéticos. TalkBack llevó el foco a la ayuda de Recordar. Con el
  lector activo, Enter abrió la ayuda y Escape la cerró conservando el foco.
  Capturas en `docs/capturas/T-UX.11/`. La revisión del dispositivo cubrió
  interacción y foco en la versión web. La salida audible y el APK quedan
  fuera de esta evidencia.

## Verificación y riesgos

Contrato de T3 para adoptar por formulario: importar `CampoComponent` y
`ControlCampoDirective`, envolver el control existente con
`<nu-campo nombre="Nombre del campo" [obligatorio]="true" ayuda="Explicación" ejemplo="Ejemplo concreto">`
y marcar ese control con `nuControl`. La etiqueta, `formControlName`, validadores,
`helperText` y `errorText` permanecen en Ionic. `obligatorio` describe la regla
existente; no agrega un validador. No envolver conjuntos de controles con una
sola marca. La ayuda es en línea; Escape cierra y devuelve el foco al botón.
Las descripciones se asocian al input/textarea/botón nativo. En Shadow DOM se
reflejan únicamente los textos propios dentro de esa raíz para resolver los
IDREF sin depender de APIs ARIA recientes; se conservan las descripciones y los
errores de Ionic y se retiran observadores/reflejos al cambiar o destruir.

- Antes de cada commit: `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji` y pruebas
  de lo tocado. Fase documental: controles y pruebas de scripts.
- Cada tarea visual: Playwright a 375x812, 768x1024 y 1280x800, claro/oscuro,
  capturas en `docs/capturas/<tarea>/` revisadas contra AGENTS.md. Axe sin graves
  o críticas, revisión del resto de incidencias AA y teclado manual.
- Reutilizar `e2e:navegacion`, `e2e:datos`, `e2e:ajustes`, `e2e:panel:compilada`,
  `e2e:crm:sinred` y suites de formularios. Adaptar localizadores de texto sin
  debilitar aserciones de negocio. Cierre con `pnpm test`.
- Probar roles con permisos reales, capacidades desactivadas, modo lectura/exportación,
  sesión local, cambio de empresa y pérdida de conexión.
- Para pruebas de desconexión en desarrollo, iniciar con
  `pnpm --filter app dev --hmr=false --live-reload=false`. Así no se confunden las
  descargas de recarga en caliente con el funcionamiento sin red de la aplicación.
- Cola desconocida no significa cero pendientes. No afirmar respaldo remoto con
  solo guardado local. Priorizar errores; reintentar solo con acción existente.
  Usar un mecanismo de anuncio por mensaje, sin alert/polite contradictorios.
- `nu-campo` debe enlazar ayuda al input efectivo de Ionic, no solo al contenedor.
  Validar árbol accesible, teclado y TalkBack. Si falta Android, dejar evidencia
  manual pendiente y no marcar T11 HECHA.
- CSS compartido afecta privacidad y overlays: revisar contraste, foco, scroll
  y cierre de modales tras cambios globales.
- Propuesta fuera del alcance: `apps/api/src/cobranza/generar-recordatorios.service.ts:180`
  dice “Hay una nota por revisar en Cobranza.”; proponer “... en Cobros.” sin editar
  servidor. Conservar Pagos en `packages/shared/src/pdf/estado-cuenta.ts:73`, `:92`.
- Revisar textos locales de `features/crm/whatsapp-cliente.component.ts` sobre
  sincronización; proponer cambios periféricos de correos/plantillas sin editar
  datos sembrados o fuentes de servidor. No cambiar mensajes dirigidos al cliente a Cobros.
- No duplicar precios/capacidades ni convertir el endpoint administrativo en checkout.
  Falta contacto comercial para un enlace real de solicitud.

## Aprobación recibida

El usuario aprobó fase 2 el 22 nov 2026 y pidió trabajar en una rama nueva para
hacer squash después: `codex/mejora-visual-accesibilidad`. También autorizó más
colores y elementos visuales; se mantienen contraste, legibilidad y coherencia.
Se conserva cambio manual de plan; pasarela y rediseño de acceso se deciden aparte.
