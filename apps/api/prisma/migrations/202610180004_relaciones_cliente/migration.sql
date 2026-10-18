BEGIN;

CREATE TABLE public.contacto (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  versiones_campos jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(versiones_campos)='object'),
  cliente_id uuid NOT NULL,
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 200),
  puesto text CHECK (puesto IS NULL OR length(btrim(puesto)) BETWEEN 1 AND 200),
  correo citext CHECK (correo IS NULL OR length(correo) <= 254),
  telefono text CHECK (telefono IS NULL OR telefono ~ '^\+[1-9][0-9]{7,14}$'),
  whatsapp text CHECK (whatsapp IS NULL OR whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  es_principal boolean NOT NULL DEFAULT false,
  CONSTRAINT contacto_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT contacto_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id)
    REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT contacto_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT contacto_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX contacto_empresa_id_actualizado_en_id_idx ON public.contacto(empresa_id,actualizado_en,id);
CREATE INDEX contacto_empresa_id_cliente_id_id_idx ON public.contacto(empresa_id,cliente_id,id);
CREATE INDEX contacto_empresa_id_creado_por_idx ON public.contacto(empresa_id,creado_por);
CREATE INDEX contacto_empresa_id_actualizado_por_idx ON public.contacto(empresa_id,actualizado_por);
CREATE INDEX contacto_activos_idx ON public.contacto(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.contacto'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.contacto
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.contacto FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.contacto TO nucleo_app;

CREATE TABLE public.direccion (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  versiones_campos jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(versiones_campos)='object'),
  cliente_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('fiscal','entrega')),
  calle text NOT NULL CHECK (length(btrim(calle)) BETWEEN 1 AND 200),
  num_exterior text CHECK (num_exterior IS NULL OR length(num_exterior) <= 40),
  num_interior text CHECK (num_interior IS NULL OR length(num_interior) <= 40),
  colonia text CHECK (colonia IS NULL OR length(btrim(colonia)) BETWEEN 1 AND 200),
  municipio text CHECK (municipio IS NULL OR length(btrim(municipio)) BETWEEN 1 AND 200),
  estado text CHECK (estado IS NULL OR length(btrim(estado)) BETWEEN 1 AND 200),
  cp varchar(5) CHECK (cp IS NULL OR cp ~ '^[0-9]{5}$'),
  referencias text CHECK (referencias IS NULL OR length(referencias) <= 10000),
  CONSTRAINT direccion_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT direccion_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id)
    REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT direccion_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT direccion_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX direccion_empresa_id_actualizado_en_id_idx ON public.direccion(empresa_id,actualizado_en,id);
CREATE INDEX direccion_empresa_id_cliente_id_id_idx ON public.direccion(empresa_id,cliente_id,id);
CREATE INDEX direccion_empresa_id_creado_por_idx ON public.direccion(empresa_id,creado_por);
CREATE INDEX direccion_empresa_id_actualizado_por_idx ON public.direccion(empresa_id,actualizado_por);
CREATE INDEX direccion_activos_idx ON public.direccion(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.direccion'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.direccion
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.direccion FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.direccion TO nucleo_app;

CREATE TABLE public.etiqueta (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  versiones_campos jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(versiones_campos)='object'),
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 200),
  color text CHECK (color IS NULL OR color ~ '^#[0-9a-fA-F]{6}$'),
  CONSTRAINT etiqueta_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT etiqueta_empresa_id_nombre_key UNIQUE(empresa_id,nombre),
  CONSTRAINT etiqueta_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT etiqueta_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX etiqueta_empresa_id_actualizado_en_id_idx ON public.etiqueta(empresa_id,actualizado_en,id);
CREATE INDEX etiqueta_empresa_id_creado_por_idx ON public.etiqueta(empresa_id,creado_por);
CREATE INDEX etiqueta_empresa_id_actualizado_por_idx ON public.etiqueta(empresa_id,actualizado_por);
CREATE INDEX etiqueta_activos_idx ON public.etiqueta(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.etiqueta'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.etiqueta
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.etiqueta FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.etiqueta TO nucleo_app;

CREATE TABLE public.cliente_etiqueta (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  cliente_id uuid NOT NULL,
  etiqueta_id uuid NOT NULL,
  CONSTRAINT cliente_etiqueta_pkey PRIMARY KEY(empresa_id,cliente_id,etiqueta_id),
  CONSTRAINT cliente_etiqueta_empresa_id_id_key UNIQUE(empresa_id,id),
  CONSTRAINT cliente_etiqueta_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id)
    REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT cliente_etiqueta_empresa_id_etiqueta_id_fkey FOREIGN KEY(empresa_id,etiqueta_id)
    REFERENCES public.etiqueta(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT cliente_etiqueta_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT cliente_etiqueta_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX cliente_etiqueta_empresa_id_actualizado_en_id_idx ON public.cliente_etiqueta(empresa_id,actualizado_en,id);
CREATE INDEX cliente_etiqueta_empresa_id_etiqueta_id_cliente_id_idx ON public.cliente_etiqueta(empresa_id,etiqueta_id,cliente_id);
CREATE INDEX cliente_etiqueta_empresa_id_creado_por_idx ON public.cliente_etiqueta(empresa_id,creado_por);
CREATE INDEX cliente_etiqueta_empresa_id_actualizado_por_idx ON public.cliente_etiqueta(empresa_id,actualizado_por);
CREATE INDEX cliente_etiqueta_activos_idx ON public.cliente_etiqueta(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.cliente_etiqueta'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.cliente_etiqueta
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.cliente_etiqueta FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.cliente_etiqueta TO nucleo_app;

-- Mismo criterio de cliente: solo se estampan campos editables, nunca datos personales previos.
CREATE FUNCTION public.estampar_campos_relacion_cliente() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  campo text;
  marcas jsonb := '{}';
BEGIN
  FOREACH campo IN ARRAY TG_ARGV LOOP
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
-- Las listas son fijas en los triggers; no se reciben campos desde la petición.
CREATE TRIGGER zz_versiones_campos BEFORE INSERT OR UPDATE ON public.contacto
  FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_relacion_cliente(
    'cliente_id','nombre','puesto','correo','telefono','whatsapp','es_principal');
CREATE TRIGGER zz_versiones_campos BEFORE INSERT OR UPDATE ON public.direccion
  FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_relacion_cliente(
    'cliente_id','tipo','calle','num_exterior','num_interior','colonia','municipio','estado','cp','referencias');
CREATE TRIGGER zz_versiones_campos BEFORE INSERT OR UPDATE ON public.etiqueta
  FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_relacion_cliente('nombre','color');
REVOKE ALL ON FUNCTION public.estampar_campos_relacion_cliente() FROM PUBLIC,nucleo_app;

CREATE INDEX cliente_nombre_sin_acentos_idx ON public.cliente(empresa_id,public.f_unaccent(lower(nombre)),id);
CREATE INDEX cliente_empresa_id_ciclo_id_idx ON public.cliente(empresa_id,ciclo,id);
COMMIT;
