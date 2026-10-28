# Privacidad y protección de datos

> **BORRADOR: requiere revisión de un abogado.** Este documento describe el alcance técnico actual de Núcleo y propone procedimientos operativos. No es un aviso de privacidad, no sustituye el análisis de cada negocio ni afirma cumplimiento legal.

## Propósito y alcance

Núcleo ayuda a un negocio a administrar clientes, ventas, cobros, inventario y seguimiento. Cada negocio determina las finalidades de los datos que captura y es responsable de atender a sus clientes. Núcleo trata esos datos por cuenta del negocio dentro del servicio; respecto de las personas usuarias de Núcleo, la operación de Núcleo es responsable de sus propios datos de cuenta.

La referencia de diseño es la [Ley Federal de Protección de Datos Personales en Posesión de los Particulares](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf), texto vigente consultado el 27 de octubre de 2026. Antes de operar en producción, una persona profesional en derecho debe revisar el aviso, las transferencias, los plazos, los contratos y la situación concreta de cada negocio.

## Inventario de datos y finalidades operativas

| Grupo                | Datos que puede contener                                                                                            | Uso dentro del MVP                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Cuenta y acceso      | Nombre, correo, teléfono opcional, contraseña derivada, sesiones, membresías y dispositivos                         | Registro, inicio de sesión, seguridad, cambio de empresa y soporte técnico.              |
| Negocio              | Nombre comercial, datos fiscales opcionales, zona horaria, plan y personas con acceso                               | Configurar la cuenta, límites, permisos y documentos del negocio.                        |
| Clientes y contactos | Nombre, datos de contacto, direcciones, datos fiscales opcionales, notas y preferencias de contacto                 | Relación comercial, cotizaciones, ventas, cobranza y seguimiento que el negocio indique. |
| Operación comercial  | Productos, documentos, partidas, pagos, movimientos de inventario y archivos adjuntos                               | Ejecutar la operación y conservar sus importes, folios y vínculos técnicos.              |
| Privacidad           | Avisos, constancias de entrega, consentimientos, solicitudes ARCO, eventos, bloqueos y programación de conservación | Evidenciar decisiones y atender acciones autorizadas por el negocio.                     |
| Seguridad            | Bitácora con acción, identificadores técnicos, IP truncada, solicitud e incidencias                                 | Investigar accesos, cambios e incidentes sin registrar secretos en los logs.             |

No se solicitan datos personales sensibles como parte de los formularios del MVP. No deben registrarse en notas, archivos o textos libres. Si un caso de negocio requiere tratarlos, se suspende la captura hasta contar con revisión jurídica, medidas de seguridad y una finalidad definida.

## Roles y acceso

La base de datos aplica RLS por empresa_id; la empresa de cada petición viene de la sesión, nunca del navegador. La API vuelve a comprobar permisos y la app solo muestra rutas que la sesión vigente puede usar.

| Acción                                                              | Dueño o dueña                  | Vendedor              | Caja o almacén         | Contador                          |
| ------------------------------------------------------------------- | ------------------------------ | --------------------- | ---------------------- | --------------------------------- |
| Administrar aviso, consentimientos, solicitudes ARCO y conservación | Sí, con privacidad.administrar | No                    | No                     | No                                |
| Consultar bitácora                                                  | Sí                             | No                    | No                     | Sí, con bitacora.ver              |
| Consultar datos comerciales autorizados                             | Según permisos del rol         | Según alcance vigente | Vista mínima permitida | Consulta y exportación autorizada |

El acceso a la bitácora y a una solicitud no autoriza modificar al cliente ni reenviar sus datos. Los registros de privacidad, incidentes y conservaciones usan versión para detectar una edición concurrente y se auditan sin cuerpos de credenciales, tokens ni contraseñas.

## Avisos, entrega y consentimiento

- El registro conserva la aceptación versionada de los documentos de Núcleo.
- En Ajustes > Aviso del negocio, la persona dueña prepara una propuesta simplificada e integral. Guardar conserva un borrador privado; publicar crea una copia pública explícita y retirarla corta el acceso público.
- La entrega del aviso a un cliente se registra aparte de la decisión por finalidad. Entregarlo no equivale a otorgar consentimiento.
- Los consentimientos conservan su finalidad, medio, versión del aviso y la fecha de revocación. Retirar contacto exige una decisión explícita de comunicaciones para reactivarlo; marketing o la finalidad principal no lo reactivan.

El aviso generado debe completarse con los datos reales del negocio, sus finalidades, medios de contacto, transferencias y mecanismos aplicables antes de compartirse con personas titulares.

## Solicitudes ARCO y acciones relacionadas

La bandeja privada permite registrar solicitudes de acceso, rectificación, cancelación, oposición y revocación para un cliente o una persona usuaria de esa misma empresa. La fecha que muestra el sistema es orientativa: parte del día siguiente, excluye fines de semana y usa PLAZO_ARCO_DIAS = 20. La persona que atiende debe revisar el calendario y registrar una ampliación justificada si corresponde; el sistema no decide por sí solo una obligación legal.

1. Registrar la solicitud con contacto, descripción y la persona titular.
2. Iniciar la atención y declarar la verificación de identidad. Núcleo no pide ni almacena identificaciones para hacerlo.
3. Revisar la fecha orientativa, documentar una ampliación única si se autoriza y conservar el historial de eventos.
4. Elegir y confirmar por separado la respuesta o la acción. Cerrar una solicitud no bloquea, exporta, avisa ni elimina datos automáticamente.
5. Registrar la resolución y comunicarla por el medio revisado por el negocio.

