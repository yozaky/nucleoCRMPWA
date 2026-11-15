# Auditoría de usabilidad de Núcleo (producción)

- **Sitio auditado:** app.y-labs.site (producción), 14 de noviembre de 2026.
- **Cuenta de prueba:** dueño de la empresa demo "Suministros Zamora", plan Crece, todos los permisos.
- **Método:** recorrido completo como usuario nuevo en navegador real (ZCode in-app browser), con capturas en `docs/capturas/auditoria-ux/`. Diagnóstico técnico de apoyo con llamadas de solo lectura a la API y verificación en el código fuente cuando una observación lo requería.
- **Alcance cubierto:** escritorio 1440x900, tablet 768x1024, móvil 375x812; temas claro y oscuro; estados vacío, carga, error y éxito; formularios y validaciones; navegación con teclado (muestra).
- **Límite del recorrido:** la sincronización de descarga falla en producción (ver UX-001), por lo que las vistas que dependen de documentos no pudieron revisarse con datos poblados; se documentaron sus estados de carga y vacío reales, que de hecho son parte de los hallazgos.
- **Datos de prueba:** se creó y luego eliminó un cliente marcado `[PRUEBA]` para verificar el flujo de alta y la cola de envío. No se modificó ningún otro dato. No se enviaron correos ni se ejecutaron acciones destructivas.

Severidades: **[CRÍTICO]** impide completar la tarea; **[ALTO]** la dificulta seriamente o genera decisiones erróneas; **[MEDIO]** fricción o confusión clara; **[BAJO]** pulido. Cada hallazgo cita la heurística de Nielsen violada (H1 visibilidad del estado del sistema, H2 correspondencia con el mundo real, H3 control del usuario, H4 consistencia, H5 prevención de errores, H6 reconocimiento antes que recuerdo, H7 flexibilidad, H8 estética minimalista, H9 recuperación de errores, H10 ayuda).

---

## 1. Resumen ejecutivo

1. **UX-001 [CRÍTICO] La descarga de datos falla en el servidor y la app lo disfraza de "no hay datos".** El primer arrastre (`GET /sync/pull`) falla en el tercer lote con HTTP 500 `ERROR_INTERNO`. El cliente lo muestra como "No se pudo conectar con el servidor" y las vistas de documentos quedan vacías con textos falsos ("Aún no hay notas de venta. Crea una para tu cliente.") o esqueletos infinitos (Panel, Cobranza, Notificaciones, Plan y uso, Bitácora). El usuario ve un mundo contradictorio: clientes con saldo de $38,048.00 pero cero notas de venta. Es el peor escenario posible para un usuario nuevo: la app parece vacía o rota el primer día.
2. **UX-002 [CRÍTICO] Registrar un pago es imposible en un dispositivo nuevo:** todo el formulario queda deshabilitado en "Preparando captura de pago." sin error, sin reintento y sin salida. Bloquea la tarea central de cobranza.
3. **UX-003 [ALTO] La pestaña Saldo de un cliente es un callejón sin salida:** muestra el total pero no qué notas lo componen ni botones para actuar (Registrar pago, Estado de cuenta). El flujo "cliente debe dinero -> cobrar" se corta.
4. **UX-004 [ALTO] Navegación sin agrupar y con duplicados:** 12 destinos planos en el menú lateral; tres formas de decir lo mismo (Inicio, "Ver panel del negocio", "Tu trabajo"); utilidades técnicas (Sincronización, Importar) al mismo nivel que el negocio. No hay menú de usuario y "Cerrar sesión" vive al fondo de Ajustes.
5. **UX-005 [ALTO] Estados vacíos, de carga y de error inconsistentes:** tres tratamientos distintos para la misma condición (texto falso, esqueleto eterno, texto honesto), etiquetas de regreso rotas ("Volver a Más" en escritorio), pluralización incorrecta ("1 cotizaciones"), jerga visible ("America/Mexico_City", "Hasta 50 oportunidades por página", "5 de Sin límite").

**Impacto esperado de resolverlos:** un negocio que entra por primera vez ve sus ventas, saldos y panel reales en menos de 30 segundos tras iniciar sesión; puede registrar su primer cliente, su primera cotización y un cobro sin ayuda; y cuando algo falla el sistema dice qué pasó y qué hacer. Eso convierte la prueba gratuita en activación.

**Lo que ya está bien (mantener):** validación de formularios con resumen junto al botón; etiquetas siempre visibles; tema claro/oscuro consistentes con los tokens; barra inferior de 5 pestañas en móvil; avatares de iniciales; importes tabulares alineados a la derecha; guía de bienvenida accesible desde Ajustes; modal de WhatsApp prudente ("Tú confirmas el envío"); captura local primero con etiqueta "Pendiente de enviar"; mensajes de privacidad en notas internas; página de registro con aceptaciones explícitas.

---

## 2. Mapa de la aplicación

### Rutas públicas

| Ruta                      | Para qué sirve                                              | Captura                                                    |
| ------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| `/acceso`                 | Iniciar sesión (correo y contraseña, Google)                | 01-acceso-login-1440.png, 40-acceso-error-credenciales.png |
| `/acceso/registro`        | Crear cuenta y negocio (con aceptación de términos y aviso) | 41-registro-1440.png                                       |
| `/acceso/olvide-password` | Recuperar contraseña                                        | 42-olvide-password-1440.png                                |
| `/acceso/reenviar`        | Reenviar verificación de correo                             | (enlazada desde el acceso)                                 |

### Rutas autenticadas (escritorio: menú lateral de 12 destinos; móvil: barra inferior de 5 pestañas + "Más")

