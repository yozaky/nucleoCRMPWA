BEGIN;

CREATE TABLE public.importacion (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  tipo text NOT NULL CHECK (tipo IN ('clientes','productos')),
  archivo_id uuid NOT NULL,
  estado text NOT NULL DEFAULT 'cargada' CHECK (estado IN ('cargada','validada','aplicada','fallida')),
  total_filas integer NOT NULL DEFAULT 0 CHECK (total_filas >= 0),
  filas_ok integer NOT NULL DEFAULT 0 CHECK (filas_ok >= 0),
  filas_error integer NOT NULL DEFAULT 0 CHECK (filas_error >= 0),
  mapeo_columnas jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(mapeo_columnas)='object'),
  creada_por uuid NOT NULL,
  CONSTRAINT importacion_empresa_id_archivo_id_fkey FOREIGN KEY(empresa_id,archivo_id)
    REFERENCES public.archivo(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT importacion_empresa_id_creada_por_fkey FOREIGN KEY(empresa_id,creada_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT importacion_contadores_check CHECK (filas_ok::bigint + filas_error::bigint <= total_filas),
  CONSTRAINT importacion_validada_check CHECK (estado NOT IN ('validada','aplicada') OR filas_ok::bigint + filas_error::bigint = total_filas),
  CONSTRAINT importacion_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT importacion_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT importacion_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX importacion_empresa_id_actualizado_en_id_idx ON public.importacion(empresa_id,actualizado_en,id);
CREATE INDEX importacion_empresa_id_creado_por_idx ON public.importacion(empresa_id,creado_por);
CREATE INDEX importacion_empresa_id_actualizado_por_idx ON public.importacion(empresa_id,actualizado_por);
CREATE INDEX importacion_empresa_id_archivo_id_idx ON public.importacion(empresa_id,archivo_id);
CREATE INDEX importacion_empresa_id_creada_por_idx ON public.importacion(empresa_id,creada_por);
CREATE INDEX importacion_activos_idx ON public.importacion(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.importacion'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.importacion
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.importacion FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.importacion TO nucleo_app;

CREATE TABLE public.importacion_error (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  importacion_id uuid NOT NULL,
  fila integer NOT NULL CHECK (fila > 0),
  campo text CHECK (campo IS NULL OR length(btrim(campo)) BETWEEN 1 AND 200),
  mensaje text NOT NULL CHECK (length(btrim(mensaje)) BETWEEN 1 AND 10000),
  CONSTRAINT importacion_error_empresa_id_importacion_id_fkey FOREIGN KEY(empresa_id,importacion_id)
    REFERENCES public.importacion(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT importacion_error_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT importacion_error_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT importacion_error_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX importacion_error_empresa_id_actualizado_en_id_idx ON public.importacion_error(empresa_id,actualizado_en,id);
CREATE INDEX importacion_error_empresa_id_creado_por_idx ON public.importacion_error(empresa_id,creado_por);
CREATE INDEX importacion_error_empresa_id_actualizado_por_idx ON public.importacion_error(empresa_id,actualizado_por);
CREATE INDEX importacion_error_empresa_id_importacion_id_fila_id_idx ON public.importacion_error(empresa_id,importacion_id,fila,id);
CREATE INDEX importacion_error_activos_idx ON public.importacion_error(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.importacion_error'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.importacion_error
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.importacion_error FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.importacion_error TO nucleo_app;

COMMIT;
