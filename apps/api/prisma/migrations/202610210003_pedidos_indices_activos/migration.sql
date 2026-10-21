BEGIN;
CREATE INDEX pedido_empresa_id_activos_idx ON public.pedido(empresa_id,id) WHERE eliminado_en IS NULL;
CREATE INDEX pedido_partida_empresa_id_activos_idx ON public.pedido_partida(empresa_id,id) WHERE eliminado_en IS NULL;
COMMIT;