La exportación de acceso requiere una solicitud de acceso y la declaración de identidad verificada. Produce JSON y PDF legible con una proyección limitada del cliente y sus datos relacionados de la misma empresa. Excluye secretos, costos, autores, rutas de almacenamiento, textos libres, adjuntos y posibles datos de terceras personas; cada sección está limitada a 2,000 filas y rechaza el exceso en vez de truncarlo.

La oposición retira acepta_contacto y evita recordatorios posteriores. El bloqueo separa al cliente de la operación sin modificar dinero ni documentos. La rectificación se realiza con el formulario de cliente ya autorizado. Estas acciones requieren conexión, versión vigente y confirmación explícita.

## Conservación, bloqueo, anonimización y respaldos

> **BORRADOR: requiere revisión de un abogado.** No hay un plazo legal fijo codificado en Núcleo.

| Estado o conjunto                                                    | Comportamiento actual                                                                                                                                                               | Revisión necesaria                                                                       |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Datos operativos activos                                             | Permanecen mientras el negocio los usa para la finalidad declarada.                                                                                                                 | El negocio define y revisa su necesidad y fundamento de conservación.                    |
| Cliente bloqueado                                                    | No admite nuevas entregas ni consentimientos y deja de recibir contacto operativo.                                                                                                  | Confirmar el alcance de la cancelación y los plazos aplicables.                          |
| Conservación programada                                              | Requiere cliente bloqueado, fecha, motivo y revisión humana explícita; puede cancelarse con versión.                                                                                | Revisar el caso antes de dejar vencer la fecha.                                          |
| Anonimización operativa                                              | El worker retira identidad y contacto de cliente, contactos, direcciones, notas, tareas, oportunidades y actividad; conserva importes, folios, partidas, pagos y vínculos técnicos. | No equivale a eliminar toda evidencia ni resuelve obligaciones fiscales o contractuales. |
| Evidencia de privacidad y auditoría                                  | Solicitudes, consentimientos, bitácora y constancias quedan privadas después de la anonimización operativa.                                                                         | Definir plazo y base de conservación con asesoría jurídica.                              |
| Adjuntos, exportaciones, historial de sincronización y textos libres | No se retiran automáticamente por la anonimización actual.                                                                                                                          | Revisar uno por uno por posibles datos de terceros o exigencias de conservación.         |
| Respaldos                                                            | La política inicial de infraestructura propone alrededor de 90 días; un dato retirado puede persistir hasta que venza su respaldo.                                                  | Verificar restauraciones y aprobar la poda antes de automatizarla.                       |

Los respaldos usan pg_dump y un repositorio restic en el procedimiento de infraestructura. No se deben restaurar sobre una base existente ni fuera de un entorno aislado. Consulta [la guía de restauración](../infra/backup/RESTORE.md) y registra la fecha, el alcance y el resultado de cada prueba.

## Proveedores y transferencias por revisar

En desarrollo, PostgreSQL, el almacenamiento de archivos y el correo local pueden operar en la máquina de desarrollo. No implican que haya un proveedor externo activo. Antes de producción, el negocio y Núcleo deben mantener una lista real de encargados, contratos, ubicaciones y medidas aplicables.

| Componente posible                            | Datos que podría tratar                                      | Estado del MVP                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| VPS, Caddy y PostgreSQL                       | Datos de cuenta y de cada empresa alojados por la aplicación | Plantillas disponibles; sin despliegue realizado.                                                 |
| Correo SMTP                                   | Dirección de correo y contenido del mensaje transaccional    | En desarrollo se escribe en consola y tmp/correos; el proveedor real se configura aparte.         |
| Web Push y FCM                                | Suscripción o token del dispositivo y aviso genérico         | Web Push depende de una acción de la persona usuaria; FCM Android queda apagado sin credenciales. |
| Almacenamiento de archivos y respaldos restic | Archivos subidos y volcado cifrado                           | Disco local actual; el contrato prevé S3 y repositorio restic sin proveedor configurado.          |
| Cloudflare u otro DNS, CDN o proxy            | Dirección IP y tráfico de la aplicación                      | Opcional; no está configurado por el repositorio.                                                 |

No se agrega un proveedor ni se transfiere información a uno sin su revisión contractual, técnica y jurídica, además de actualizar el aviso aplicable.

## Procedimientos operativos

- **Nuevo aviso o cambio de finalidad:** revisar el texto con el responsable del negocio, guardar el borrador, publicar solo después de aprobación y registrar la entrega por el medio utilizado.
- **Solicitud ARCO:** usar la bandeja, documentar identidad y resolución; no enviar exportaciones ni ejecutar bloqueo por un nombre recibido en mensajería sin la verificación declarada.
- **Retiro de contacto o cancelación:** aplicar oposición o revocación primero. Para anonimizar, bloquear y programar una fecha con motivo y revisión; no se deben prometer borrado total desde la interfaz.
- **Incidente de seguridad:** seguir [el procedimiento de incidentes](INCIDENTES.md). Registrar el caso no envía avisos a ninguna persona.
- **Terminación del servicio:** antes de una baja, acordar con el negocio la exportación disponible, la ventana de conservación, el manejo de respaldos y la baja de accesos. No se eliminan datos por un cambio de plan.

## Evidencia y límites actuales

La regresión T8.4n verificó solicitudes ARCO, exportación limitada, bloqueo, oposición que corta recordatorios, conservación programada, anonimización que conserva importes y pruebas de aislamiento entre empresas. La evidencia técnica está en el commit 6b4dfa8 y en las suites pnpm test:privacidad:api y pnpm e2e:privacidad.

Quedan fuera de este documento la asesoría jurídica, la revisión de contratos con cada proveedor, la definición de plazos definitivos, la comunicación real de un incidente y la validación de una exportación completa al terminar un servicio. Deben resolverse antes de declarar una operación productiva.
