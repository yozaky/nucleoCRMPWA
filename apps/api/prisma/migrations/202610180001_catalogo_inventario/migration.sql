BEGIN;

CREATE TABLE public.categoria_producto (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  padre_id uuid,
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 200),
  CONSTRAINT categoria_producto_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT categoria_producto_padre_check CHECK (padre_id IS NULL OR padre_id <> id),
  CONSTRAINT categoria_producto_empresa_id_padre_id_fkey FOREIGN KEY(empresa_id,padre_id)
    REFERENCES public.categoria_producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT categoria_producto_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT categoria_producto_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX categoria_producto_empresa_id_actualizado_en_id_idx ON public.categoria_producto(empresa_id,actualizado_en,id);
CREATE INDEX categoria_producto_empresa_id_padre_id_idx ON public.categoria_producto(empresa_id,padre_id);
CREATE INDEX categoria_producto_empresa_id_nombre_id_idx ON public.categoria_producto(empresa_id,nombre,id);
CREATE INDEX categoria_producto_empresa_id_creado_por_idx ON public.categoria_producto(empresa_id,creado_por);
CREATE INDEX categoria_producto_empresa_id_actualizado_por_idx ON public.categoria_producto(empresa_id,actualizado_por);
CREATE INDEX categoria_producto_activos_idx ON public.categoria_producto(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.categoria_producto'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.categoria_producto
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.categoria_producto FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE ON public.categoria_producto TO nucleo_app;

CREATE TABLE public.producto (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  tipo text NOT NULL CHECK (tipo IN ('producto','servicio')),
  sku text CHECK (sku IS NULL OR length(btrim(sku)) BETWEEN 1 AND 100),
  codigo_barras text CHECK (codigo_barras IS NULL OR length(btrim(codigo_barras)) BETWEEN 1 AND 100),
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 200),
  descripcion text CHECK (descripcion IS NULL OR length(descripcion) <= 10000),
  categoria_id uuid,
  unidad_id uuid NOT NULL REFERENCES public.unidad_medida(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  impuesto_id uuid NOT NULL REFERENCES public.impuesto(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  precio_venta numeric(14,2) NOT NULL CHECK (precio_venta >= 0),
  precio_incluye_iva boolean NOT NULL,
  costo numeric(14,2) CHECK (costo >= 0),
  controla_inventario boolean NOT NULL,
  stock_minimo numeric(14,3) CHECK (stock_minimo >= 0),
  clave_prod_serv_sat text CHECK (clave_prod_serv_sat IS NULL OR clave_prod_serv_sat ~ '^[0-9]{8}$'),
  imagen_archivo_id uuid,
  activo boolean NOT NULL DEFAULT true,
  CONSTRAINT producto_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT producto_servicio_check CHECK (tipo <> 'servicio' OR NOT controla_inventario),
  CONSTRAINT producto_empresa_id_categoria_id_fkey FOREIGN KEY(empresa_id,categoria_id)
    REFERENCES public.categoria_producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT producto_empresa_id_imagen_archivo_id_fkey FOREIGN KEY(empresa_id,imagen_archivo_id)
    REFERENCES public.archivo(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT producto_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT producto_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX producto_empresa_id_actualizado_en_id_idx ON public.producto(empresa_id,actualizado_en,id);
CREATE INDEX producto_empresa_id_nombre_id_idx ON public.producto(empresa_id,nombre,id);
CREATE INDEX producto_nombre_sin_acentos_idx ON public.producto(empresa_id,public.f_unaccent(lower(nombre)),id);
CREATE INDEX producto_empresa_id_sku_idx ON public.producto(empresa_id,sku);
CREATE INDEX producto_empresa_id_codigo_barras_idx ON public.producto(empresa_id,codigo_barras);
CREATE INDEX producto_empresa_id_categoria_id_idx ON public.producto(empresa_id,categoria_id);
CREATE INDEX producto_empresa_id_imagen_archivo_id_idx ON public.producto(empresa_id,imagen_archivo_id);
CREATE INDEX producto_empresa_id_creado_por_idx ON public.producto(empresa_id,creado_por);
CREATE INDEX producto_empresa_id_actualizado_por_idx ON public.producto(empresa_id,actualizado_por);
CREATE INDEX producto_activos_idx ON public.producto(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.producto'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.producto
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

-- Un impuesto puede ser global o de la empresa del producto, como los roles mixtos.
CREATE FUNCTION public.validar_impuesto_producto() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.impuesto
    WHERE id=NEW.impuesto_id AND (empresa_id IS NULL OR empresa_id=NEW.empresa_id)
  ) THEN
    RAISE EXCEPTION 'El impuesto no corresponde a la empresa del producto.' USING ERRCODE='23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER impuesto_producto BEFORE INSERT OR UPDATE OF empresa_id,impuesto_id ON public.producto
  FOR EACH ROW EXECUTE FUNCTION public.validar_impuesto_producto();
REVOKE ALL ON FUNCTION public.validar_impuesto_producto() FROM PUBLIC, nucleo_app;
REVOKE ALL ON public.producto FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE ON public.producto TO nucleo_app;

CREATE TABLE public.existencia (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  eliminado_en timestamptz(6),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  almacen_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  cantidad numeric(14,3) NOT NULL DEFAULT 0,
  CONSTRAINT existencia_pkey PRIMARY KEY(empresa_id,almacen_id,producto_id),
  CONSTRAINT existencia_empresa_id_id_key UNIQUE(empresa_id,id),
  CONSTRAINT existencia_empresa_id_almacen_id_fkey FOREIGN KEY(empresa_id,almacen_id)
    REFERENCES public.almacen(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT existencia_empresa_id_producto_id_fkey FOREIGN KEY(empresa_id,producto_id)
    REFERENCES public.producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT existencia_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT existencia_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX existencia_empresa_id_actualizado_en_id_idx ON public.existencia(empresa_id,actualizado_en,id);
CREATE INDEX existencia_empresa_id_producto_id_almacen_id_idx ON public.existencia(empresa_id,producto_id,almacen_id);
CREATE INDEX existencia_empresa_id_creado_por_idx ON public.existencia(empresa_id,creado_por);
CREATE INDEX existencia_empresa_id_actualizado_por_idx ON public.existencia(empresa_id,actualizado_por);
CREATE INDEX existencia_activos_idx ON public.existencia(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.existencia'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.existencia
  FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.existencia FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE ON public.existencia TO nucleo_app;

CREATE TABLE public.movimiento_inventario (
  id uuid NOT NULL DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  creado_en timestamptz(6) NOT NULL DEFAULT now(),
  actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
  creado_por uuid,
  actualizado_por uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  almacen_id uuid NOT NULL,
  producto_id uuid NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('entrada','salida','ajuste','merma','devolucion','inventario_inicial')),
  cantidad numeric(14,3) NOT NULL CHECK (cantidad <> 0),
  costo_unitario numeric(14,2) CHECK (costo_unitario >= 0),
  motivo text CHECK (motivo IS NULL OR length(motivo) <= 10000),
  ref_tipo text CHECK (ref_tipo IN ('nota_venta','ajuste','importacion')),
  ref_id uuid,
  ref_partida_id uuid,
  revierte_a uuid,
  clave_idempotencia text NOT NULL CHECK (length(btrim(clave_idempotencia)) BETWEEN 1 AND 200),
  ocurrio_en timestamptz(6) NOT NULL,
  CONSTRAINT movimiento_inventario_pkey PRIMARY KEY(empresa_id,id),
  CONSTRAINT movimiento_inventario_empresa_id_clave_idempotencia_key UNIQUE(empresa_id,clave_idempotencia),
  CONSTRAINT movimiento_inventario_signo_check CHECK (
    (tipo IN ('entrada','devolucion','inventario_inicial') AND cantidad > 0) OR
    (tipo IN ('salida','merma') AND cantidad < 0) OR tipo='ajuste'
  ),
  CONSTRAINT movimiento_inventario_reversion_check CHECK (revierte_a IS NULL OR revierte_a <> id),
  CONSTRAINT movimiento_inventario_empresa_id_almacen_id_fkey FOREIGN KEY(empresa_id,almacen_id)
    REFERENCES public.almacen(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT movimiento_inventario_empresa_id_producto_id_fkey FOREIGN KEY(empresa_id,producto_id)
    REFERENCES public.producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT movimiento_inventario_empresa_id_revierte_a_fkey FOREIGN KEY(empresa_id,revierte_a)
    REFERENCES public.movimiento_inventario(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT movimiento_inventario_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT movimiento_inventario_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por)
    REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX movimiento_inventario_empresa_id_actualizado_en_id_idx ON public.movimiento_inventario(empresa_id,actualizado_en,id);
CREATE INDEX movimiento_inventario_consulta_idx ON public.movimiento_inventario(empresa_id,almacen_id,producto_id,ocurrio_en,id);
CREATE INDEX movimiento_inventario_empresa_id_producto_id_idx ON public.movimiento_inventario(empresa_id,producto_id);
CREATE INDEX movimiento_inventario_empresa_id_ref_tipo_ref_id_idx ON public.movimiento_inventario(empresa_id,ref_tipo,ref_id);
CREATE INDEX movimiento_inventario_empresa_id_revierte_a_idx ON public.movimiento_inventario(empresa_id,revierte_a);
CREATE INDEX movimiento_inventario_empresa_id_creado_por_idx ON public.movimiento_inventario(empresa_id,creado_por);
CREATE INDEX movimiento_inventario_empresa_id_actualizado_por_idx ON public.movimiento_inventario(empresa_id,actualizado_por);
SELECT public.habilitar_rls('public.movimiento_inventario'::regclass);
REVOKE ALL ON public.movimiento_inventario FROM PUBLIC, nucleo_app;
GRANT INSERT, SELECT ON public.movimiento_inventario TO nucleo_app;

COMMIT;
