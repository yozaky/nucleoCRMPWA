-- Índices comunes de lectura activa, además de los de consulta documental.
BEGIN;
CREATE INDEX cotizacion_empresa_id_activos_idx ON public.cotizacion(empresa_id,id) WHERE eliminado_en IS NULL;
CREATE INDEX cotizacion_partida_empresa_id_activos_idx ON public.cotizacion_partida(empresa_id,id) WHERE eliminado_en IS NULL;
COMMIT;
