BEGIN;
-- Huella privada de la solicitud: evita reutilizar una operación con otra captura.
ALTER TABLE public.operacion_sync ADD COLUMN solicitud_hash char(64)
 CHECK(solicitud_hash IS NULL OR solicitud_hash ~ '^[a-f0-9]{64}$');
COMMIT;
