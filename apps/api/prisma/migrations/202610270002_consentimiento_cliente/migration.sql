BEGIN;
ALTER TABLE public.consentimiento ALTER COLUMN usuario_id DROP NOT NULL;
ALTER TABLE public.consentimiento ADD COLUMN cliente_id uuid;
ALTER TABLE public.consentimiento ADD CONSTRAINT consentimiento_persona_check CHECK((cliente_id IS NULL)<>(usuario_id IS NULL));
ALTER TABLE public.consentimiento ADD CONSTRAINT consentimiento_empresa_id_cliente_id_fkey
 FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT;
CREATE INDEX consentimiento_empresa_id_cliente_id_id_idx ON public.consentimiento(empresa_id,cliente_id,id);
CREATE OR REPLACE FUNCTION public.validar_aviso_empresa() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.aviso_privacidad_version WHERE id=NEW.aviso_version_id
   AND (empresa_id=NEW.empresa_id OR (NEW.cliente_id IS NULL AND empresa_id IS NULL))) THEN
   RAISE foreign_key_violation USING MESSAGE='El aviso no corresponde a esta persona y empresa.';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER aviso_de_empresa ON public.consentimiento;
CREATE TRIGGER aviso_de_empresa BEFORE INSERT OR UPDATE ON public.consentimiento
 FOR EACH ROW EXECUTE FUNCTION public.validar_aviso_empresa();
ALTER TABLE public.aviso_privacidad_version ADD CONSTRAINT aviso_privacidad_version_empresa_id_id_key UNIQUE(empresa_id,id);
CREATE TABLE public.entrega_aviso (
 id uuid PRIMARY KEY DEFAULT uuidv7(),empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
 cliente_id uuid NOT NULL,aviso_version_id uuid NOT NULL,medio text NOT NULL CHECK(medio IN('app','verbal','formulario','importado')),
 entregado_en timestamptz NOT NULL DEFAULT now(),registrado_por uuid NOT NULL,
 UNIQUE(empresa_id,id),
 FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,aviso_version_id) REFERENCES public.aviso_privacidad_version(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,registrado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX entrega_aviso_empresa_id_cliente_id_id_idx ON public.entrega_aviso(empresa_id,cliente_id,id);
SELECT public.habilitar_rls('public.entrega_aviso'::regclass);
REVOKE ALL ON public.entrega_aviso FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT ON public.entrega_aviso TO nucleo_app;
COMMIT;
