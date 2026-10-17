BEGIN;

CREATE TABLE public.cliente (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  tipo text NOT NULL CHECK (tipo IN ('persona','empresa')),
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 200),
  razon_social text CHECK (razon_social IS NULL OR length(btrim(razon_social)) BETWEEN 1 AND 200),
  rfc varchar(13),
  regimen_fiscal varchar(3) CHECK (regimen_fiscal IS NULL OR regimen_fiscal ~ '^[0-9]{3}$'),
  cp_fiscal varchar(5) CHECK (cp_fiscal IS NULL OR cp_fiscal ~ '^[0-9]{5}$'),
  uso_cfdi_defecto varchar(4) CHECK (uso_cfdi_defecto IS NULL OR uso_cfdi_defecto ~ '^[A-Z]{1,2}[0-9]{2}$'),
  correo citext CHECK (correo IS NULL OR length(correo) <= 254),
  telefono text CHECK (telefono IS NULL OR telefono ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp text CHECK (whatsapp IS NULL OR whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  origen text NOT NULL DEFAULT 'manual' CHECK (origen IN ('manual','importacion')),
  ciclo text NOT NULL DEFAULT 'prospecto' CHECK (ciclo IN ('prospecto','cliente','inactivo')),
  responsable_id uuid,
  limite_credito numeric(14,2) CHECK (limite_credito >= 0),
  dias_credito integer NOT NULL DEFAULT 0 CHECK (dias_credito >= 0),
  saldo_cache numeric(14,2) NOT NULL DEFAULT 0,
  acepta_contacto boolean NOT NULL DEFAULT true,
  aviso_entregado_en timestamptz(6),
  bloqueado_en timestamptz(6),
  anonimizado_en timestamptz(6),
  CONSTRAINT cliente_empresa_id_id_key UNIQUE(empresa_id,id),
  CONSTRAINT cliente_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT cliente_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT cliente_empresa_id_responsable_id_fkey FOREIGN KEY(empresa_id,responsable_id)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX cliente_empresa_id_actualizado_en_id_idx ON public.cliente(empresa_id,actualizado_en,id);
CREATE INDEX cliente_empresa_id_responsable_id_id_idx ON public.cliente(empresa_id,responsable_id,id);
CREATE INDEX cliente_empresa_id_creado_por_idx ON public.cliente(empresa_id,creado_por);
CREATE INDEX cliente_empresa_id_actualizado_por_idx ON public.cliente(empresa_id,actualizado_por);
CREATE INDEX cliente_activos_idx ON public.cliente(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.cliente'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.cliente
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.cliente FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cliente TO nucleo_app;

CREATE TABLE public.operacion_sync (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  op_id uuid NOT NULL,
  dispositivo_id uuid REFERENCES public.dispositivo(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  tipo varchar(80) NOT NULL CHECK (tipo ~ '^[a-z_]+\.[a-z_]+$'),
  entidad_tipo varchar(80) NOT NULL CHECK (entidad_tipo ~ '^[a-z_]+$'),
  entidad_id uuid NOT NULL,
  resultado text NOT NULL CHECK (resultado IN ('ok','duplicada','conflicto','rechazada')),
  codigo_error text,
  resultado_json jsonb,
  recibida_en timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT operacion_sync_pkey PRIMARY KEY(empresa_id,op_id),
  CONSTRAINT operacion_sync_empresa_id_id_key UNIQUE(empresa_id,id),
  CONSTRAINT operacion_sync_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT operacion_sync_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT operacion_sync_correspondencia_tipo_check CHECK (split_part(tipo,'.',1)=entidad_tipo),
  CONSTRAINT operacion_sync_codigo_check CHECK (
    (resultado IN ('ok','duplicada') AND codigo_error IS NULL) OR
    (resultado='conflicto' AND codigo_error IS NOT NULL AND codigo_error='VERSION_CONFLICT') OR
    (resultado='rechazada' AND codigo_error IS NOT NULL AND codigo_error IN
      ('VALIDACION','SIN_PERMISO','NO_ENCONTRADO','CAPACIDAD_NO_DISPONIBLE','LIMITE_DEL_PLAN','ESTADO_INVALIDO'))
  ),
  CONSTRAINT operacion_sync_resultado_json_check CHECK (resultado_json IS NULL OR COALESCE((
    jsonb_typeof(resultado_json)='object' AND
    resultado_json ?& ARRAY['op_id','estado','entidad','entidad_id'] AND
    resultado_json->>'op_id'=op_id::text AND resultado_json->>'estado'=resultado AND
    resultado_json->>'entidad'=entidad_tipo AND resultado_json->>'entidad_id'=entidad_id::text AND
    (codigo_error IS NULL OR (resultado_json ? 'code' AND resultado_json->>'code'=codigo_error))
  ),false))
);
CREATE INDEX operacion_sync_empresa_id_recibida_en_op_id_idx ON public.operacion_sync(empresa_id,recibida_en,op_id);
CREATE INDEX operacion_sync_empresa_id_entidad_tipo_entidad_id_idx ON public.operacion_sync(empresa_id,entidad_tipo,entidad_id);
CREATE INDEX operacion_sync_empresa_id_creado_por_idx ON public.operacion_sync(empresa_id,creado_por);
CREATE INDEX operacion_sync_empresa_id_actualizado_por_idx ON public.operacion_sync(empresa_id,actualizado_por);
SELECT public.habilitar_rls('public.operacion_sync'::regclass);

-- El dispositivo global debe pertenecer a la persona de la membresía creadora.
CREATE FUNCTION public.validar_dispositivo_sync() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.dispositivo_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.membresia m JOIN public.dispositivo d ON d.usuario_id=m.usuario_id
    WHERE m.empresa_id=NEW.empresa_id AND m.id=NEW.creado_por AND d.id=NEW.dispositivo_id
  ) THEN
    RAISE EXCEPTION 'El dispositivo no corresponde al actor de la operación.' USING ERRCODE='23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER dispositivo_sync BEFORE INSERT ON public.operacion_sync
  FOR EACH ROW EXECUTE FUNCTION public.validar_dispositivo_sync();
REVOKE ALL ON FUNCTION public.validar_dispositivo_sync() FROM PUBLIC, nucleo_app;
REVOKE ALL ON public.operacion_sync FROM PUBLIC, nucleo_app;
GRANT INSERT, SELECT ON public.operacion_sync TO nucleo_app;
COMMIT;
