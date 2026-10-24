BEGIN;
CREATE TABLE public.pago (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(), creado_por uuid, actualizado_por uuid,
 eliminado_en timestamptz(6) CHECK(eliminado_en IS NULL), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 folio_recibo text NOT NULL CHECK(length(btrim(folio_recibo)) BETWEEN 1 AND 40), cliente_id uuid NOT NULL,
 metodo_clave text NOT NULL REFERENCES public.metodo_pago(clave) ON DELETE RESTRICT ON UPDATE NO ACTION,
 fecha_pago date NOT NULL CHECK(fecha_pago BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 monto numeric(14,2) NOT NULL CHECK(monto BETWEEN 0.01 AND 999999999999.99),
 monto_aplicado numeric(14,2) NOT NULL DEFAULT 0 CHECK(monto_aplicado BETWEEN 0 AND monto),
 referencia text CHECK(length(referencia)<=500), comprobante_archivo_id uuid,
 estado text NOT NULL DEFAULT 'aplicado' CHECK(estado IN ('aplicado','cancelado')),
 clave_idempotencia text NOT NULL CHECK(length(clave_idempotencia) BETWEEN 1 AND 200),
 solicitud_hash char(64) NOT NULL CHECK(solicitud_hash ~ '^[a-f0-9]{64}$'), registrado_por uuid,
 cancelado_en timestamptz(6), motivo_cancelacion text CHECK(length(btrim(motivo_cancelacion)) BETWEEN 1 AND 1000),
 PRIMARY KEY(empresa_id,id), UNIQUE(empresa_id,folio_recibo), UNIQUE(empresa_id,clave_idempotencia),
 CHECK((estado='aplicado' AND cancelado_en IS NULL AND motivo_cancelacion IS NULL) OR
       (estado='cancelado' AND cancelado_en IS NOT NULL AND motivo_cancelacion IS NOT NULL AND monto_aplicado=0)),
 CONSTRAINT pago_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_comprobante_archivo_id_fkey FOREIGN KEY(empresa_id,comprobante_archivo_id) REFERENCES public.archivo(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_registrado_por_fkey FOREIGN KEY(empresa_id,registrado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE TABLE public.pago_aplicacion (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(), creado_por uuid, actualizado_por uuid,
 version integer NOT NULL DEFAULT 1 CHECK(version>0), pago_id uuid NOT NULL, nota_venta_id uuid NOT NULL,
 monto_aplicado numeric(14,2) NOT NULL CHECK(monto_aplicado BETWEEN 0.01 AND 999999999999.99),
 PRIMARY KEY(empresa_id,id), UNIQUE(empresa_id,pago_id,nota_venta_id),
 CONSTRAINT pago_aplicacion_pago_id_fkey FOREIGN KEY(empresa_id,pago_id) REFERENCES public.pago(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_aplicacion_nota_venta_id_fkey FOREIGN KEY(empresa_id,nota_venta_id) REFERENCES public.nota_venta(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_aplicacion_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT pago_aplicacion_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX pago_cliente_fecha_idx ON public.pago(empresa_id,cliente_id,fecha_pago,id);
CREATE INDEX pago_estado_fecha_idx ON public.pago(empresa_id,estado,fecha_pago,id);
CREATE INDEX pago_actualizado_idx ON public.pago(empresa_id,actualizado_en,id);
CREATE INDEX pago_metodo_idx ON public.pago(empresa_id,metodo_clave);
CREATE INDEX pago_comprobante_idx ON public.pago(empresa_id,comprobante_archivo_id);
CREATE INDEX pago_creado_por_idx ON public.pago(empresa_id,creado_por);
CREATE INDEX pago_actualizado_por_idx ON public.pago(empresa_id,actualizado_por);
CREATE INDEX pago_registrado_por_idx ON public.pago(empresa_id,registrado_por);
CREATE INDEX pago_aplicacion_nota_idx ON public.pago_aplicacion(empresa_id,nota_venta_id);
CREATE INDEX pago_aplicacion_actualizado_idx ON public.pago_aplicacion(empresa_id,actualizado_en,id);
CREATE INDEX pago_aplicacion_creado_por_idx ON public.pago_aplicacion(empresa_id,creado_por);
CREATE INDEX pago_aplicacion_actualizado_por_idx ON public.pago_aplicacion(empresa_id,actualizado_por);
SELECT public.habilitar_rls('public.pago'::regclass);
SELECT public.habilitar_rls('public.pago_aplicacion'::regclass);
REVOKE ALL ON public.pago,public.pago_aplicacion FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.pago TO nucleo_app;
GRANT SELECT,INSERT ON public.pago_aplicacion TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.pago FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();

CREATE FUNCTION public.proteger_pago() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-ARRAY['estado','monto_aplicado','cancelado_en','motivo_cancelacion','version','actualizado_en','actualizado_por'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['estado','monto_aplicado','cancelado_en','motivo_cancelacion','version','actualizado_en','actualizado_por']) THEN
   RAISE EXCEPTION 'El pago conserva los datos de su registro.' USING ERRCODE='23514';
  END IF;
  IF OLD.estado='cancelado' AND NEW.estado<>'cancelado' THEN RAISE EXCEPTION 'Un pago cancelado no se reactiva.' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER pago_protegido BEFORE UPDATE ON public.pago FOR EACH ROW EXECUTE FUNCTION public.proteger_pago();
REVOKE ALL ON FUNCTION public.proteger_pago() FROM PUBLIC,nucleo_app;

CREATE FUNCTION public.proteger_aplicacion_pago() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE p public.pago; n public.nota_venta;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'La aplicación conserva su registro histórico.' USING ERRCODE='23514'; END IF;
 SELECT * INTO p FROM public.pago WHERE empresa_id=NEW.empresa_id AND id=NEW.pago_id;
 SELECT * INTO n FROM public.nota_venta WHERE empresa_id=NEW.empresa_id AND id=NEW.nota_venta_id;
 IF p.id IS NULL OR n.id IS NULL OR p.cliente_id<>n.cliente_id OR p.estado<>'aplicado' OR n.estado<>'emitida' OR n.eliminado_en IS NOT NULL THEN
  RAISE EXCEPTION 'El pago y la nota emitida deben pertenecer al mismo cliente.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER aplicacion_protegida BEFORE INSERT OR UPDATE ON public.pago_aplicacion FOR EACH ROW EXECUTE FUNCTION public.proteger_aplicacion_pago();
REVOKE ALL ON FUNCTION public.proteger_aplicacion_pago() FROM PUBLIC,nucleo_app;

-- Verifica al confirmar para permitir que pago, aplicaciones y notas se actualicen juntos.
CREATE FUNCTION public.verificar_aplicaciones_pago() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE empresa uuid; pago_actual uuid; nota_actual uuid; p public.pago; n public.nota_venta; aplicada numeric; vigente numeric;
BEGIN
 IF TG_OP='DELETE' THEN
  empresa=OLD.empresa_id; pago_actual=OLD.pago_id; nota_actual=OLD.nota_venta_id;
 ELSE
  empresa=NEW.empresa_id;
  IF TG_TABLE_NAME='pago' THEN pago_actual=NEW.id;
  ELSE pago_actual=NEW.pago_id; nota_actual=NEW.nota_venta_id; END IF;
 END IF;
 SELECT * INTO p FROM public.pago WHERE empresa_id=empresa AND id=pago_actual;
 IF p.id IS NULL THEN RETURN NULL; END IF;
 SELECT COALESCE(sum(monto_aplicado),0) INTO aplicada FROM public.pago_aplicacion WHERE empresa_id=empresa AND pago_id=pago_actual;
 IF aplicada>p.monto OR (p.estado='aplicado' AND aplicada<>p.monto_aplicado) OR (p.estado='cancelado' AND p.monto_aplicado<>0) THEN
  RAISE EXCEPTION 'El monto aplicado no coincide con las aplicaciones del pago.' USING ERRCODE='23514';
 END IF;
 FOR n IN SELECT nv.* FROM public.nota_venta nv WHERE nv.empresa_id=empresa AND (nota_actual IS NULL OR nv.id=nota_actual) AND nv.id IN (SELECT nota_venta_id FROM public.pago_aplicacion WHERE empresa_id=empresa AND pago_id=pago_actual) LOOP
  SELECT COALESCE(sum(a.monto_aplicado),0) INTO vigente FROM public.pago_aplicacion a JOIN public.pago pp ON pp.empresa_id=a.empresa_id AND pp.id=a.pago_id WHERE a.empresa_id=empresa AND a.nota_venta_id=n.id AND pp.estado='aplicado';
  IF vigente>n.total OR vigente<>n.total_pagado OR (vigente>0 AND n.estado<>'emitida') THEN
   RAISE EXCEPTION 'El saldo de la nota no coincide con sus pagos vigentes.' USING ERRCODE='23514';
  END IF;
 END LOOP;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER aplicaciones_pago_coherentes AFTER INSERT OR UPDATE ON public.pago DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.verificar_aplicaciones_pago();
CREATE CONSTRAINT TRIGGER aplicaciones_nota_coherentes AFTER INSERT OR UPDATE OR DELETE ON public.pago_aplicacion DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.verificar_aplicaciones_pago();
REVOKE ALL ON FUNCTION public.verificar_aplicaciones_pago() FROM PUBLIC,nucleo_app;
COMMIT;