| Ruta                                       | Para qué sirve                                                                                                                                                                                                                                          | Captura principal                                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `/inicio`                                  | Punto de partida: accesos "Registrar", tarjetas "Tu trabajo", estado del dispositivo, cuenta del negocio                                                                                                                                                | 03-inicio-completo-1440.png                                                                                        |
| `/panel`                                   | Indicadores del negocio (accesible solo por enlace desde Inicio)                                                                                                                                                                                        | 21-panel-1440.png                                                                                                  |
| `/clientes`                                | Lista de clientes con búsqueda, etapa y saldos                                                                                                                                                                                                          | 04-clientes-lista-1440.png, 36-clientes-claro-1440.png                                                             |
| `/clientes/{id}`                           | Ficha: Resumen (datos, direcciones, etiquetas), Contactos, Notas, Documentos, Saldo; acciones Llamar, WhatsApp, Editar, Privacidad                                                                                                                      | 05-cliente-detalle-1440.png, 06-cliente-saldo-tab-1440.png, 26-cliente-whatsapp-modal-1440.png                     |
| `/clientes/nuevo`, `/clientes/{id}/editar` | Alta y edición de cliente                                                                                                                                                                                                                               | 24-cliente-formulario-1440.png, 24b-cliente-validacion-vacio-1440.png                                              |
| `/clientes/{id}/privacidad`                | Aviso entregado, consentimientos, ARCO del cliente                                                                                                                                                                                                      | (enlazada desde la ficha)                                                                                          |
| `/ventas`                                  | Hub a tres tarjetas: Notas de venta, Pedidos, Cotizaciones                                                                                                                                                                                              | 07-ventas-1440.png                                                                                                 |
| `/ventas/cotizaciones` (+`/nueva`)         | Lista y captura de cotizaciones (borrador -> enviar -> convertir)                                                                                                                                                                                       | 22-cotizaciones-lista-1440.png, 23-cotizacion-formulario-1440.png                                                  |
| `/ventas/pedidos`                          | Lista de pedidos (conversión a nota)                                                                                                                                                                                                                    | (mismo patrón que notas)                                                                                           |
| `/ventas/notas-venta` (+`/nueva`)          | Notas de venta y emisión                                                                                                                                                                                                                                | 08-notas-venta-lista-1440.png, 38-notas-venta-final-1440.png                                                       |
| `/cobranza`                                | Clientes con saldo y notas vencidas; Registrar pago, Cobros de hoy, Consultar pagos                                                                                                                                                                     | 13-cobranza-1440.png                                                                                               |
| `/cobranza/hoy`                            | Avisos de cobro del día con mensaje por cliente                                                                                                                                                                                                         | 14-cobros-hoy-1440.png                                                                                             |
| `/cobranza/pagos/nuevo`                    | Registrar pago con comprobante y aplicación a notas                                                                                                                                                                                                     | 28-registrar-pago-1440.png                                                                                         |
| `/productos` (+`/categorias`)              | Catálogo con precios y costos                                                                                                                                                                                                                           | 11-productos-lista-1440.png                                                                                        |
| `/inventario` (+`/movimientos/nuevo`)      | Existencias y alertas; registro de movimientos                                                                                                                                                                                                          | 12-inventario-1440.png                                                                                             |
| `/importar`                                | Importación CSV/Excel en 3 pasos                                                                                                                                                                                                                        | 18-importar-datos-1440.png                                                                                         |
| `/tareas`                                  | Tareas de seguimiento (Hoy, Vencidas, Mías)                                                                                                                                                                                                             | 15-tareas-1440.png                                                                                                 |
| `/oportunidades`                           | Seguimiento de ventas por etapa                                                                                                                                                                                                                         | 16-oportunidades-1440.png                                                                                          |
| `/notificaciones`                          | Bandeja de avisos del negocio                                                                                                                                                                                                                           | 17-notificaciones-1440.png                                                                                         |
| `/sincronizacion`                          | Estado de la cola local, pendientes por revisar                                                                                                                                                                                                         | 09-sincronizacion-1440.png                                                                                         |
| `/ajustes` + subpáginas                    | Plan y uso, Recordatorios de cobro, Equipo e invitaciones, Aviso del negocio, Solicitudes de datos, Incidentes, Bitácora, Avisos del dispositivo, Guía de bienvenida, Tema, Tamaño de texto, Modo ahorro de datos, Privacidad y términos, Cerrar sesión | 19-ajustes-1440.png, 19b-ajustes-inferior-1440.png, 20-plan-uso-1440.png, 27-equipo-1440.png, 29-bitacora-1440.png |

### Flujos principales probados

1. **Entrar:** login (éxito y error) -> guía de bienvenida -> Inicio. Funciona; la guía no reconoce datos existentes (UX-017).
2. **Primer cliente:** alta con validación -> guardado local -> etiqueta "Pendiente de enviar" -> envío al servidor al reconectar. Funciona bien (positivo).
3. **Cotizar:** formulario completo con totales en vivo y PDF en preparación; la lista muestra folios y estados. Funciona en lo visible; la conversión no pudo probarse por UX-001.
4. **Cobrar:** Cobranza -> Registrar pago. Bloqueado por UX-002; los listados de cobranza quedan cargando por UX-001.
5. **Consultar ventas:** Notas de venta. Muestra vacío falso por UX-001.

---

## 3. Hallazgos por vista

### UX-001 [CRÍTICO] Descarga de datos fallida mostrada como "no hay datos" o carga eterna

