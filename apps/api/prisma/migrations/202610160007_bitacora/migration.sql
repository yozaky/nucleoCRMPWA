BEGIN;

CREATE TABLE public.bitacora_auditoria (
  id bigserial PRIMARY KEY,
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  usuario_id uuid REFERENCES public.usuario(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  dispositivo_id uuid,
  accion text NOT NULL CHECK (accion IN ('crear','actualizar','eliminar','exportar','login','login_fallido','cambio_rol','cambio_plan','arco','consultar')),
  entidad_tipo varchar(80),
  entidad_id uuid,
  cambios jsonb CHECK (cambios IS NULL OR (jsonb_typeof(cambios)='object' AND octet_length(cambios::text)<=10000)),
  ip_truncada varchar(64),
  request_id varchar(100),
  ocurrio_en timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT bitacora_auditoria_empresa_id_id_key UNIQUE(empresa_id,id),
  CONSTRAINT bitacora_auditoria_empresa_id_usuario_id_fkey FOREIGN KEY(empresa_id,usuario_id)
    REFERENCES public.membresia(empresa_id,usuario_id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT bitacora_auditoria_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT bitacora_auditoria_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT bitacora_auditoria_usuario_id_dispositivo_id_fkey FOREIGN KEY(usuario_id,dispositivo_id)
    REFERENCES public.dispositivo(usuario_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT bitacora_auditoria_dispositivo_check CHECK (dispositivo_id IS NULL OR usuario_id IS NOT NULL)
);
CREATE INDEX bitacora_auditoria_empresa_id_ocurrio_en_id_idx ON public.bitacora_auditoria(empresa_id,ocurrio_en,id);
CREATE INDEX bitacora_auditoria_empresa_id_usuario_id_id_idx ON public.bitacora_auditoria(empresa_id,usuario_id,id);
CREATE INDEX bitacora_auditoria_empresa_id_accion_id_idx ON public.bitacora_auditoria(empresa_id,accion,id);
CREATE INDEX bitacora_auditoria_empresa_id_entidad_tipo_entidad_id_id_idx ON public.bitacora_auditoria(empresa_id,entidad_tipo,entidad_id,id);
SELECT public.habilitar_rls('public.bitacora_auditoria'::regclass);

-- Revoca también privilegios por omisión: la API nunca actualiza, borra ni trunca el libro.
REVOKE ALL ON public.bitacora_auditoria FROM PUBLIC, nucleo_app;
GRANT INSERT, SELECT ON public.bitacora_auditoria TO nucleo_app;
REVOKE ALL ON SEQUENCE public.bitacora_auditoria_id_seq FROM PUBLIC, nucleo_app;
GRANT USAGE ON SEQUENCE public.bitacora_auditoria_id_seq TO nucleo_app;
COMMIT;
