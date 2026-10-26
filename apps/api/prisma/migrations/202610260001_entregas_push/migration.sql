BEGIN;
ALTER TABLE public.push_suscripcion ADD COLUMN registrada_en timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX push_dispositivo_tipo_activo_idx ON public.push_suscripcion(dispositivo_id,tipo) WHERE activa;
CREATE TABLE public.notificacion_entrega (
 empresa_id uuid NOT NULL, notificacion_id uuid NOT NULL, push_suscripcion_id uuid NOT NULL,
 estado text NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','enviada','omitida','agotada')),
 intentos integer NOT NULL DEFAULT 0 CHECK(intentos BETWEEN 0 AND 5),
 proximo_intento timestamptz NOT NULL DEFAULT now(), enviada_en timestamptz,
 PRIMARY KEY(empresa_id,notificacion_id,push_suscripcion_id),
 FOREIGN KEY(empresa_id,notificacion_id) REFERENCES public.notificacion(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(push_suscripcion_id) REFERENCES public.push_suscripcion(id) ON DELETE RESTRICT,
 CHECK((estado='enviada')=(enviada_en IS NOT NULL))
);
SELECT public.habilitar_rls('public.notificacion_entrega'::regclass);
REVOKE ALL ON public.notificacion_entrega FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.notificacion_entrega TO nucleo_app;
CREATE INDEX notificacion_entrega_pendiente_idx ON public.notificacion_entrega(empresa_id,estado,proximo_intento);
CREATE FUNCTION public.validar_destinatario_entrega() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.notificacion n JOIN public.push_suscripcion p ON p.id=NEW.push_suscripcion_id
 JOIN public.dispositivo d ON d.id=p.dispositivo_id
 WHERE n.empresa_id=NEW.empresa_id AND n.id=NEW.notificacion_id AND n.usuario_id=d.usuario_id)
 THEN RAISE EXCEPTION 'La entrega no corresponde al destinatario.' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (OLD.empresa_id,OLD.notificacion_id,OLD.push_suscripcion_id) IS DISTINCT FROM (NEW.empresa_id,NEW.notificacion_id,NEW.push_suscripcion_id)
 THEN RAISE EXCEPTION 'La identidad de la entrega no cambia.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validar_destinatario_entrega() FROM PUBLIC,nucleo_app;
CREATE TRIGGER entrega_destinatario BEFORE INSERT OR UPDATE ON public.notificacion_entrega FOR EACH ROW EXECUTE FUNCTION public.validar_destinatario_entrega();
-- Proyección de programación: solo empresas y marcas; no contiene destinatarios o payloads.
CREATE TABLE nucleo_jobs.agenda_push (
 empresa_id uuid PRIMARY KEY REFERENCES public.empresa(id) ON DELETE CASCADE,
 revisar_desde timestamptz NOT NULL DEFAULT now(), ultima_publicacion timestamptz
);
CREATE INDEX agenda_push_pendiente_idx ON nucleo_jobs.agenda_push(revisar_desde,empresa_id);
REVOKE ALL ON nucleo_jobs.agenda_push FROM PUBLIC,nucleo_app;
GRANT SELECT,UPDATE ON nucleo_jobs.agenda_push TO nucleo_app;
CREATE FUNCTION public.programar_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 INSERT INTO nucleo_jobs.agenda_push(empresa_id) VALUES(NEW.empresa_id)
 ON CONFLICT(empresa_id) DO UPDATE SET revisar_desde=LEAST(nucleo_jobs.agenda_push.revisar_desde,now());
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.programar_push() FROM PUBLIC,nucleo_app;
CREATE TRIGGER notificacion_programada AFTER INSERT ON public.notificacion FOR EACH ROW EXECUTE FUNCTION public.programar_push();
CREATE POLICY traslado_agenda_push ON public.notificacion FOR SELECT TO nucleo_migrator USING(true);
INSERT INTO nucleo_jobs.agenda_push(empresa_id) SELECT DISTINCT empresa_id FROM public.notificacion;
DROP POLICY traslado_agenda_push ON public.notificacion;
SELECT nucleo_jobs.create_queue('notificaciones_push','{"policy":"standard","partition":false,"retryLimit":5,"retryDelay":5,"retryBackoff":true,"expireInSeconds":120}'::jsonb);
COMMIT;