- **Vistas:** `/ventas/notas-venta`, `/ventas/pedidos`, `/cobranza`, `/cobranza/hoy`, `/cobranza/pagos/nuevo`, `/panel`, `/ajustes/plan`, `/ajustes/bitacora`, `/notificaciones`, `/inventario`, `/tareas`, `/oportunidades`, `/sincronizacion`, y la franja de estado global.
- **Descripción:** el primer `GET /sync/pull` del dispositivo falla en el tercer lote de 50 cambios con HTTP 500 `ERROR_INTERNO` (reproducido por API con sesión válida; health responde 200). Catálogos, clientes y una cotización sí llegaron; notas de venta, pagos, recordatorios, existencias, tareas, oportunidades y panel no. La app: (a) muestra "Aún no hay notas de venta. Crea una para tu cliente." cuando el servidor tiene NV-0001 a NV-0005 con saldos asociados; (b) deja esqueletos "Cargando lista." indefinidamente en Panel, Cobranza, Notificaciones, Plan y uso, Bitácora; (c) reporta "No se pudo conectar con el servidor. Volveremos a intentar." cuando la conexión existe y el fallo es del servidor. H2, H1, H4, H9.
- **Evidencia:** 08/10/38 (vacío falso), 12 (honesto), 13/14/20/21/27/29 (esqueletos infinitos), 09/09b/09c (mensaje de error equivocado).
- **Diagnóstico técnico (supuesto sobre la fila exacta, no sobre el código):** una fila del tercer lote rompe la serialización del pull; corresponde resolverlo en el API. La parte de UX es independiente y debe arreglarse también: no confiar en "vacío" cuando la última descarga falló.
- **Solución propuesta:**
  1. Corregir el 500 del pull (tarea de backend; registrar el lote y entidad que falla en logs).
  2. Cada lista distinga tres estados: "Sin datos descargados aún" (con botón "Descargar ahora" y fecha del último intento), "Sin registros" (vacío real) y "No se pudo descargar" (con causa y botón Reintentar). Nunca mostrar "Aún no hay X" si la última sincronización terminó en error.
  3. La franja global dice la verdad: "No pudimos descargar cambios. Reintentando en 60 s." (offline) vs. "El servidor respondió con error. Reintentando..." (500).
  4. Los esqueletos caducan a los 10 s y se convierten en el estado de error con reintento.
- **Esfuerzo:** M (UX) + L (backend).

### UX-002 [CRÍTICO] Registrar pago queda deshabilitado para siempre

- **Vista:** `/cobranza/pagos/nuevo`.
- **Descripción:** al abrir, el estado "Preparando captura de pago." deshabilita los seis campos, el comprobante y el botón. Si la preparación depende de datos del servidor que no llegan (UX-001), el usuario nunca puede cobrar y no se le dice por qué ni cómo salir. H1, H3, H9.
- **Evidencia:** 28-registrar-pago-1440.png.
- **Solución propuesta:** habilitar la captura local de inmediato (cliente, monto, fecha, referencia son locales); solo "Método de pago" y el comprobante esperan al servidor, con mensaje puntual en esos dos campos; si la preparación falla, mostrar "No pudimos cargar los métodos de pago. Reintentar" y permitir guardar el pago sin método para completarlo después.
- **Esfuerzo:** M.

### UX-003 [ALTO] Pestaña Saldo del cliente sin desglose ni acciones

- **Vista:** `/clientes/{id}` pestaña Saldo.
- **Descripción:** muestra "Saldo por cobrar", "Límite de crédito" y "Días de crédito" y termina. No hay desglose por nota (folio, vencimiento, saldo de cada una), ni botón "Registrar pago", ni "Ver estado de cuenta", ni historial de pagos. El usuario que ve $38,048.00 debe saber por su cuenta que el cobro vive en otra sección. H6, H7.
- **Evidencia:** 06-cliente-saldo-tab-1440.png.
- **Solución propuesta:** en la pestaña Saldo agregar: desglose de notas con saldo (folio, fecha, vence, saldo) con enlace a cada nota; botones "Registrar pago" (precarga el cliente) y "Estado de cuenta"; suma de pagos sin aplicar si existe.
- **Esfuerzo:** M.

### UX-004 [ALTO] Arquitectura de navegación plana y duplicada

- **Vista:** menú lateral (escritorio) y "Más" (móvil).
- **Descripción:** 12 destinos sin jerarquía: Inicio, Clientes, Ventas, Cobranza, Productos, Inventario, Importar datos, Ajustes, Notificaciones, Tareas, Sincronización, Oportunidades. Inicio repite el acceso a los mismos módulos ("Tu trabajo") y enlaza a un Panel que no está en el menú. El usuario no puede predecir dónde está cada cosa ni diferenciar operación diaria (Cobranza) de utilidad técnica (Sincronización). H1, H4, H8.
- **Evidencia:** 03-inicio-completo-1440.png, 02-inicio-guia-bienvenida-1440.png, 32-mas-movil-375.png.
- **Solución propuesta:** agrupar el menú lateral con tres rótulos: "Operación" (Inicio, Clientes, Ventas, Cobranza), "Catálogo" (Productos, Inventario), "Sistema" (Importar, Notificaciones, Sincronización, Ajustes); mover Tareas y Oportunidades dentro de Clientes o del Inicio como tarjetas; fusionar Panel con Inicio (los indicadores en la primera pantalla, con la lista de accesos debajo) o incluir Panel en el menú. En móvil, "Más" hereda los mismos grupos.
- **Esfuerzo:** M (etiquetas y agrupación) / L (fusión Inicio-Panel).

### UX-005 [ALTO] Estados vacíos inconsistentes (tres tratamientos para la misma condición)

- **Vistas:** todas las listas.
- **Descripción:** para la misma situación "no hay datos en este dispositivo": Notas de venta dice "Aún no hay..." (falso), Inventario dice "El inventario todavía no se ha descargado." (honesto), Cobranza/Panel/Notificaciones se quedan en esqueletos (sin cierre). Además los botones de refresco tienen ocho nombres distintos (Actualizar notas/cobranza/avisos/panel/bandeja/lista/existencias/plan). H4, H1.
- **Evidencia:** 08, 12, 13, 21.
- **Solución propuesta:** un componente único de estado (cargando con límite de tiempo, vacío real, vacío por falta de descarga, error con reintento) y un solo botón "Sincronizar" en la franja global; los botones locales "Actualizar X" desaparecen o se renombran a "Reintentar descarga".
- **Esfuerzo:** M.

