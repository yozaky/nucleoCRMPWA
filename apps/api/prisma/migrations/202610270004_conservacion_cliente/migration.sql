BEGIN;
CREATE TABLE public.conservacion_cliente (
 id uuid PRIMARY KEY DEFAULT uuidv7(),empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
 cliente_id uuid NOT NULL,creado_por uuid NOT NULL,version integer NOT NULL DEFAULT 1 CHECK(version>0),
 creado_en timestamptz NOT NULL DEFAULT now(),actualizado_en timestamptz NOT NULL DEFAULT now(),
 fecha date NOT NULL,motivo text NOT NULL CHECK(length(motivo) BETWEEN 10 AND 2000),
 estado text NOT NULL DEFAULT 'programada' CHECK(estado IN('programada','cancelada','ejecutada')),
 revisada_en timestamptz NOT NULL DEFAULT now(),ejecutada_en timestamptz,
 UNIQUE(empresa_id,cliente_id),UNIQUE(empresa_id,id),
 CHECK((estado='ejecutada')=(ejecutada_en IS NOT NULL)),
 FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX conservacion_cliente_pendiente_idx ON public.conservacion_cliente(empresa_id,estado,fecha,id);
SELECT public.habilitar_rls('public.conservacion_cliente'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.conservacion_cliente FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.conservacion_cliente FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.conservacion_cliente TO nucleo_app;
COMMIT;
