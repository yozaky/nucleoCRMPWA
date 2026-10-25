BEGIN;
-- La identidad de la captura pertenece al libro inmutable y nunca se expone por REST.
ALTER TABLE public.movimiento_inventario ADD COLUMN solicitud_hash char(64)
 CHECK(solicitud_hash IS NULL OR solicitud_hash ~ '^[a-f0-9]{64}$');
COMMIT;