### UX-006 [MEDIO] Errores de texto y jerga técnica visible

- **Vistas:** `/ventas/cotizaciones`, `/ajustes/plan`, `/oportunidades`, `/tareas`, listas en general.
- **Descripción:** "1 cotizaciones en esta página" (pluralización); "Clientes 5 de Sin límite" (gramática y barra de progreso engañosa para límites ilimitados); "Seguimiento agrupado por etapa. Hasta 50 oportunidades por página." (paginación interna en el subtítulo); "Fechas y horas de la empresa: America/Mexico_City." (identificador IANA); "Sincroniza para descargar tus notas de venta en este dispositivo." (imperativo técnico). H2, H8.
- **Evidencia:** 22, 20, 16, 15, 08.
- **Solución propuesta:** copys: "1 cotización"; "Clientes: 5 de ilimitados" sin barra o con barra completa neutra; subtítulos que expliquen para qué sirve la vista, no sus parámetros; "Horario del negocio: Ciudad de México (GMT-6)" o simplemente omitirlo; "Descarga tus notas a este dispositivo para consultarlas sin internet."
- **Esfuerzo:** S.

### UX-007 [MEDIO] Columna "Envío" críptica en la lista de clientes

- **Vista:** `/clientes` (columna 4).
- **Descripción:** muestra "Enviado" o "Pendiente de enviar" en cada fila; en el código es el estado de sincronización del registro local, pero nada lo explica y se confunde con el aviso de privacidad o con el estado de una cotización. H2, H4.
- **Evidencia:** 04, 25b, 36.
- **Solución propuesta:** renombrar la columna a "Este dispositivo" o "Estado local", mostrar el detalle solo cuando sea "Pendiente de enviar" (un punto de color con etiqueta en la fila), y ocultar la columna por completo cuando no haya nada pendiente.
- **Esfuerzo:** S.

### UX-008 [MEDIO] Campos de fecha sin formato local

- **Vistas:** `/ventas/cotizaciones/nueva` (Vigencia hasta), `/cobranza/pagos/nuevo` (Fecha del pago), alta de cliente si aplica.
- **Descripción:** el control nativo muestra "mm/dd/yyyy" y "11/14/2026" según el idioma del navegador; para el público mexicano el orden día/mes/año es lo esperado y no hay pista de formato. H2, H5.
- **Evidencia:** 23, 28.
- **Solución propuesta:** añadir bajo el campo la pista "Día/mes/año" o cambiar a un control con máscara "dd/mm/aaaa" y botón calendario; validar contra el formato mostrado.
- **Esfuerzo:** S-M.

### UX-009 [MEDIO] Móvil: tabla de clientes no adaptada y franja de estado ausente

- **Vistas:** `/clientes`, `/inicio`, `/clientes/{id}` a 375 px.
- **Descripción:** la tabla se mete en una caja con desplazamiento horizontal y altura fija; el saldo (la cifra que importa para cobrar) queda fuera de la vista inicial. La franja de sincronización aparece en "Más" pero no en Inicio ni Clientes de móvil. El sistema de diseño del proyecto pide listas (no tablas) por debajo de 992 px y franja fija global. H1, H4.
- **Evidencia:** 31-clientes-movil-375.png, 32-mas-movil-375.png, 30-inicio-movil-375.png.
- **Solución propuesta:** en móvil, filas tipo lista (avatar, nombre, teléfono/etapa como línea secundaria, saldo a la derecha y estado vencido como etiqueta); franja de sincronización como elemento fijo fuera del contenido de cada vista.
- **Esfuerzo:** M.

### UX-010 [MEDIO] Mensajes de sincronización que confunden el estado real

- **Vistas:** alta de cliente, franja global, `/sincronizacion`.
- **Descripción:** tras guardar, la página dice "Se enviará cuando haya conexión." mientras la franja dice "No se pudo conectar con el servidor." con internet funcionando (el fallo era del servidor); minutos después el envío se logró solo. El usuario no puede distinguir "sin internet" de "el servidor falla", y "cuando haya conexión" suena a que la app está esperando algo que él debe hacer. H2, H9.
- **Evidencia:** 25, 25b, 09.
- **Solución propuesta:** tres copys distintos: offline real ("Sin conexión. Se enviará al reconectar."), fallo del servidor ("El servidor no respondió. Reintentamos automáticamente."), y envío en curso ("Enviando cambios. X pendientes."). En `/sincronizacion`, mostrar la hora y el resultado del último intento.
- **Esfuerzo:** S.

### UX-011 [MEDIO] Etiquetas de regreso rotas e inconsistentes

- **Vistas:** `/notificaciones` ("Volver a Más" en escritorio, donde no existe "Más"), "Volver a Cobranza" vs "Volver a Ajustes" vs "Volver a clientes" (mayúsculas inconsistentes).
- **Descripción:** en escritorio el enlace de regreso de Notificaciones apunta a una sección de móvil; la capitalización y el patrón varían por página. H4.
- **Evidencia:** 17.
- **Solución propuesta:** calcular el enlace de regreso según el punto de navegación real (escritorio: "Volver a Ajustes" o al menú; móvil: "Volver a Más"), y fijar una regla de mayúsculas (segunda palabra en minúscula salvo nombres propios).
- **Esfuerzo:** S.

### UX-012 [MEDIO] Cerrar sesión enterrado y sin menú de usuario

- **Vista:** `/ajustes` (final de la página), barra superior.
- **Descripción:** no hay avatar ni menú de usuario en la barra superior; "Cerrar sesión" es el último elemento de una página larga, difícil de encontrar y lejos de donde el usuario espera las acciones de cuenta. H6, H7.
- **Evidencia:** 19, 19b.
- **Solución propuesta:** chip de usuario en la barra superior (iniciales, nombre, empresa) que abra un menú con "Mis datos", "Cambiar de empresa" (cuando exista más de una), "Guía de bienvenida" y "Cerrar sesión"; mantener también el botón al final de Ajustes.
- **Esfuerzo:** M.

