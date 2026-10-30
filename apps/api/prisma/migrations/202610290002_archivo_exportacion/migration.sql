BEGIN;

ALTER TABLE public.archivo DROP CONSTRAINT archivo_categoria_check;
ALTER TABLE public.archivo ADD CONSTRAINT archivo_categoria_check
  CHECK (categoria IN ('logo', 'producto', 'comprobante', 'importacion', 'pdf', 'exportacion'));

COMMIT;

