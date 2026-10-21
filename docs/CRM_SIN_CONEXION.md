# CRM sin conexión

T5.3 se implementa en once entregas secuenciales por su alcance. La API y las
lecturas locales existentes se conservan. Cada escritura confirma en una sola
transacción Dexie el registro y su operación, con referencias a los padres.
El servidor vuelve a comprobar sesión, empresa, permisos y capacidad al recibirla.

Notas, tareas y actividad solo se agregan por sync. Completar una tarea requiere
conexión y confirmación previa de su alta. Las oportunidades admiten cambios por
campo; etapa/motivo forman un solo comando y el borrado prevalece.

Verificación por entrega: `pnpm lint`, `pnpm typecheck`, `pnpm --filter app test`
y `pnpm check:emoji`. El cierre agrega compilación y E2E con NestJS/PostgreSQL.
Los resultados específicos quedan en `PROGRESO.md`.

Los formularios leen de Dexie y muestran Pendiente de enviar hasta la confirmación.
El alta del cliente o de una oportunidad se envía antes que sus hijos. Reintentar
una falla de conexión conserva el mismo `op_id`; los rechazos y conflictos quedan
en Pendientes por revisar con la copia del servidor y la propuesta conservada.

Una sesión restaurada únicamente para consulta mantiene esa restricción. La
captura sin red usa una sesión previamente verificada que sigue abierta; no se
extiende la vigencia de credenciales ni se guardan tokens en IndexedDB.

Pruebas de cierre, después de `pnpm build`:

- `node scripts/crm-notas-offline.e2e.mjs --capturas`
- `node scripts/crm-tareas-offline.e2e.mjs --capturas`
- `node scripts/crm-oportunidades-offline.e2e.mjs --capturas`
- `node scripts/crm-offline.e2e.mjs`
- `node scripts/crm-ui.e2e.mjs`

Los primeros tres recorren tres tamaños y ambos temas con axe. El recorrido
integral crea cliente, etiqueta, nota y tarea sin red; pierde deliberadamente una
respuesta después del commit del servidor y comprueba la repetición del mismo
lote y un solo registro final por alta. CI incluye estos recorridos.
