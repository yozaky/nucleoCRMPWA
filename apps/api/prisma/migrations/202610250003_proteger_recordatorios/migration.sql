BEGIN;
CREATE FUNCTION public.proteger_config_cobranza() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF (NEW.empresa_id,NEW.id,NEW.creado_en,NEW.creado_por,NEW.eliminado_en)
 IS DISTINCT FROM (OLD.empresa_id,OLD.id,OLD.creado_en,OLD.creado_por,OLD.eliminado_en) THEN
  RAISE EXCEPTION 'La configuración conserva su identidad.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.proteger_recordatorio_cobro() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['estado','atendido_en','actualizado_en','version','actualizado_por'])
 IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['estado','atendido_en','actualizado_en','version','actualizado_por']) THEN
  RAISE EXCEPTION 'El recordatorio conserva sus referencias y captura.' USING ERRCODE='23514';
 END IF;
 IF (OLD.estado IN ('enviado','omitido') AND NEW.estado<>OLD.estado)
 OR (OLD.estado='enviado' AND NEW.atendido_en IS DISTINCT FROM OLD.atendido_en) THEN
  RAISE EXCEPTION 'Un recordatorio atendido conserva su historia.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER config_cobranza_protegida BEFORE UPDATE ON public.config_cobranza FOR EACH ROW EXECUTE FUNCTION public.proteger_config_cobranza();
CREATE TRIGGER recordatorio_cobro_protegido BEFORE UPDATE ON public.recordatorio_cobro FOR EACH ROW EXECUTE FUNCTION public.proteger_recordatorio_cobro();
REVOKE ALL ON FUNCTION public.proteger_config_cobranza(),public.proteger_recordatorio_cobro() FROM PUBLIC,nucleo_app;
COMMIT;
