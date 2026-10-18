BEGIN;

ALTER TABLE public.impuesto
  ADD COLUMN creado_en timestamptz(6) NOT NULL DEFAULT now(),
  ADD COLUMN actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  ADD COLUMN eliminado_en timestamptz(6),
  ADD COLUMN creado_por uuid,
  ADD COLUMN actualizado_por uuid,
  ADD COLUMN version integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT impuesto_version_check CHECK(version > 0),
  ADD CONSTRAINT impuesto_global_metadatos_check CHECK (
    empresa_id IS NOT NULL OR
    (eliminado_en IS NULL AND creado_por IS NULL AND actualizado_por IS NULL)
  ),
  ADD CONSTRAINT impuesto_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT impuesto_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE INDEX impuesto_empresa_id_actualizado_en_id_idx ON public.impuesto(empresa_id,actualizado_en,id);
CREATE INDEX impuesto_empresa_id_creado_por_idx ON public.impuesto(empresa_id,creado_por);
CREATE INDEX impuesto_empresa_id_actualizado_por_idx ON public.impuesto(empresa_id,actualizado_por);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.impuesto
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

-- Se conserva la lectura mixta para descargar también las retiradas de la propia empresa.
-- Solo el migrador puede eliminar físicamente; la API conserva evidencia y referencias.
DROP POLICY eliminar_propia ON public.impuesto;
REVOKE DELETE ON public.impuesto FROM nucleo_app;

COMMIT;
