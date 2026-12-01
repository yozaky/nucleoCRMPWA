BEGIN;
ALTER TABLE public.reversion_cobro_stripe
  ADD COLUMN revisado_en timestamptz,
  ADD COLUMN revisado_por uuid,
  ADD COLUMN motivo_revision text,
  ADD CONSTRAINT reversion_cobro_stripe_revision_check CHECK (
    num_nonnulls(revisado_en, revisado_por, motivo_revision) IN (0, 3)
    AND (revisado_en IS NULL OR revisado_en >= creado_en)
    AND (motivo_revision IS NULL OR length(btrim(motivo_revision)) BETWEEN 10 AND 500)
  );
CREATE INDEX reversion_cobro_stripe_pendientes_idx
  ON public.reversion_cobro_stripe (empresa_id, id) WHERE revisado_en IS NULL;
GRANT UPDATE (revisado_en, revisado_por, motivo_revision) ON public.reversion_cobro_stripe TO nucleo_app;
COMMIT;
