BEGIN;
ALTER TABLE public.nota_venta ADD COLUMN revision_alcance integer NOT NULL DEFAULT 1 CHECK(revision_alcance>0);
CREATE FUNCTION public.revisar_alcance_nota_venta() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
  NEW.revision_alcance := OLD.revision_alcance +
    CASE WHEN (NEW.cliente_id,NEW.vendedor_id) IS DISTINCT FROM (OLD.cliente_id,OLD.vendedor_id) THEN 1 ELSE 0 END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER alcance_nota_venta BEFORE UPDATE ON public.nota_venta
  FOR EACH ROW EXECUTE FUNCTION public.revisar_alcance_nota_venta();
REVOKE ALL ON FUNCTION public.revisar_alcance_nota_venta() FROM PUBLIC,nucleo_app;
COMMIT;
