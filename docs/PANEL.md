# Panel del negocio

## Consultar y dar seguimiento

En Inicio toca **Ver panel del negocio**. El enlace aparece si tu cuenta tiene
`panel.ver`, la capacidad `panel` y una suscripción que permite consultar. Los
planes y ajustes del negocio determinan las capacidades. Caja o almacén no
tiene este permiso; Contador puede consultar y Vendedor ve sus documentos.
Las funciones sin acceso dicen **No disponible**.

El panel muestra ventas del mes, deuda por cobrar y vencida, cotizaciones,
productos bajo mínimo y tareas de hoy. **Ver datos por día** abre la tabla de
ventas que acompaña a la gráfica; también se puede abrir con teclado. La
comparación usa el mes anterior completo. Cuando ese mes no tuvo ventas no
se calcula un porcentaje.

Los enlaces **Ver cobranza**, **Ver cotizaciones**, **Ver inventario** y
**Ver tareas** abren sus módulos con los permisos actuales. La página de destino
conserva sus filtros habituales; el enlace no aplica un filtro especial del panel.
El inventario se identifica como compartido del negocio aunque tus documentos
de ventas sean propios.

## Actualizar y consultar sin conexión

Al entrar con conexión se solicita un resumen al servidor. **Actualizar panel**
vuelve a solicitarlo; una copia aún vigente puede conservar la misma hora por
la caché de dos minutos. Los cambios de datos, privacidad, derechos, zona o día
local invalidan la caché correspondiente. Siempre se muestra cuándo se generó
el resumen y se usa la zona horaria del negocio.

Sin conexión se muestra la última copia del dispositivo y su aviso. Si falta,
conéctate y toca **Actualizar panel**. Los borradores, ventas y pagos pendientes
de enviar conservan sus indicadores oficiales anteriores hasta que el servidor
confirma sus efectos y se obtiene otro resumen. Al reconectar se vuelve a consultar.
Un fallo de red permite seguir viendo la copia existente y reintentar; un rechazo
de acceso retira las cifras. Cerrar sesión borra la base local de esa cuenta.

## Definiciones de los cinco indicadores

El panel requiere `panel.ver`, capacidad `panel` y modo de consulta o escritura.
Una métrica sin permisos o capacidades de su dominio devuelve `null`; nunca se
presenta como cero. La zona horaria es la del negocio, no la del navegador.

| Indicador     | Definición                                                                                                                                                                                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ventas        | Suma del total con impuestos de notas emitidas no eliminadas, por fecha de emisión, desde el primer día del mes hasta hoy. Excluye borradores y canceladas. Se compara contra el mes anterior completo; variación `(actual-anterior)/anterior*100`, dos decimales half-up y sin porcentaje si la base es cero. La serie diaria incluye ceros. |
| Cobranza      | Suma de saldos positivos de notas emitidas accesibles. Vencida es la parte cuya fecha de vencimiento es anterior a hoy. Los anticipos sin aplicar no se descuentan de este indicador; no representa el saldo neto del cliente.                                                                                                                |
| Cotizaciones  | Abiertas son las enviadas vigentes, sin bajas. El cierre usa las cotizaciones con fecha de emisión del mes hasta hoy y estado distinto de borrador: aceptadas o convertidas entre todas las evaluadas, con dos decimales. Sin documentos evaluados no hay porcentaje.                                                                         |
| Bajo mínimo   | Número de productos activos que controlan inventario y tienen cantidad menor al mínimo en al menos un almacén activo. Una existencia ausente equivale a cero. Cada producto cuenta una vez; igualdad no alerta y un negativo sin mínimo no cuenta como bajo mínimo. El inventario es compartido dentro del negocio, según su permiso.         |
| Tareas de hoy | Pendientes no eliminadas con vencimiento dentro del día local, con el alcance de tareas y la privacidad del cliente. Sin fecha o completadas no cuentan.                                                                                                                                                                                      |

Vendedor consulta solo sus documentos y los clientes que aún puede consultar;
ampliar su acceso a clientes no amplía sus ventas. Dueño y Contador consultan el
alcance permitido por sus permisos. Contador no recibe tareas CRM si no tiene
ese permiso. El inventario compartido se identifica por separado.

La respuesta no contiene clientes, costos, partidas ni datos de contacto. La
caché interna tiene vigencia de dos minutos y autoriza cada lectura con los
derechos actuales. La copia en el dispositivo indica su fecha y si está vencida;
las capturas sin conexión no alteran estos indicadores oficiales.

La caché vive en cada proceso de la API, con un máximo de 200 contextos. Su clave
incluye identidad, empresa, permisos, capacidades, modo, zona y día local. Una
revisión privada de identidades y versiones de las tablas relevantes invalida
también ventas, saldos, reasignaciones y cambios de privacidad. Ese control se
calcula dentro de RLS antes de leer la caché; no se publican sus huellas. No se
comparte una transacción ni una promesa pendiente entre peticiones.

La copia del dispositivo usa `meta['panel:resumen']`, ligada a contexto, huella
de derechos y generación de lecturas. Retirar lecturas elimina esa copia y rota
`panel:generacion`, para que una respuesta en vuelo no la vuelva a guardar.
Una respuesta antigua no sustituye otra más reciente. La consulta reactiva puede
conservar un resumen vencido para identificarlo como última descarga sin red;
no modifica ventas, saldos ni outbox. No requiere una migración de esquema.

Al recibir 401 o 403 en la consulta se retira la copia de esa visita y se explica
la pérdida de acceso. Una instancia anterior no puede borrar una copia de otra
generación. La ruta rechaza usuarios o planes sin acceso antes de descargar el
módulo. La tabla de ventas y los vínculos operativos se recorren con teclado.

## Verificación y límites

`GET /api/v1/panel/resumen` devuelve una respuesta privada, con importes como
texto decimal, serie de hasta 31 días y vigencia explícita. No acepta una empresa
elegida por el cliente. La API usa una transacción RLS y recalcula sus indicadores;
el dispositivo solo guarda la respuesta pública validada.

Ejecuta `pnpm test:panel:api` para las integraciones y `pnpm e2e:panel` para las
vistas y PWA; ambos incluyen build. Los resultados de cierre, comandos sobre el
build vigente, capturas y medición están en [REGRESION_PANEL.md](REGRESION_PANEL.md).
La medición usa una siembra pequeña; rendimiento con volúmenes mayores y red
limitada conserva su revisión en T9.2. La revisión transversal de accesibilidad
de todas las pantallas permanece en T9.3.
