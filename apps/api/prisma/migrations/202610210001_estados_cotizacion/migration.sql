BEGIN;
CREATE FUNCTION public.validar_estado_cotizacion() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.estado IS DISTINCT FROM OLD.estado AND NOT (
  (OLD.estado='borrador' AND NEW.estado='enviada') OR
  (OLD.estado='enviada' AND NEW.estado IN ('aceptada','rechazada','vencida')) OR
  (OLD.estado='aceptada' AND NEW.estado='convertida')
 ) THEN
  RAISE EXCEPTION 'La transición de cotización no está permitida.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER estado_cotizacion BEFORE UPDATE OF estado ON public.cotizacion
 FOR EACH ROW EXECUTE FUNCTION public.validar_estado_cotizacion();
REVOKE ALL ON FUNCTION public.validar_estado_cotizacion() FROM PUBLIC,nucleo_app;
COMMIT;
