BEGIN;
CREATE TABLE public.nota_venta (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(), creado_por uuid, actualizado_por uuid,
 eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 folio text NOT NULL CHECK(length(btrim(folio)) BETWEEN 1 AND 40), folio_local text CHECK(length(folio_local)<=80),
 cliente_id uuid NOT NULL, vendedor_id uuid, pedido_id uuid, cotizacion_id uuid, almacen_id uuid,
 estado text NOT NULL DEFAULT 'borrador' CHECK(estado IN ('borrador','emitida','cancelada')),
 condicion_pago text NOT NULL DEFAULT 'contado' CHECK(condicion_pago IN ('contado','credito')),
 fecha_emision date NOT NULL CHECK(fecha_emision BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 fecha_vencimiento date CHECK(fecha_vencimiento BETWEEN fecha_emision AND DATE '9999-12-31'), moneda text NOT NULL DEFAULT 'MXN' CHECK(moneda='MXN'),
 subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK(subtotal BETWEEN 0 AND 999999999999.99),
 descuento_total numeric(14,2) NOT NULL DEFAULT 0 CHECK(descuento_total BETWEEN 0 AND 999999999999.99),
 impuestos_total numeric(14,2) NOT NULL DEFAULT 0 CHECK(impuestos_total BETWEEN 0 AND 999999999999.99),
 total numeric(14,2) NOT NULL DEFAULT 0 CHECK(total BETWEEN 0 AND 999999999999.99),
 total_pagado numeric(14,2) NOT NULL DEFAULT 0 CHECK(total_pagado BETWEEN 0 AND 999999999999.99),
 saldo numeric(14,2) NOT NULL DEFAULT 0 CHECK(saldo BETWEEN 0 AND 999999999999.99),
 estatus_cobro text NOT NULL DEFAULT 'pendiente' CHECK(estatus_cobro IN ('pendiente','parcial','pagada','vencida')),
 cfdi_estado text NOT NULL DEFAULT 'sin_factura' CHECK(cfdi_estado IN ('sin_factura','solicitada','timbrada')),
 notas text CHECK(length(notas)<=10000), emitida_en timestamptz(6), cancelada_en timestamptz(6), motivo_cancelacion text CHECK(length(btrim(motivo_cancelacion)) BETWEEN 1 AND 1000),
 clave_emision text CHECK(length(clave_emision) BETWEEN 1 AND 128), version_emision integer CHECK(version_emision>0),
 PRIMARY KEY(empresa_id,id), UNIQUE(empresa_id,folio), UNIQUE(empresa_id,pedido_id), UNIQUE(empresa_id,cotizacion_id), UNIQUE(empresa_id,clave_emision),
 CONSTRAINT nota_venta_totales_check CHECK(total=subtotal+impuestos_total AND total_pagado<=total),
 CONSTRAINT nota_venta_coherencia_saldo_check CHECK((estado='emitida' AND saldo=total-total_pagado) OR (estado<>'emitida' AND saldo=0 AND total_pagado=0)),
 CONSTRAINT nota_venta_emision_check CHECK((estado='borrador' AND clave_emision IS NULL AND version_emision IS NULL AND emitida_en IS NULL AND fecha_vencimiento IS NULL) OR (estado<>'borrador' AND clave_emision IS NOT NULL AND version_emision IS NOT NULL AND emitida_en IS NOT NULL AND fecha_vencimiento IS NOT NULL)),
 CONSTRAINT nota_venta_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_vendedor_id_fkey FOREIGN KEY(empresa_id,vendedor_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_pedido_id_fkey FOREIGN KEY(empresa_id,pedido_id) REFERENCES public.pedido(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_cotizacion_id_fkey FOREIGN KEY(empresa_id,cotizacion_id) REFERENCES public.cotizacion(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_almacen_id_fkey FOREIGN KEY(empresa_id,almacen_id) REFERENCES public.almacen(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE TABLE public.nota_venta_partida (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(), creado_por uuid, actualizado_por uuid,
 eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 nota_venta_id uuid NOT NULL, pedido_partida_id uuid, cotizacion_partida_id uuid, orden integer NOT NULL CHECK(orden>=0), producto_id uuid,
 descripcion text NOT NULL CHECK(length(btrim(descripcion)) BETWEEN 1 AND 10000), unidad text NOT NULL CHECK(length(btrim(unidad)) BETWEEN 1 AND 200),
 cantidad numeric(14,3) NOT NULL CHECK(cantidad BETWEEN 0.001 AND 99999999999.999),
 precio_unitario numeric(14,2) NOT NULL CHECK(precio_unitario BETWEEN 0 AND 999999999999.99),
 costo_unitario numeric(14,2) CHECK(costo_unitario BETWEEN 0 AND 999999999999.99),
 precio_incluye_iva boolean NOT NULL, descuento_pct numeric(7,4) NOT NULL CHECK(descuento_pct BETWEEN 0 AND 100),
 impuesto_id uuid REFERENCES public.impuesto(id) ON DELETE RESTRICT ON UPDATE NO ACTION, tasa_impuesto numeric(6,4) NOT NULL CHECK(tasa_impuesto IN (0,0.08,0.16)), exento boolean NOT NULL DEFAULT false CHECK(NOT exento OR tasa_impuesto=0),
 importe numeric(14,2) NOT NULL CHECK(importe BETWEEN 0 AND 999999999999.99),
 impuesto_monto numeric(14,2) NOT NULL CHECK(impuesto_monto BETWEEN 0 AND 999999999999.99),
 total_partida numeric(14,2) NOT NULL CHECK(total_partida BETWEEN 0 AND 999999999999.99),
 PRIMARY KEY(empresa_id,id), CHECK(total_partida=importe+impuesto_monto),
 CONSTRAINT nota_venta_partida_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_partida_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_partida_nota_venta_id_fkey FOREIGN KEY(empresa_id,nota_venta_id) REFERENCES public.nota_venta(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_partida_pedido_partida_id_fkey FOREIGN KEY(empresa_id,pedido_partida_id) REFERENCES public.pedido_partida(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_partida_cotizacion_partida_id_fkey FOREIGN KEY(empresa_id,cotizacion_partida_id) REFERENCES public.cotizacion_partida(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_venta_partida_producto_id_fkey FOREIGN KEY(empresa_id,producto_id) REFERENCES public.producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX nota_venta_creado_por_idx ON public.nota_venta(empresa_id,creado_por);
CREATE INDEX nota_venta_actualizado_por_idx ON public.nota_venta(empresa_id,actualizado_por);
CREATE INDEX nota_venta_cliente_id_idx ON public.nota_venta(empresa_id,cliente_id);
CREATE INDEX nota_venta_vendedor_id_idx ON public.nota_venta(empresa_id,vendedor_id);
CREATE INDEX nota_venta_almacen_id_idx ON public.nota_venta(empresa_id,almacen_id);
CREATE INDEX nota_venta_empresa_id_actualizado_en_id_idx ON public.nota_venta(empresa_id,actualizado_en,id);
CREATE INDEX nota_venta_empresa_id_activos_idx ON public.nota_venta(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.nota_venta'::regclass);
REVOKE ALL ON public.nota_venta FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.nota_venta TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.nota_venta FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX nota_venta_partida_creado_por_idx ON public.nota_venta_partida(empresa_id,creado_por);
CREATE INDEX nota_venta_partida_actualizado_por_idx ON public.nota_venta_partida(empresa_id,actualizado_por);
CREATE INDEX nota_venta_partida_producto_id_idx ON public.nota_venta_partida(empresa_id,producto_id);
CREATE INDEX nota_venta_partida_impuesto_id_idx ON public.nota_venta_partida(empresa_id,impuesto_id);
CREATE INDEX nota_venta_partida_pedido_partida_id_idx ON public.nota_venta_partida(empresa_id,pedido_partida_id);
CREATE INDEX nota_venta_partida_cotizacion_partida_id_idx ON public.nota_venta_partida(empresa_id,cotizacion_partida_id);
CREATE INDEX nota_venta_partida_empresa_id_actualizado_en_id_idx ON public.nota_venta_partida(empresa_id,actualizado_en,id);
CREATE INDEX nota_venta_partida_empresa_id_activos_idx ON public.nota_venta_partida(empresa_id,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.nota_venta_partida'::regclass);
REVOKE ALL ON public.nota_venta_partida FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.nota_venta_partida TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.nota_venta_partida FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX nota_venta_partida_documento_idx ON public.nota_venta_partida(empresa_id,nota_venta_id,orden);
CREATE UNIQUE INDEX nota_venta_partida_orden_activo_key ON public.nota_venta_partida(empresa_id,nota_venta_id,orden) WHERE eliminado_en IS NULL;
CREATE FUNCTION public.proteger_partida_nota_venta() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE padre public.nota_venta;
BEGIN
 SELECT * INTO padre FROM public.nota_venta WHERE empresa_id=NEW.empresa_id AND id=NEW.nota_venta_id AND eliminado_en IS NULL FOR SHARE;
 IF padre.id IS NULL OR padre.estado<>'borrador' THEN RAISE EXCEPTION 'Solo se editan partidas de notas en borrador.' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.empresa_id,NEW.nota_venta_id,NEW.id) IS DISTINCT FROM (OLD.empresa_id,OLD.nota_venta_id,OLD.id) THEN RAISE EXCEPTION 'La partida no puede cambiar de documento.' USING ERRCODE='23514'; END IF;
 IF NEW.impuesto_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.impuesto WHERE id=NEW.impuesto_id AND (empresa_id IS NULL OR empresa_id=NEW.empresa_id)) THEN RAISE EXCEPTION 'El impuesto no pertenece a la empresa.' USING ERRCODE='23503'; END IF;
 IF NEW.pedido_partida_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pedido_partida WHERE empresa_id=NEW.empresa_id AND id=NEW.pedido_partida_id AND pedido_id=padre.pedido_id AND cotizacion_partida_id IS NOT DISTINCT FROM NEW.cotizacion_partida_id AND eliminado_en IS NULL) THEN RAISE EXCEPTION 'La partida no pertenece al pedido de origen.' USING ERRCODE='23503'; END IF;
 IF NEW.cotizacion_partida_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cotizacion_partida WHERE empresa_id=NEW.empresa_id AND id=NEW.cotizacion_partida_id AND cotizacion_id=padre.cotizacion_id AND eliminado_en IS NULL) THEN RAISE EXCEPTION 'La partida no pertenece a la cotización de origen.' USING ERRCODE='23503'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER partida_protegida BEFORE INSERT OR UPDATE ON public.nota_venta_partida FOR EACH ROW EXECUTE FUNCTION public.proteger_partida_nota_venta();
REVOKE ALL ON FUNCTION public.proteger_partida_nota_venta() FROM PUBLIC,nucleo_app;
CREATE FUNCTION public.proteger_nota_venta() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.pedido_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.pedido WHERE empresa_id=NEW.empresa_id AND id=NEW.pedido_id AND cliente_id=NEW.cliente_id AND cotizacion_id IS NOT DISTINCT FROM NEW.cotizacion_id AND eliminado_en IS NULL) THEN RAISE EXCEPTION 'El pedido no corresponde al cliente u origen.' USING ERRCODE='23503'; END IF;
 IF NEW.cotizacion_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.cotizacion WHERE empresa_id=NEW.empresa_id AND id=NEW.cotizacion_id AND cliente_id=NEW.cliente_id AND eliminado_en IS NULL) THEN RAISE EXCEPTION 'La cotización no corresponde al cliente.' USING ERRCODE='23503'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.empresa_id,NEW.id,NEW.folio,NEW.creado_por,NEW.creado_en,NEW.pedido_id,NEW.cotizacion_id) IS DISTINCT FROM (OLD.empresa_id,OLD.id,OLD.folio,OLD.creado_por,OLD.creado_en,OLD.pedido_id,OLD.cotizacion_id) OR
  (OLD.estado<>'borrador' AND (to_jsonb(NEW)-ARRAY['estado','total_pagado','saldo','estatus_cobro','cancelada_en','motivo_cancelacion','version','actualizado_en','actualizado_por']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['estado','total_pagado','saldo','estatus_cobro','cancelada_en','motivo_cancelacion','version','actualizado_en','actualizado_por'])) THEN RAISE EXCEPTION 'La nota emitida conserva sus datos históricos.' USING ERRCODE='23514'; END IF;
  IF NEW.estado<>OLD.estado AND NOT ((OLD.estado='borrador' AND NEW.estado='emitida') OR (OLD.estado='emitida' AND NEW.estado='cancelada')) THEN RAISE EXCEPTION 'El cambio de estado de la nota no está permitido.' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.estado='cancelada' AND (NEW.cancelada_en IS NULL OR NEW.motivo_cancelacion IS NULL OR NEW.total_pagado<>0) THEN RAISE EXCEPTION 'Cancelar exige motivo y ninguna aplicación de pago.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER documento_protegido BEFORE INSERT OR UPDATE ON public.nota_venta FOR EACH ROW EXECUTE FUNCTION public.proteger_nota_venta();
REVOKE ALL ON FUNCTION public.proteger_nota_venta() FROM PUBLIC,nucleo_app;
COMMIT;