### UX-013 [BAJO] Doble entrada a la misma ruta en Inventario

- **Vista:** `/inventario`.
- **Descripción:** "Registrar movimiento" y el enlace "Revisar captura pendiente" apuntan ambos a `/inventario/movimientos/nuevo`; el segundo no cumple lo que promete (no muestra ninguna captura pendiente distinta). H4.
- **Evidencia:** 12.
- **Solución propuesta:** "Revisar captura pendiente" debe aparecer solo cuando exista un borrador local de movimiento y llevar a ese borrador concreto; si no hay borrador, no mostrar el enlace.
- **Esfuerzo:** S.

### UX-014 [BAJO] Controles de archivo en inglés

- **Vistas:** `/importar`, comprobante en `/cobranza/pagos/nuevo`.
- **Descripción:** el input nativo muestra "Choose File / No file chosen" rompiendo la consistencia de idioma. H2, H4.
- **Evidencia:** 18, 28.
- **Solución propuesta:** botón estilizado "Elegir archivo" con la lista del archivo seleccionado en español (componente propio sobre el input oculto).
- **Esfuerzo:** S.

### UX-015 [BAJO] Paginación visible sin contenido

- **Vistas:** listas con 0 o 1 resultados.
- **Descripción:** "Anterior" y "Siguiente" deshabilitados aparecen siempre, incluso con 0 filas; con una sola página son ruido. H8.
- **Evidencia:** 08, 22.
- **Solución propuesta:** mostrar paginación solo cuando haya más de una página.
- **Esfuerzo:** S.

### UX-016 [BAJO] Sin botón para mostrar la contraseña en el acceso

- **Vistas:** `/acceso`, `/acceso/registro`.
- **Descripción:** no se encontró alternador "Mostrar contraseña" (observación basada en el árbol accesible; conviene confirmar). Para personas de 41 a 65 años con letra grande y frases de contraseña largas, ayuda a evitar errores. H7.
- **Evidencia:** 01, 41.
- **Solución propuesta:** icono de ojo (Ionicons) dentro del campo que alterne el tipo de entrada, con `aria-label` "Mostrar contraseña"/"Ocultar contraseña".
- **Esfuerzo:** S.

### UX-017 [BAJO] Guía de bienvenida que no reconoce datos existentes

- **Vista:** modal de bienvenida tras el primer inicio de sesión.
- **Descripción:** con una empresa que ya tiene 5 clientes, 10 productos y documentos, la guía sigue pidiendo "Agrega tu primer cliente" y "Crea tu catálogo"; los pasos no se marcan completos según los datos reales; el botón "Omitir guía por ahora" queda fuera de la vista inicial del modal. Para el dueño demo es ruido; para un usuario real nuevo sería útil si los pasos reflejaran su estado. H4, H6.
- **Evidencia:** 02.
- **Solución propuesta:** cada paso verifica su condición (existe cliente, existe producto, existe cotización, existe nota emitida) y muestra "Listo" con paloma; los pasos completos se colapsan; "Omitir" visible sin desplazamiento; la guía se abre solo si el negocio está realmente vacío.
- **Esfuerzo:** M.

### UX-018 [BAJO] Encabezado redundante (título repetido y nombre de empresa triplicado)

- **Vistas:** todas las páginas interiores.
- **Descripción:** la barra superior muestra "Suministros Zamora" a la izquierda y el título de la página a la derecha; dentro del contenido se repiten el nombre de la empresa (encabezado de sección) y el H1. Tres menciones de la empresa y dos del título en una pantalla. H4, H8.
- **Evidencia:** 03.
- **Solución propuesta:** barra superior: solo empresa + menú de usuario; el título de la página vive únicamente en el H1 del contenido; la ruta ("Clientes / Detalle") permanece como breadcrumb en escritorio.
- **Esfuerzo:** S.

### UX-019 [BAJO] Aviso de notificaciones persistente entre pantallas

- **Vistas:** global (toast tras el primer inicio de sesión).
- **Descripción:** "No se activaron los avisos. Puedes cambiar esta opción..." permanece en pantalla mientras se navega varias páginas hasta pulsar "Cerrar". El mensaje es correcto y útil, pero debe retirarse solo. H8.
- **Evidencia:** visible en 03, 04, 05, 06.
- **Solución propuesta:** auto-cierre a los 8 s con `aria-live="polite"`, y enlace directo a `/ajustes/avisos` en lugar de instrucción textual.
- **Esfuerzo:** S.

---

## 4. Problemas transversales

1. **La capa de datos no tiene contrato de estados.** Cada lista inventa su propia representación de "cargando", "vacío" y "error" (UX-001, UX-005). Es el patrón que más daño hace y el que más se repite: 12 vistas afectadas. Un componente único con los cuatro estados (cargando con límite, vacío real, sin descargar, error con reintento) resolvería UX-001/UX-005 en su capa de presentación.
2. **El vocabulario de sincronización no está definido.** Conviven "Actualizar notas", "Actualizar cobranza", "Actualizar avisos", "Actualizar panel", "Actualizar bandeja", "Actualizar lista", "Actualizar existencias", "Actualizar plan", "Sincronizar ahora", "Descargando cambios.", "Enviando cambios.", "No se pudo conectar", "Pendiente de enviar", "Enviado", "Saldos de la última sincronización". Hace falta un glosario de tres términos ("Sincronizar", "Pendiente de enviar", "No se pudo sincronizar") aplicado en todas las vistas.
3. **El idioma se mezcla con el técnico** (fechas mm/dd/yyyy, "America/Mexico_City", "Choose File", "Hasta 50 por página") y con errores de pluralización. Requiere una pasada de copy única con la regla del proyecto (español de México, directo, en verbos).
4. **La barra superior no tiene identidad de sesión** (sin avatar, sin menú de usuario, sin cambio de empresa) y duplica información del contenido.
5. **El foco de teclado existe pero hay controles que fallan al clic programático** (pestañas de Ionic rechazan el clic normal del lector/automatización; se necesitaron coordenadas). Revisar la accesibilidad real de `ion-segment` y `ion-radio` dentro de estas páginas (relacionado con la tarea T9.3 del proyecto).

