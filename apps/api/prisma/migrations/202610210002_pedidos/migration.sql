-- Pedidos: se conservan las series sembradas durante el registro.
BEGIN;
CREATE TABLE public.pedido (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 folio text NOT NULL CHECK(length(btrim(folio)) BETWEEN 1 AND 40), folio_local text CHECK(length(folio_local)<=80),
 cliente_id uuid NOT NULL, cotizacion_id uuid, direccion_entrega_id uuid, vendedor_id uuid,
 estado text NOT NULL DEFAULT 'borrador' CHECK(estado IN ('borrador','confirmado','parcial','surtido','cancelado')),
 fecha_pedido date NOT NULL CHECK(fecha_pedido BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 entrega_estimada date CHECK(entrega_estimada BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 moneda text NOT NULL DEFAULT 'MXN' CHECK(moneda='MXN'),
 subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK(subtotal BETWEEN 0 AND 999999999999.99),
 descuento_total numeric(14,2) NOT NULL DEFAULT 0 CHECK(descuento_total BETWEEN 0 AND 999999999999.99),
 impuestos_total numeric(14,2) NOT NULL DEFAULT 0 CHECK(impuestos_total BETWEEN 0 AND 999999999999.99),
 total numeric(14,2) NOT NULL DEFAULT 0 CHECK(total BETWEEN 0 AND 999999999999.99),
 notas text CHECK(length(notas)<=10000),
 cancelado_en timestamptz(6), motivo_cancelacion text CHECK(length(btrim(motivo_cancelacion)) BETWEEN 1 AND 1000),
 CONSTRAINT pedido_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT pedido_empresa_id_folio_key UNIQUE(empresa_id,folio),
 CONSTRAINT pedido_suma_totales_check CHECK(total=subtotal+impuestos_total),
 CONSTRAINT pedido_vigencia_check CHECK(entrega_estimada IS NULL OR entrega_estimada>=fecha_pedido),
 CONSTRAINT pedido_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_empresa_id_vendedor_id_fkey FOREIGN KEY(empresa_id,vendedor_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_empresa_id_cotizacion_id_fkey FOREIGN KEY(empresa_id,cotizacion_id) REFERENCES public.cotizacion(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_empresa_id_cotizacion_id_key UNIQUE(empresa_id,cotizacion_id),
 CONSTRAINT pedido_empresa_id_direccion_entrega_id_fkey FOREIGN KEY(empresa_id,direccion_entrega_id) REFERENCES public.direccion(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX pedido_empresa_id_actualizado_en_id_idx ON public.pedido(empresa_id,actualizado_en,id);
CREATE INDEX pedido_empresa_id_cliente_id_idx ON public.pedido(empresa_id,cliente_id);
CREATE INDEX pedido_empresa_id_direccion_entrega_id_idx ON public.pedido(empresa_id,direccion_entrega_id);
CREATE INDEX pedido_empresa_id_vendedor_id_idx ON public.pedido(empresa_id,vendedor_id);
CREATE INDEX pedido_empresa_id_creado_por_idx ON public.pedido(empresa_id,creado_por);
CREATE INDEX pedido_empresa_id_actualizado_por_idx ON public.pedido(empresa_id,actualizado_por);
CREATE INDEX pedido_empresa_activa_idx ON public.pedido(empresa_id,estado,entrega_estimada,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.pedido'::regclass);
REVOKE ALL ON public.pedido FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.pedido TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.pedido FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

CREATE TABLE public.pedido_partida (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 pedido_id uuid NOT NULL, cotizacion_partida_id uuid, cantidad_surtida numeric(14,3) NOT NULL DEFAULT 0 CHECK(cantidad_surtida BETWEEN 0 AND cantidad), orden integer NOT NULL CHECK(orden>=0), producto_id uuid,
 descripcion text NOT NULL CHECK(length(btrim(descripcion)) BETWEEN 1 AND 10000), unidad text NOT NULL CHECK(length(btrim(unidad)) BETWEEN 1 AND 200),
 cantidad numeric(14,3) NOT NULL CHECK(cantidad BETWEEN 0.001 AND 99999999999.999),
 precio_unitario numeric(14,2) NOT NULL CHECK(precio_unitario BETWEEN 0 AND 999999999999.99),
 precio_incluye_iva boolean NOT NULL, descuento_pct numeric(7,4) NOT NULL CHECK(descuento_pct BETWEEN 0 AND 100),
 impuesto_id uuid REFERENCES public.impuesto(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 tasa_impuesto numeric(6,4) NOT NULL CHECK(tasa_impuesto IN (0,0.08,0.16)), exento boolean NOT NULL DEFAULT false,
 importe numeric(14,2) NOT NULL CHECK(importe BETWEEN 0 AND 999999999999.99),
 impuesto_monto numeric(14,2) NOT NULL CHECK(impuesto_monto BETWEEN 0 AND 999999999999.99),
 total_partida numeric(14,2) NOT NULL CHECK(total_partida BETWEEN 0 AND 999999999999.99),
 CONSTRAINT pedido_partida_empresa_id_cotizacion_partida_id_fkey FOREIGN KEY(empresa_id,cotizacion_partida_id) REFERENCES public.cotizacion_partida(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_partida_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT pedido_partida_total_check CHECK(total_partida=importe+impuesto_monto),
 CONSTRAINT pedido_partida_exento_check CHECK(NOT exento OR tasa_impuesto=0),
 CONSTRAINT pedido_partida_empresa_id_pedido_id_fkey FOREIGN KEY(empresa_id,pedido_id) REFERENCES public.pedido(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_partida_empresa_id_producto_id_fkey FOREIGN KEY(empresa_id,producto_id) REFERENCES public.producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_partida_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pedido_partida_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX pedido_partida_empresa_id_pedido_id_orden_idx ON public.pedido_partida(empresa_id,pedido_id,orden);
CREATE UNIQUE INDEX pedido_partida_orden_activo_key ON public.pedido_partida(empresa_id,pedido_id,orden) WHERE eliminado_en IS NULL;
CREATE INDEX pedido_partida_empresa_id_actualizado_en_id_idx ON public.pedido_partida(empresa_id,actualizado_en,id);
CREATE INDEX pedido_partida_empresa_id_cotizacion_partida_id_idx ON public.pedido_partida(empresa_id,cotizacion_partida_id);
CREATE INDEX pedido_partida_empresa_id_producto_id_idx ON public.pedido_partida(empresa_id,producto_id);
CREATE INDEX pedido_partida_empresa_id_impuesto_id_idx ON public.pedido_partida(empresa_id,impuesto_id);
CREATE INDEX pedido_partida_empresa_id_creado_por_idx ON public.pedido_partida(empresa_id,creado_por);
CREATE INDEX pedido_partida_empresa_id_actualizado_por_idx ON public.pedido_partida(empresa_id,actualizado_por);
SELECT public.habilitar_rls('public.pedido_partida'::regclass);
REVOKE ALL ON public.pedido_partida FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.pedido_partida TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.pedido_partida FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

CREATE FUNCTION public.validar_impuesto_pedido() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.impuesto_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.impuesto WHERE id=NEW.impuesto_id AND (empresa_id IS NULL OR empresa_id=NEW.empresa_id)) THEN
   RAISE EXCEPTION 'El impuesto no corresponde a la empresa de la pedido.' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER impuesto_pedido BEFORE INSERT OR UPDATE OF empresa_id,impuesto_id ON public.pedido_partida FOR EACH ROW EXECUTE FUNCTION public.validar_impuesto_pedido();
REVOKE ALL ON FUNCTION public.validar_impuesto_pedido() FROM PUBLIC,nucleo_app;

CREATE FUNCTION public.proteger_partida_pedido() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE padre public.pedido;
BEGIN
 SELECT * INTO padre FROM public.pedido WHERE empresa_id=NEW.empresa_id AND id=NEW.pedido_id AND eliminado_en IS NULL FOR SHARE;
 IF padre.id IS NULL THEN RAISE EXCEPTION 'El pedido no está disponible.' USING ERRCODE='23514'; END IF;
 IF NEW.cotizacion_partida_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cotizacion_partida WHERE empresa_id=NEW.empresa_id AND id=NEW.cotizacion_partida_id AND cotizacion_id=padre.cotizacion_id AND eliminado_en IS NULL) THEN
  RAISE EXCEPTION 'La partida no pertenece a la cotización de origen.' USING ERRCODE='23503';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.empresa_id,NEW.pedido_id,NEW.id) IS DISTINCT FROM (OLD.empresa_id,OLD.pedido_id,OLD.id) THEN
   RAISE EXCEPTION 'La partida no puede cambiar de documento.' USING ERRCODE='23514';
  END IF;
  IF padre.estado<>'borrador' AND ((to_jsonb(NEW)-ARRAY['cantidad_surtida','version','actualizado_en','actualizado_por']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['cantidad_surtida','version','actualizado_en','actualizado_por']) OR padre.estado NOT IN ('confirmado','parcial') OR NEW.cantidad_surtida<OLD.cantidad_surtida) THEN
   RAISE EXCEPTION 'El pedido confirmado conserva sus partidas; solo admite surtidos.' USING ERRCODE='23514';
  END IF;
 ELSIF padre.estado<>'borrador' OR NEW.cantidad_surtida<>0 THEN
  RAISE EXCEPTION 'Solo se agregan partidas a borradores sin surtir.' USING ERRCODE='23514';
 END IF;
 IF padre.estado='borrador' AND NEW.cantidad_surtida<>0 THEN RAISE EXCEPTION 'Confirma el pedido antes de surtir.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER partida_protegida BEFORE INSERT OR UPDATE ON public.pedido_partida FOR EACH ROW EXECUTE FUNCTION public.proteger_partida_pedido();
REVOKE ALL ON FUNCTION public.proteger_partida_pedido() FROM PUBLIC,nucleo_app;

CREATE FUNCTION public.proteger_pedido() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.direccion_entrega_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.direccion WHERE empresa_id=NEW.empresa_id AND id=NEW.direccion_entrega_id AND cliente_id=NEW.cliente_id AND eliminado_en IS NULL) THEN
  RAISE EXCEPTION 'La dirección no corresponde al cliente.' USING ERRCODE='23503';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.empresa_id,NEW.id,NEW.folio,NEW.creado_por,NEW.creado_en,NEW.cotizacion_id) IS DISTINCT FROM (OLD.empresa_id,OLD.id,OLD.folio,OLD.creado_por,OLD.creado_en,OLD.cotizacion_id) OR
  (OLD.estado<>'borrador' AND (to_jsonb(NEW)-ARRAY['estado','cancelado_en','motivo_cancelacion','version','actualizado_en','actualizado_por']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['estado','cancelado_en','motivo_cancelacion','version','actualizado_en','actualizado_por'])) THEN
   RAISE EXCEPTION 'El pedido confirmado conserva sus datos históricos.' USING ERRCODE='23514';
  END IF;
  IF NEW.estado<>OLD.estado AND NOT ((OLD.estado='borrador' AND NEW.estado IN ('confirmado','cancelado')) OR (OLD.estado='confirmado' AND NEW.estado IN ('parcial','surtido','cancelado')) OR (OLD.estado='parcial' AND NEW.estado='surtido')) THEN
   RAISE EXCEPTION 'El cambio de estado del pedido no está permitido.' USING ERRCODE='23514';
  END IF;
 END IF;
 IF NEW.estado='cancelado' AND (NEW.cancelado_en IS NULL OR NEW.motivo_cancelacion IS NULL OR EXISTS(SELECT 1 FROM public.pedido_partida WHERE empresa_id=NEW.empresa_id AND pedido_id=NEW.id AND cantidad_surtida>0)) THEN
  RAISE EXCEPTION 'Solo se cancela un pedido sin surtidos y con motivo.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER documento_protegido BEFORE INSERT OR UPDATE ON public.pedido FOR EACH ROW EXECUTE FUNCTION public.proteger_pedido();
REVOKE ALL ON FUNCTION public.proteger_pedido() FROM PUBLIC,nucleo_app;
COMMIT;
