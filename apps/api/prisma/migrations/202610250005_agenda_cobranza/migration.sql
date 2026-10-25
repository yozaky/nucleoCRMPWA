BEGIN;
-- Proyección global mínima: solo identificadores y marcas de programación.
CREATE TABLE nucleo_jobs.agenda_cobranza (
 empresa_id uuid PRIMARY KEY REFERENCES public.empresa(id) ON DELETE CASCADE,
 revisar_desde timestamptz NOT NULL DEFAULT now(), ultima_publicacion timestamptz
);
CREATE INDEX agenda_cobranza_pendiente_idx ON nucleo_jobs.agenda_cobranza(revisar_desde,empresa_id);
REVOKE ALL ON nucleo_jobs.agenda_cobranza FROM PUBLIC,nucleo_app;
GRANT SELECT,UPDATE ON nucleo_jobs.agenda_cobranza TO nucleo_app;
CREATE FUNCTION public.programar_cobranza() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE empresa uuid;
BEGIN
 IF TG_TABLE_NAME='empresa' THEN empresa=NEW.id; ELSE empresa=NEW.empresa_id; END IF;
 INSERT INTO nucleo_jobs.agenda_cobranza(empresa_id) VALUES(empresa)
 ON CONFLICT(empresa_id) DO UPDATE SET revisar_desde=now();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.programar_cobranza() FROM PUBLIC,nucleo_app;
CREATE TRIGGER cobranza_configurada AFTER INSERT OR UPDATE OF hora_aviso,dias_recordatorio,notificar_push ON public.config_cobranza FOR EACH ROW EXECUTE FUNCTION public.programar_cobranza();
CREATE TRIGGER cobranza_zona_actualizada AFTER UPDATE OF zona_horaria,estado ON public.empresa FOR EACH ROW EXECUTE FUNCTION public.programar_cobranza();
CREATE POLICY traslado_agenda_cobranza ON public.config_cobranza FOR SELECT TO nucleo_migrator USING(true);
INSERT INTO nucleo_jobs.agenda_cobranza(empresa_id) SELECT empresa_id FROM public.config_cobranza;
DROP POLICY traslado_agenda_cobranza ON public.config_cobranza;
SELECT nucleo_jobs.create_queue('cobranza_recordatorios','{"policy":"standard","partition":false,"retryLimit":5,"retryDelay":5,"retryBackoff":true,"expireInSeconds":120}'::jsonb);
COMMIT;
