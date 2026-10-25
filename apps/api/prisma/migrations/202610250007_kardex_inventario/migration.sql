BEGIN;
CREATE INDEX movimiento_inventario_kardex_idx ON public.movimiento_inventario(empresa_id,almacen_id,producto_id,id);
COMMIT;