---

## 5. Plan de implementación por fases

### Fase A - Quick wins (alto impacto, bajo esfuerzo; 1 a 2 días)

1. Copys de estados vacíos honestos donde hoy mienten (notas de venta: "Descarga tus notas a este dispositivo para consultarlas." mientras la descarga no haya terminado o haya fallado) - UX-001.2 parcial, S.
2. Correcciones de texto: "1 cotización", "de ilimitados", subtítulos sin paginación, horario legible, "Volver a Más" condicionado por breakpoint, capitalización de regreso - UX-006, UX-011, S.
3. Ocultar paginación con una sola página - UX-015, S.
4. Pista de formato de fecha "Día/mes/año" bajo los campos de fecha - UX-008 parcial, S.
5. Auto-cierre del aviso de notificaciones y enlace directo a su ajuste - UX-019, S.
6. Renombrar u ocultar la columna "Envío" cuando no haya pendientes - UX-007, S.
7. Unificar los botones "Actualizar X" con un solo término ("Reintentar descarga" o eliminarlos si la franja global ya sincroniza) - UX-005 parcial, S.
8. Mensajes de sincronización diferenciados (offline vs error del servidor vs enviando) - UX-010, S.

### Fase B - Mejoras estructurales (2 a 4 días)

1. Componente único de estado de lista (cargando con límite de 10 s, vacío real, sin descargar, error con reintento) aplicado a las 12 vistas - UX-001/UX-005, M.
2. Desbloquear Registrar pago: captura local inmediata, métodos de pago y comprobante con espera explicada y reintento - UX-002, M.
3. Pestaña Saldo con desglose de notas y botones "Registrar pago" y "Estado de cuenta" - UX-003, M.
4. Chip de usuario en la barra superior con Cerrar sesión y acciones de cuenta - UX-012, M.
5. Lista adaptada para clientes (y demás tablas) por debajo de 992 px; franja de sincronización fija global - UX-009, M.
6. Componente de archivo en español - UX-014, S.
7. Condicionar "Revisar captura pendiente" a borradores reales - UX-013, S.

### Fase C - Rediseños mayores (planificables tras aprobar)

1. Agrupación del menú lateral (Operación / Catálogo / Sistema) y orden de Ventas acorde al flujo (Cotizaciones -> Pedidos -> Notas de venta) - UX-004, M.
2. Fusión Inicio + Panel (indicadores en la primera pantalla) o incorporación de Panel al menú - decisión del dueño requerida, L.
3. Guía de bienvenida basada en el estado real de los datos, con pasos marcados "Listo" - UX-017, M.
4. Título único por página y breadcrumb consistente - UX-018, S-M.
5. Auditoría de accesibilidad completa con axe-core en ambos temas (tarea T9.3 del plan del proyecto), incluyendo el problema de clic en `ion-segment`/`ion-radio`, tras cerrar Fase B - H7/T9.3, M.

**Dependencia dura:** el 500 de `/sync/pull` (lote 3) debe corregirse en el API; sin eso, las mejoras de UX se verán con datos parciales. Prioridad sugerida: primero el fix del pull, en paralelo la Fase A completa, luego la Fase B, y la C tras revisión.

---

## 6. Criterios de éxito (verificables)

1. **Primera sesión con datos:** iniciar sesión en un dispositivo nuevo con una empresa que ya tiene información muestra clientes, notas de venta y panel con datos reales en menos de 30 segundos, o un estado de error explícito con botón Reintentar; nunca "Aún no hay notas de venta" ni esqueletos permanentes. (Hoy: falla.)
2. **Primer cliente:** un usuario nuevo registra un cliente en menos de 2 minutos sin ayuda, y la fila aparece con la marca "Pendiente de enviar" si no hay red. (Hoy: pasa.)
3. **Primer cobro:** desde la ficha de un cliente con saldo, registrar un pago toma menos de 3 interacciones y el formulario nunca queda deshabilitado sin explicación. (Hoy: bloqueado.)
4. **Llegar al cobro desde el saldo:** ver el desglose de notas y el botón "Registrar pago" desde la pestaña Saldo en un clic. (Hoy: imposible.)
5. **Textos:** cero cadenas con pluralización incorrecta, jerga IANA o controles en inglés en las pantallas auditadas; verificación por grep de las cadenas corregidas.
6. **Consistencia:** las 12 listas usan el mismo componente de estado; un solo vocabulario de sincronización (revisión visual con las capturas de `docs/capturas/<tarea>/`).
7. **Accesibilidad:** axe-core sin violaciones graves en Inicio, Clientes, Ventas, Cobranza y Ajustes en claro y oscuro; navegación por teclado completa en el formulario de cliente.

---

## 7. Riesgos y dependencias

