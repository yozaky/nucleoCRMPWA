# Panel del negocio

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
derechos actuales. La copia en el dispositivo indicará su fecha y si está vencida;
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

T8.1b fija el contrato. Las consultas, caché y vistas se incorporan en las partes
registradas en TAREAS.md; no se consideran terminadas antes de sus pruebas.
