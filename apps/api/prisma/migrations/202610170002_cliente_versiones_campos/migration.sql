BEGIN;
ALTER TABLE public.cliente ADD COLUMN versiones_campos jsonb NOT NULL DEFAULT '{}'
  CHECK (jsonb_typeof(versiones_campos)='object');

CREATE FUNCTION public.estampar_campos_cliente() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  campo text;
  marcas jsonb := '{}';
  campos text[] := ARRAY['tipo','nombre','razon_social','rfc','regimen_fiscal',
    'cp_fiscal','uso_cfdi_defecto','correo','telefono','whatsapp','ciclo',
    'responsable_id','limite_credito','dias_credito','acepta_contacto'];
BEGIN
  FOREACH campo IN ARRAY campos LOOP
    IF TG_OP='INSERT' THEN
      marcas := marcas || jsonb_build_object(campo,NEW.version);
    ELSIF (to_jsonb(NEW)->campo) IS DISTINCT FROM (to_jsonb(OLD)->campo) THEN
      marcas := marcas || jsonb_build_object(campo,OLD.version+1);
    ELSE
      marcas := marcas || jsonb_build_object(campo,COALESCE((OLD.versiones_campos->>campo)::integer,OLD.version));
    END IF;
  END LOOP;
  NEW.versiones_campos := marcas;
  RETURN NEW;
END;
$$;
-- PostgreSQL ejecuta triggers del mismo tipo por nombre; después de version_actualizada.
CREATE TRIGGER zz_versiones_campos_cliente BEFORE INSERT OR UPDATE ON public.cliente
  FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_cliente();
REVOKE ALL ON FUNCTION public.estampar_campos_cliente() FROM PUBLIC,nucleo_app;
COMMIT;
