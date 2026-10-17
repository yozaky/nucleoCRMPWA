BEGIN;

-- Localización de autenticación: únicamente hash e identificadores, sin abrir la tabla de negocio.
CREATE TABLE public.acceso_invitacion (
  invitacion_id uuid PRIMARY KEY,
  empresa_id uuid NOT NULL,
  token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT acceso_invitacion_empresa_id_invitacion_id_fkey
    FOREIGN KEY (empresa_id,invitacion_id) REFERENCES public.invitacion (empresa_id,id)
    ON DELETE CASCADE ON UPDATE NO ACTION
);
CREATE INDEX acceso_invitacion_empresa_id_invitacion_id_idx ON public.acceso_invitacion (empresa_id,invitacion_id);
REVOKE ALL ON public.acceso_invitacion FROM PUBLIC, nucleo_app;
GRANT SELECT ON public.acceso_invitacion TO nucleo_app;

CREATE FUNCTION public.indexar_acceso_invitacion() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.acceso_invitacion (invitacion_id,empresa_id,token_hash)
    VALUES (NEW.id,NEW.empresa_id,NEW.token_hash)
    ON CONFLICT (invitacion_id) DO UPDATE
      SET empresa_id=EXCLUDED.empresa_id,token_hash=EXCLUDED.token_hash;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.indexar_acceso_invitacion() FROM PUBLIC, nucleo_app;
CREATE TRIGGER acceso_invitacion_indexado AFTER INSERT OR UPDATE ON public.invitacion
  FOR EACH ROW EXECUTE FUNCTION public.indexar_acceso_invitacion();

-- La política temporal solo existe dentro de esta migración atómica y solo para su dueño.
CREATE POLICY traslado_invitaciones ON public.invitacion FOR SELECT TO nucleo_migrator USING (true);
INSERT INTO public.acceso_invitacion (invitacion_id,empresa_id,token_hash)
  SELECT id,empresa_id,token_hash FROM public.invitacion;
DROP POLICY traslado_invitaciones ON public.invitacion;
COMMIT;
