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
