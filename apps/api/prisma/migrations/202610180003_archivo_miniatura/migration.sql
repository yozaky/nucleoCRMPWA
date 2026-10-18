BEGIN;

ALTER TABLE public.archivo
  ADD COLUMN miniatura_ruta_storage text,
  ADD COLUMN miniatura_tamano_bytes bigint,
  ADD COLUMN miniatura_sha256 char(64),
  ADD CONSTRAINT archivo_miniatura_completa_check CHECK (
    num_nonnulls(miniatura_ruta_storage, miniatura_tamano_bytes, miniatura_sha256) IN (0, 3)
  ),
  ADD CONSTRAINT archivo_miniatura_imagen_check CHECK (
    miniatura_ruta_storage IS NULL OR (
      categoria = 'producto' AND mime = 'image/webp'
      AND tamano_bytes BETWEEN 1 AND 153600
      AND miniatura_tamano_bytes BETWEEN 1 AND 30720
      AND miniatura_sha256 ~ '^[a-f0-9]{64}$'
      AND miniatura_ruta_storage <> ruta_storage
      AND ruta_storage ~ ('^' || empresa_id::text || '/[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$')
      AND miniatura_ruta_storage ~ ('^' || empresa_id::text || '/[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$')
    )
  );

CREATE INDEX archivo_empresa_id_ruta_storage_idx ON public.archivo(empresa_id,ruta_storage);
CREATE INDEX archivo_empresa_id_miniatura_ruta_storage_idx ON public.archivo(empresa_id,miniatura_ruta_storage)
  WHERE miniatura_ruta_storage IS NOT NULL;

COMMIT;
