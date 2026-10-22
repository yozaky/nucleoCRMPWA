BEGIN;

-- Proyección técnica global: solo identifica empresas pendientes de revisión.
CREATE TABLE nucleo_jobs.revision_cotizacion (
  empresa_id uuid PRIMARY KEY REFERENCES public.empresa(id) ON DELETE CASCADE,
  revisar_desde timestamptz NOT NULL DEFAULT now(),
  ultima_publicacion timestamptz
);
CREATE INDEX revision_cotizacion_pendiente_idx
  ON nucleo_jobs.revision_cotizacion(revisar_desde, empresa_id);
REVOKE ALL ON nucleo_jobs.revision_cotizacion FROM PUBLIC, nucleo_app;
GRANT SELECT, UPDATE ON nucleo_jobs.revision_cotizacion TO nucleo_app;

-- NEW no consulta ni expone datos de otras empresas. No admite invocación directa.
CREATE FUNCTION public.programar_revision_cotizacion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  INSERT INTO nucleo_jobs.revision_cotizacion(empresa_id) VALUES (NEW.id)
  ON CONFLICT (empresa_id) DO UPDATE SET revisar_desde=now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.programar_revision_cotizacion() FROM PUBLIC, nucleo_app;
CREATE TRIGGER revision_cotizacion_programada
  AFTER INSERT OR UPDATE OF zona_horaria, estado ON public.empresa
  FOR EACH ROW EXECUTE FUNCTION public.programar_revision_cotizacion();

CREATE POLICY traslado_revision ON public.empresa FOR SELECT TO nucleo_migrator USING (true);
INSERT INTO nucleo_jobs.revision_cotizacion(empresa_id) SELECT id FROM public.empresa;
DROP POLICY traslado_revision ON public.empresa;

SELECT nucleo_jobs.create_queue('cotizaciones_vencer',
  '{"policy":"standard","partition":false,"retryLimit":5,"retryDelay":5,"retryBackoff":true,"expireInSeconds":120}'::jsonb);

CREATE INDEX cotizacion_vencimiento_pendiente_idx ON public.cotizacion(empresa_id, vigencia_hasta, id)
  WHERE eliminado_en IS NULL AND estado='enviada';
COMMIT;
