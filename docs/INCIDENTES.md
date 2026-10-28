# Procedimiento ante incidentes de seguridad

> **BORRADOR: requiere revisión de un abogado.** Este procedimiento es una guía operativa del MVP. No determina por sí mismo si existe una vulneración, una obligación de aviso o un plazo legal; cada caso requiere evaluación humana.

## Alcance y principios

Se usa cuando existe una sospecha o confirmación de acceso, pérdida, alteración, destrucción, disponibilidad o tratamiento no autorizado de información de Núcleo o de un negocio. El objetivo es contener el riesgo, preservar evidencia mínima, coordinar a las personas responsables y documentar decisiones sin ampliar la exposición de datos.

No copies contraseñas, tokens, llaves, contenidos completos de clientes ni archivos adjuntos en una descripción de incidente o en los logs. Usa identificadores, periodo, sistema afectado y un resumen mínimo. La tabla incidente_seguridad está aislada por empresa cuando corresponde; los casos globales exigen control operativo adicional.

## Registro del incidente en Núcleo

En Ajustes > Incidentes, una persona con privacidad.administrar puede registrar una descripción, severidad, fecha de detección y acciones. El caso inicia en estado abierto, puede pasar a contenido y se cierra solo con una acción documentada. Cada actualización requiere versión vigente; la creación usa una huella de intención para evitar duplicados si la respuesta se pierde.

notificado_en es una constancia de que una persona confirmó una comunicación externa coordinada. Registrar o actualizar un incidente no envía correo, push, WhatsApp ni mensajes a un negocio o a personas titulares. No se inventan incidentes de prueba en producción.

## Responsabilidades durante un caso

| Rol operativo                              | Responsabilidad mínima                                                                                |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Quien detecta                              | Detener la exposición si puede hacerlo sin borrar evidencia y escalar el caso.                        |
| Persona responsable de operación de Núcleo | Coordinar contención, investigación técnica, bitácora y comunicación con el negocio.                  |
| Persona responsable del negocio            | Definir con asesoría jurídica la atención a sus clientes y aprobar mensajes externos sobre sus datos. |
| Persona con revisión jurídica              | Valorar obligaciones, alcance, destinatarios, contenido y plazo de cualquier aviso.                   |

Una misma persona no debería aprobar y ejecutar por sí sola una medida que afecte producción cuando sea posible contar con una segunda revisión.

## Respuesta paso a paso

1. **Detectar y registrar.** Anota fecha y hora, origen del aviso, sistemas posiblemente afectados y severidad inicial. Conserva el identificador del incidente y la evidencia mínima necesaria.
2. **Contener.** Revoca sesiones o accesos comprometidos, retira una suscripción push, aísla un servicio o pausa una integración según el caso. No borres tablas, registros, respaldos ni evidencia para contener el evento.
3. **Preservar y evaluar.** Guarda logs protegidos y verifica qué empresas, categorías de datos, personas, periodo y operaciones pudieron verse afectados. Distingue hipótesis de hechos confirmados.
4. **Coordinar.** Informa al responsable operativo de Núcleo y al responsable del negocio afectado mediante un canal seguro. Revisa contratos, aviso de privacidad, obligaciones aplicables y si interviene un proveedor.
5. **Decidir la comunicación.** La evaluación jurídica y el negocio deciden si corresponde avisar al negocio, a personas titulares, a proveedores o a una autoridad. El sistema no sustituye esa decisión. Si se comunica, registra destinatario, canal, fecha, alcance y constancia sin incluir datos de más.
6. **Recuperar.** Corrige la causa, rota secretos comprometidos fuera del repositorio, valida acceso, RLS y registros. Una restauración sigue [RESTORE.md](../infra/backup/RESTORE.md) en un entorno aislado; no se sobreescribe una base existente.
7. **Cerrar y aprender.** Cierra solo cuando haya acciones documentadas, responsables y seguimiento. Registra las mejoras pendientes, realiza una revisión posterior y conserva el expediente con acceso restringido.

## Criterios de severidad inicial

| Severidad | Ejemplos de evaluación inicial                                                                          | Respuesta esperada                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Baja      | Evento aislado sin evidencia de acceso a datos y con contención inmediata.                              | Registrar, corregir y revisar tendencias.                                                               |
| Media     | Configuración incorrecta, cuenta comprometida o acceso posible cuyo alcance se investiga.               | Contener con prioridad, evaluar alcance y coordinar al negocio.                                         |
| Alta      | Evidencia de exposición, pérdida o acceso no autorizado que puede afectar a varias personas o empresas. | Contener de inmediato, preservar evidencia, escalar a operación y revisión jurídica antes de comunicar. |

La severidad puede cambiar al tener evidencia. Estas categorías no reemplazan un análisis de impacto ni fijan plazos legales.

## Límites técnicos que deben verificarse

- Las pruebas usan datos sintéticos y proveedores sustituidos; no prueban una comunicación externa real.
- Web Push y FCM se manejan sin contenido privado en el aviso. FCM permanece desactivado sin credenciales.
- Los respaldos propuestos se conservan aproximadamente 90 días mientras se valida la política. Un retiro operativo puede seguir presente hasta la caducidad del respaldo.
- La bitácora guarda identificadores y cambios mínimos, no secretos. El acceso se limita por empresa y permiso.

Antes de producción deben revisarse el directorio de responsables, contactos de emergencia, contratos con proveedores, clasificación de sistemas, plazos de notificación, ejercicios de restauración y mecanismos de comunicación. La referencia normativa de trabajo es el texto vigente de la [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf), consultado el 27 de octubre de 2026.
