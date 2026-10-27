BEGIN;
CREATE TABLE public.aviso_negocio (
 id uuid PRIMARY KEY DEFAULT uuidv7(), empresa_id uuid NOT NULL UNIQUE REFERENCES public.empresa(id) ON DELETE RESTRICT,
 creado_en timestamptz NOT NULL DEFAULT now(), actualizado_en timestamptz NOT NULL DEFAULT now(),
 eliminado_en timestamptz, creado_por uuid, actualizado_por uuid, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 configuracion jsonb NOT NULL CHECK(jsonb_typeof(configuracion)='object' AND octet_length(configuracion::text)<=65536),
 publicacion jsonb CHECK(publicacion IS NULL OR (jsonb_typeof(publicacion)='object' AND publicacion->>'borrador'='true'
   AND publicacion->>'id'=id::text AND octet_length(publicacion::text)<=131072)),
 UNIQUE(empresa_id,id),
 FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX aviso_negocio_empresa_actualizado_idx ON public.aviso_negocio(empresa_id,actualizado_en,id);
SELECT public.habilitar_rls('public.aviso_negocio'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.aviso_negocio
 FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.aviso_negocio FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.aviso_negocio TO nucleo_app;

-- Como acceso_invitacion: localiza solo una publicación explícita, sin abrir la fila privada.
CREATE TABLE public.acceso_aviso_publico (
 aviso_id uuid PRIMARY KEY, empresa_id uuid NOT NULL, UNIQUE(empresa_id,aviso_id),
 FOREIGN KEY(empresa_id,aviso_id) REFERENCES public.aviso_negocio(empresa_id,id) ON DELETE CASCADE
);
REVOKE ALL ON public.acceso_aviso_publico FROM PUBLIC,nucleo_app;
GRANT SELECT ON public.acceso_aviso_publico TO nucleo_app;
CREATE FUNCTION public.indexar_aviso_publico() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.publicacion IS NOT NULL AND NEW.eliminado_en IS NULL THEN
   INSERT INTO public.acceso_aviso_publico(aviso_id,empresa_id) VALUES(NEW.id,NEW.empresa_id)
   ON CONFLICT(aviso_id) DO NOTHING;
 ELSE
   DELETE FROM public.acceso_aviso_publico WHERE aviso_id=NEW.id;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.indexar_aviso_publico() FROM PUBLIC,nucleo_app;
CREATE TRIGGER aviso_publicado AFTER INSERT OR UPDATE ON public.aviso_negocio
 FOR EACH ROW EXECUTE FUNCTION public.indexar_aviso_publico();
COMMIT;