- **Fix del pull (backend):** la corrección del 500 requiere acceso a los registros del API en producción y una revisión de la serialización del lote 3; mientras exista, las pruebas de UI con datos poblados seguirán limitadas. Necesito del dueño: nada para la Fase A; para el fix, acordar prioridad de backend.
- **Decisión de producto requerida:** fusionar o no Inicio y Panel (UX-004/plan fase C.2); mover Tareas/Oportunidades dentro de Clientes o mantenerlas como sección propia.
- **Cambios de copy amplios:** tocar textos en muchas páginas puede romper pruebas de UI existentes (hay suites e2e con selectores por texto); ejecutar `pnpm test` y las pruebas de lo tocado tras cada fase, y actualizar los selectores afectados.
- **Componente de estado único:** refactor con riesgo medio de regresión en listas con carga diferida; hacerlo vista por vista con capturas antes/después en `docs/capturas/`.
- **Localización de fechas:** los inputs nativos `type=date` no permiten forzar el orden visual; si se exige dd/mm/aaaa habrá que cambiar a máscara propia, con costo de accesibilidad a evaluar.
- **Sobre la evidencia:** las vistas de documentos no pudieron auditarse con datos poblados por el fallo de descarga; los hallazgos sobre listas pobladas (orden de columnas, densidad, estados de documento con etiqueta) quedan pendientes para una segunda pasada una vez corregido el pull.

---

## Anexo: inventario de capturas (docs/capturas/auditoria-ux/)

| Archivo                                     | Contenido                                                             |
| ------------------------------------------- | --------------------------------------------------------------------- |
| 01-acceso-login-1440.png                    | Inicio de sesión, oscuro, escritorio                                  |
| 02-inicio-guia-bienvenida-1440.png          | Guía de bienvenida sobre Inicio                                       |
| 03-inicio-completo-1440.png                 | Inicio en escritorio (Registrar, Tu trabajo, Cambios del dispositivo) |
| 04-clientes-lista-1440.png                  | Lista de clientes escritorio                                          |
| 05-cliente-detalle-1440.png                 | Ficha de cliente, Resumen                                             |
| 06-cliente-saldo-tab-1440.png               | Pestaña Saldo (callejón sin salida)                                   |
| 07-ventas-1440.png                          | Hub de Ventas (transición capturada con página previa)                |
| 08-notas-venta-lista-1440.png               | Notas de venta vacía (mensaje falso)                                  |
| 08b-notas-venta-tras-actualizar-1440.png    | Tras "Actualizar notas" (sigue vacía)                                 |
| 09-sincronizacion-1440.png                  | Sincronización con error de conexión                                  |
| 09b-sincronizacion-tras-reintentar-1440.png | Reintento manual fallido                                              |
| 09c-sincronizacion-tras-recargar-1440.png   | Tras recargar, "Descargando cambios."                                 |
| 10-notas-venta-lista-1440.png               | Notas de venta tras recarga (sigue vacía)                             |
| 11-productos-lista-1440.png                 | Productos con datos                                                   |
| 12-inventario-1440.png                      | Inventario sin descargar (estado honesto)                             |
| 13-cobranza-1440.png                        | Cobranza con esqueletos                                               |
| 14-cobros-hoy-1440.png                      | Cobros de hoy con esqueletos                                          |
| 15-tareas-1440.png                          | Tareas vacías con zona horaria IANA                                   |
| 16-oportunidades-1440.png                   | Oportunidades vacías                                                  |
| 17-notificaciones-1440.png                  | Notificaciones con "Volver a Más"                                     |
| 18-importar-datos-1440.png                  | Importación paso 1                                                    |
| 19-ajustes-1440.png                         | Ajustes (grupos)                                                      |
| 19b-ajustes-inferior-1440.png               | Ajustes inferior (Cerrar sesión)                                      |
| 20-plan-uso-1440.png                        | Plan y uso                                                            |
| 21-panel-1440.png                           | Panel con esqueletos                                                  |
| 22-cotizaciones-lista-1440.png              | Cotizaciones con 1 registro ("1 cotizaciones")                        |
| 23-cotizacion-formulario-1440.png           | Formulario de cotización                                              |
| 24-cliente-formulario-1440.png              | Formulario de cliente                                                 |
| 24b-cliente-validacion-vacio-1440.png       | Validación con campo vacío                                            |
| 25-cliente-guardado-feedback-1440.png       | Confirmación de guardado local                                        |
| 25b-clientes-con-pendiente-1440.png         | Lista con "Pendiente de enviar"                                       |
| 26-cliente-whatsapp-modal-1440.png          | Modal de WhatsApp                                                     |
| 27-equipo-1440.png                          | Equipo e invitaciones                                                 |
| 28-registrar-pago-1440.png                  | Registrar pago (todo deshabilitado)                                   |
| 29-bitacora-1440.png                        | Bitácora                                                              |
| 30-inicio-movil-375.png                     | Inicio móvil                                                          |
| 31-clientes-movil-375.png                   | Clientes móvil (tabla con desplazamiento)                             |
| 32-mas-movil-375.png                        | "Más" móvil (franja presente aquí)                                    |
| 33-inicio-tablet-768.png                    | Inicio tablet                                                         |
| 34-ajustes-claro-768.png                    | Tema Claro seleccionado                                               |
| 35-inicio-claro-768.png                     | Inicio claro                                                          |
| 36-clientes-claro-1440.png                  | Clientes claro escritorio                                             |
| 37-foco-teclado-busqueda.png                | Foco de teclado en el buscador                                        |
| 38-notas-venta-final-1440.png               | Notas de venta al cierre del recorrido                                |
| 39-cerrar-sesion-confirmacion.png           | "Cerrando sesión..."                                                  |
| 40-acceso-error-credenciales.png            | Error de credenciales con mensaje accionable                          |
| 41-registro-1440.png                        | Registro público                                                      |
| 42-olvide-password-1440.png                 | Recuperación de contraseña                                            |

---

## 8. Resultado de la implementación (verificado en producción, 15 de noviembre de 2026)

El plan (Fases A, B y C) fue aprobado en su totalidad e implementado. Esta es la verificación final sobre app.y-labs.site con la descarga completa del dispositivo (130 cambios: 5 clientes, 10 productos, 4 cotizaciones, 1 pedido, 14 notas de venta, 11 pagos, 5 tareas, 5 oportunidades). Capturas de la verificación en `docs/capturas/auditoria-ux/fases/`.

