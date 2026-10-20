-- Conserva la migración aplicada y completa el patrón de consultas operativas.
BEGIN;
CREATE INDEX nota_activos_idx ON public.nota(empresa_id,id) WHERE eliminado_en IS NULL;
CREATE INDEX tarea_activos_idx ON public.tarea(empresa_id,id) WHERE eliminado_en IS NULL;
CREATE INDEX oportunidad_activos_idx ON public.oportunidad(empresa_id,id) WHERE eliminado_en IS NULL;
COMMIT;
