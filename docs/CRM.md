# CRM

T5.1 se entrega por partes: persistencia (a), notas REST (b), etapas y
oportunidades (c), tareas (d), actividades y línea de tiempo (e), plantillas (f)
y sincronización/cierre (g). Las vistas locales de notas de T4.4 no implican que
ya existiera una API de notas.

## Persistencia

La migración `202610200001_crm` añade `nota`, `tarea`, `oportunidad` y
`actividad`. Conserva `pipeline_etapa` y `plantilla_mensaje`, incluidos sus datos
iniciales de registro. Todas las relaciones de negocio y de actor usan
`(empresa_id, id)`; RLS está habilitado y forzado, incluso para el propietario.

Notas, tareas y oportunidades tienen baja lógica, versión automática y marcas
de campos para la sincronización posterior. Actividad es de solo agregado:
`nucleo_app` únicamente puede consultar y agregar; no actualizar ni eliminar.
No se conceden bajas físicas al rol API sobre ninguna de estas tablas. Los
índices comienzan por empresa e incluyen agenda, línea de tiempo y referencias.
Los importes se conservan como `NUMERIC(14,2)`; los contratos compartidos de
entidad existentes siguen siendo la fuente de verdad.

Aplicar y verificar, sin bases adicionales:

```text
pnpm db:migrate --test
pnpm db:migrate --dev
pnpm db:migrate --test
pnpm build
node --test --test-concurrency=1 scripts/crm-persistencia.integration.mjs
```

La prueba usa cuentas sintéticas y limpia únicamente sus empresas en
`nucleo_test`. Comprueba RLS sin contexto y entre dos empresas, claves cruzadas,
privilegios, restricciones, versiones, marcas y conservación de la siembra.
Esta entrega no activa endpoints avanzados, permisos nuevos ni escrituras en
la app; esos cierres siguen pendientes en el progreso.