### Estado por hallazgo

| ID     | Severidad | Estado                        | Evidencia de cierre                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------ | --------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UX-001 | Crítico   | **RESUELTO** (en tres capas)  | El 500 del lote 3 tenía tres techos encadenados: transacción Prisma de 15 s (`2ffa4e4`, techo configurable `TransaccionLenta` de 60 s en sync), páginas de 50 documentos (~115 s; `997fcfb`, lote de 5 ≈ 16 s) y el techo HTTP de 15 s del navegador que abortaba toda petición larga (`e3c4915`, 60 s en sync). Caminata completa: 26 páginas/130 cambios sin errores; conteos locales exactos contra el servidor. |
| UX-002 | Crítico   | **RESUELTO**                  | Registrar pago habilitado de inmediato; cliente precargado desde la pestaña Saldo; "Elegir archivo" en español (captura 11).                                                                                                                                                                                                                                                                                        |
| UX-003 | Alto      | **RESUELTO**                  | Pestaña Saldo con botones "Registrar pago" y "Ver estado de cuenta" y desglose "Notas de venta con saldo" (folio, vencimiento, estado, importe; captura 10).                                                                                                                                                                                                                                                        |
| UX-004 | Alto      | **RESUELTO**                  | Menú lateral agrupado en Operación (con Panel) / Catálogo / Sistema; hub de Ventas en orden del flujo Cotizaciones → Pedidos → Notas (capturas 02 y 06).                                                                                                                                                                                                                                                            |
| UX-005 | Alto      | **RESUELTO**                  | Estados honestos en las tres listas de documentos ("Descarga tus… a este dispositivo" + "Descargar ahora"), botón único "Sincronizar", paginación solo si hay más de una página.                                                                                                                                                                                                                                    |
| UX-006 | Medio     | **RESUELTO en 4 de 5 puntos** | Pluralización, "de ilimitados", subtítulos de tareas/oportunidades y fechas con pista corregidos. **Pendiente menor:** Cobranza sigue mostrando "America/Mexico_City" (identificador IANA) en "Saldo vigente al…" — quedó fuera del alcance de las fases; se registra como deuda de copy.                                                                                                                           |
| UX-007 | Medio     | **RESUELTO**                  | Columna renombrada a "Sincronización" (antes "Envío").                                                                                                                                                                                                                                                                                                                                                              |
| UX-008 | Medio     | **RESUELTO**                  | Pistas "Formato día/mes/año" en fechas de cotización y pago.                                                                                                                                                                                                                                                                                                                                                        |
| UX-009 | Medio     | **RESUELTO**                  | Clientes y notas de venta con lista móvil (avatar, nombre, línea secundaria, importe a la derecha; capturas 13/13b/14) y franja de sincronización global.                                                                                                                                                                                                                                                           |
| UX-010 | Medio     | **RESUELTO**                  | Mensajes diferenciados: offline real ("Sin conexión…") vs fallo del servidor ("El servidor no respondió. Reintentamos automáticamente."), confirmaciones neutras ("Se enviará automáticamente.").                                                                                                                                                                                                                   |
| UX-011 | Medio     | **RESUELTO**                  | Migaja solo con subsección (título único por pantalla); "Volver a Más" ya no aparece en escritorio.                                                                                                                                                                                                                                                                                                                 |
| UX-012 | Medio     | **RESUELTO**                  | Chip "Mi cuenta" (iniciales + nombre) en la barra superior con popover: correo, Ajustes y Cerrar sesión (captura 02).                                                                                                                                                                                                                                                                                               |
| UX-013 | Bajo      | **RESUELTO**                  | "Revisar captura pendiente" solo aparece si existe un borrador de movimiento guardado.                                                                                                                                                                                                                                                                                                                              |
| UX-014 | Bajo      | **RESUELTO**                  | Componente propio de archivo: "Elegir archivo / Ningún archivo elegido / Quitar" en importaciones, comprobante e imagen de producto.                                                                                                                                                                                                                                                                                |
| UX-015 | Bajo      | **RESUELTO**                  | Paginación oculta con una sola página.                                                                                                                                                                                                                                                                                                                                                                              |
| UX-016 | Bajo      | **PENDIENTE**                 | No se implementó el alternador de visibilidad de contraseña (marcado como suposición en la auditoría; queda como mejora futura).                                                                                                                                                                                                                                                                                    |
| UX-017 | Bajo      | **RESUELTO**                  | La guía marca cada paso "Listo" según datos reales del negocio (los 4 pasos con este negocio demostración; captura 12).                                                                                                                                                                                                                                                                                             |
| UX-018 | Bajo      | **RESUELTO**                  | Migaja condicional; título vive solo en el H1.                                                                                                                                                                                                                                                                                                                                                                      |
| UX-019 | Bajo      | **RESUELTO**                  | Aviso de notificaciones con auto-cierre a 8 s y mensajes informativos diferenciados.                                                                                                                                                                                                                                                                                                                                |

### Extras solicitados durante la implementación

- **Progreso visible de la descarga** (`879813f`): la franja muestra "Descargando cambios. Página N, X elementos recibidos." y la vista de Sincronización una barra de progreso mientras trabaja (captura 06).
- **Fix de base local** (`f69f5a5`): `db-setup` concede derechos de `nucleo_app` sobre tablas ya existentes (la lección de producción aplicada al entorno local).

### Regresiones y verificación

Suite completa en verde tras cada fase: 64 shared, 505 API, 1064 app; lint, prettier, typecheck, detector de emojis y build de producción. Optimización futura registrada en PROGRESO.md: agrupar las consultas de copia por documento (N+1, ~2.3 s por fila sobre el pooler) para subir el tamaño de lote y acelerar la primera descarga.
