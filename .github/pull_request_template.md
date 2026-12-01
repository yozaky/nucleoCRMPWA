## Cambio

Tarea: Tn.n

Describe el problema, el comportamiento resultante y cómo verificarlo.

## Imágenes (opcional)

<!-- Arrastra una imagen debajo de este comentario o usa el botón para adjuntar archivos. Revisa que se vea en la vista previa. Si no aplica, elimina esta sección. -->

## Verificación

- [ ] `pnpm lint`, `pnpm typecheck`, las pruebas de lo tocado y `pnpm check:emoji` pasan.
- [ ] No hay secretos, datos reales ni emojis; los textos de la interfaz están en español de México.
- [ ] Si es interfaz: funciona en claro y oscuro, en móvil y escritorio, y hay capturas en `docs/capturas/<tarea>/`.
- [ ] Si toca datos de negocio: tiene RLS, pruebas de fuga y respeta permisos, capacidades y límites.
- [ ] Si aplica: funciona sin conexión y está en la sincronización.
- [ ] La API está documentada en OpenAPI y el `README` o `docs/` reflejan el cambio.
- [ ] `docs/PROGRESO.md` actualizado y commit hecho con `[Tn.n]`.

Indica qué puntos no aplican y explica cualquier verificación pendiente.

## Pruebas obligatorias que correspondan

- [ ] Reglas puras: impuestos, totales, saldos, folios, límites y conversiones.
- [ ] Aislamiento entre empresas en cada endpoint, permisos por rol y capacidades del plan.
- [ ] Sincronización: repetición, conflicto de versión y folio asignado.
- [ ] Pagos: abonos, múltiples notas, saldos y cancelaciones.
- [ ] Flujo completo: registro, cliente, cotización, PDF, nota de venta y pago.
- [ ] Operación sin conexión y reconexión sin duplicados.
- [ ] Migraciones sobre una base vacía en CI.
- [ ] Contraste, teclado y accesibilidad en ambos temas.

Adjunta los comandos ejecutados y sus resultados. Si cambia el rendimiento, registra las mediciones y presupuestos de la sección 14 de `AGENTS.md`.
