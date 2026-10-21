-- Cotizaciones: se conservan las series sembradas durante el registro.
BEGIN;
CREATE TABLE public.cotizacion (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 folio text NOT NULL CHECK(length(btrim(folio)) BETWEEN 1 AND 40), folio_local text CHECK(length(folio_local)<=80),
 cliente_id uuid NOT NULL, oportunidad_id uuid, vendedor_id uuid,
 estado text NOT NULL DEFAULT 'borrador' CHECK(estado IN ('borrador','enviada','aceptada','rechazada','vencida','convertida')),
 fecha_emision date NOT NULL CHECK(fecha_emision BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 vigencia_hasta date CHECK(vigencia_hasta BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 moneda text NOT NULL DEFAULT 'MXN' CHECK(moneda='MXN'),
 subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK(subtotal BETWEEN 0 AND 999999999999.99),
 descuento_total numeric(14,2) NOT NULL DEFAULT 0 CHECK(descuento_total BETWEEN 0 AND 999999999999.99),
 impuestos_total numeric(14,2) NOT NULL DEFAULT 0 CHECK(impuestos_total BETWEEN 0 AND 999999999999.99),
 total numeric(14,2) NOT NULL DEFAULT 0 CHECK(total BETWEEN 0 AND 999999999999.99),
 condiciones text CHECK(length(condiciones)<=10000), notas_internas text CHECK(length(notas_internas)<=10000),
 pdf_archivo_id uuid, enviada_en timestamptz(6), aceptada_en timestamptz(6),
 CONSTRAINT cotizacion_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT cotizacion_empresa_id_folio_key UNIQUE(empresa_id,folio),
 CONSTRAINT cotizacion_suma_totales_check CHECK(total=subtotal+impuestos_total),
 CONSTRAINT cotizacion_vigencia_check CHECK(vigencia_hasta IS NULL OR vigencia_hasta>=fecha_emision),
 CONSTRAINT cotizacion_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_empresa_id_vendedor_id_fkey FOREIGN KEY(empresa_id,vendedor_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_empresa_id_oportunidad_id_fkey FOREIGN KEY(empresa_id,oportunidad_id) REFERENCES public.oportunidad(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_empresa_id_pdf_archivo_id_fkey FOREIGN KEY(empresa_id,pdf_archivo_id) REFERENCES public.archivo(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX cotizacion_empresa_id_actualizado_en_id_idx ON public.cotizacion(empresa_id,actualizado_en,id);
CREATE INDEX cotizacion_empresa_id_cliente_id_idx ON public.cotizacion(empresa_id,cliente_id);
CREATE INDEX cotizacion_empresa_id_oportunidad_id_idx ON public.cotizacion(empresa_id,oportunidad_id);
CREATE INDEX cotizacion_empresa_id_vendedor_id_idx ON public.cotizacion(empresa_id,vendedor_id);
CREATE INDEX cotizacion_empresa_id_creado_por_idx ON public.cotizacion(empresa_id,creado_por);
CREATE INDEX cotizacion_empresa_id_actualizado_por_idx ON public.cotizacion(empresa_id,actualizado_por);
CREATE INDEX cotizacion_empresa_id_pdf_archivo_id_idx ON public.cotizacion(empresa_id,pdf_archivo_id);
CREATE INDEX cotizacion_empresa_activa_idx ON public.cotizacion(empresa_id,estado,vigencia_hasta,id) WHERE eliminado_en IS NULL;
SELECT public.habilitar_rls('public.cotizacion'::regclass);
REVOKE ALL ON public.cotizacion FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.cotizacion TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.cotizacion FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

CREATE TABLE public.cotizacion_partida (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 cotizacion_id uuid NOT NULL, orden integer NOT NULL CHECK(orden>=0), producto_id uuid,
 descripcion text NOT NULL CHECK(length(btrim(descripcion)) BETWEEN 1 AND 10000), unidad text NOT NULL CHECK(length(btrim(unidad)) BETWEEN 1 AND 200),
 cantidad numeric(14,3) NOT NULL CHECK(cantidad BETWEEN 0.001 AND 99999999999.999),
 precio_unitario numeric(14,2) NOT NULL CHECK(precio_unitario BETWEEN 0 AND 999999999999.99),
 precio_incluye_iva boolean NOT NULL, descuento_pct numeric(7,4) NOT NULL CHECK(descuento_pct BETWEEN 0 AND 100),
 impuesto_id uuid REFERENCES public.impuesto(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 tasa_impuesto numeric(6,4) NOT NULL CHECK(tasa_impuesto IN (0,0.08,0.16)), exento boolean NOT NULL DEFAULT false,
 importe numeric(14,2) NOT NULL CHECK(importe BETWEEN 0 AND 999999999999.99),
 impuesto_monto numeric(14,2) NOT NULL CHECK(impuesto_monto BETWEEN 0 AND 999999999999.99),
 total_partida numeric(14,2) NOT NULL CHECK(total_partida BETWEEN 0 AND 999999999999.99),
 CONSTRAINT cotizacion_partida_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT cotizacion_partida_total_check CHECK(total_partida=importe+impuesto_monto),
 CONSTRAINT cotizacion_partida_exento_check CHECK(NOT exento OR tasa_impuesto=0),
 CONSTRAINT cotizacion_partida_empresa_id_cotizacion_id_fkey FOREIGN KEY(empresa_id,cotizacion_id) REFERENCES public.cotizacion(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_partida_empresa_id_producto_id_fkey FOREIGN KEY(empresa_id,producto_id) REFERENCES public.producto(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_partida_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT cotizacion_partida_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX cotizacion_partida_empresa_id_cotizacion_id_orden_idx ON public.cotizacion_partida(empresa_id,cotizacion_id,orden);
CREATE UNIQUE INDEX cotizacion_partida_orden_activo_key ON public.cotizacion_partida(empresa_id,cotizacion_id,orden) WHERE eliminado_en IS NULL;
CREATE INDEX cotizacion_partida_empresa_id_actualizado_en_id_idx ON public.cotizacion_partida(empresa_id,actualizado_en,id);
CREATE INDEX cotizacion_partida_empresa_id_producto_id_idx ON public.cotizacion_partida(empresa_id,producto_id);
CREATE INDEX cotizacion_partida_empresa_id_impuesto_id_idx ON public.cotizacion_partida(empresa_id,impuesto_id);
CREATE INDEX cotizacion_partida_empresa_id_creado_por_idx ON public.cotizacion_partida(empresa_id,creado_por);
CREATE INDEX cotizacion_partida_empresa_id_actualizado_por_idx ON public.cotizacion_partida(empresa_id,actualizado_por);
SELECT public.habilitar_rls('public.cotizacion_partida'::regclass);
REVOKE ALL ON public.cotizacion_partida FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.cotizacion_partida TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.cotizacion_partida FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

CREATE FUNCTION public.validar_impuesto_cotizacion() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.impuesto_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.impuesto WHERE id=NEW.impuesto_id AND (empresa_id IS NULL OR empresa_id=NEW.empresa_id)) THEN
   RAISE EXCEPTION 'El impuesto no corresponde a la empresa de la cotización.' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER impuesto_cotizacion BEFORE INSERT OR UPDATE OF empresa_id,impuesto_id ON public.cotizacion_partida FOR EACH ROW EXECUTE FUNCTION public.validar_impuesto_cotizacion();
REVOKE ALL ON FUNCTION public.validar_impuesto_cotizacion() FROM PUBLIC,nucleo_app;

CREATE FUNCTION public.proteger_partida_cotizacion() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.cotizacion WHERE empresa_id=NEW.empresa_id AND id=NEW.cotizacion_id AND estado='borrador' AND eliminado_en IS NULL FOR SHARE) THEN
   RAISE EXCEPTION 'Solo se pueden editar las partidas de un borrador.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND (NEW.empresa_id,NEW.cotizacion_id,NEW.id) IS DISTINCT FROM (OLD.empresa_id,OLD.cotizacion_id,OLD.id) THEN
   RAISE EXCEPTION 'La partida no puede cambiar de documento.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER partida_borrador BEFORE INSERT OR UPDATE ON public.cotizacion_partida FOR EACH ROW EXECUTE FUNCTION public.proteger_partida_cotizacion();
REVOKE ALL ON FUNCTION public.proteger_partida_cotizacion() FROM PUBLIC,nucleo_app;

CREATE FUNCTION public.proteger_cotizacion_enviada() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF (NEW.empresa_id,NEW.id,NEW.folio,NEW.creado_por,NEW.creado_en) IS DISTINCT FROM (OLD.empresa_id,OLD.id,OLD.folio,OLD.creado_por,OLD.creado_en) OR
 (OLD.estado<>'borrador' AND (NEW.cliente_id,NEW.oportunidad_id,NEW.vendedor_id,NEW.fecha_emision,NEW.vigencia_hasta,NEW.moneda,NEW.subtotal,NEW.descuento_total,NEW.impuestos_total,NEW.total,NEW.condiciones,NEW.notas_internas,NEW.eliminado_en,NEW.folio_local) IS DISTINCT FROM (OLD.cliente_id,OLD.oportunidad_id,OLD.vendedor_id,OLD.fecha_emision,OLD.vigencia_hasta,OLD.moneda,OLD.subtotal,OLD.descuento_total,OLD.impuestos_total,OLD.total,OLD.condiciones,OLD.notas_internas,OLD.eliminado_en,OLD.folio_local)) THEN
   RAISE EXCEPTION 'La cotización enviada conserva sus datos históricos.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER documento_inmutable BEFORE UPDATE ON public.cotizacion FOR EACH ROW EXECUTE FUNCTION public.proteger_cotizacion_enviada();
REVOKE ALL ON FUNCTION public.proteger_cotizacion_enviada() FROM PUBLIC,nucleo_app;
COMMIT;
