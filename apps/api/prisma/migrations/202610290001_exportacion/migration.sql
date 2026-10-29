BEGIN;

CREATE TABLE public.exportacion (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  tipo text NOT NULL CHECK (tipo IN ('clientes', 'ventas', 'datos_de_cliente', 'empresa_completa')),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'lista', 'expirada')),
  archivo_id uuid,
  solicitada_por uuid NOT NULL,
  expira_en timestamptz(6) NOT NULL,
  CONSTRAINT exportacion_empresa_id_archivo_id_fkey FOREIGN KEY(empresa_id, archivo_id)
    REFERENCES public.archivo(empresa_id, id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT exportacion_empresa_id_solicitada_por_fkey FOREIGN KEY(empresa_id, solicitada_por)
    REFERENCES public.membresia(empresa_id, id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT exportacion_pkey PRIMARY KEY(empresa_id, id),
  CONSTRAINT exportacion_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id, creado_por)
    REFERENCES public.membresia(empresa_id, id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT exportacion_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id, actualizado_por)
    REFERENCES public.membresia(empresa_id, id) ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE INDEX exportacion_empresa_id_actualizado_en_id_idx ON public.exportacion(empresa_id, actualizado_en, id);
CREATE INDEX exportacion_empresa_id_estado_id_idx ON public.exportacion(empresa_id, estado, id);
CREATE INDEX exportacion_empresa_id_creado_por_idx ON public.exportacion(empresa_id, creado_por);
CREATE INDEX exportacion_empresa_id_actualizado_por_idx ON public.exportacion(empresa_id, actualizado_por);
CREATE INDEX exportacion_empresa_id_solicitada_por_idx ON public.exportacion(empresa_id, solicitada_por);
CREATE INDEX exportacion_empresa_id_archivo_id_idx ON public.exportacion(empresa_id, archivo_id);
CREATE INDEX exportacion_activos_idx ON public.exportacion(empresa_id, id) WHERE eliminado_en IS NULL;

SELECT public.habilitar_rls('public.exportacion'::regclass);

CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.exportacion
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

REVOKE ALL ON public.exportacion FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE ON public.exportacion TO nucleo_app;

COMMIT;
