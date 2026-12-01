BEGIN;

CREATE OR REPLACE FUNCTION public.es_vinculo_demo_inicial(
 p_empresa uuid, p_cotizacion uuid, p_oportunidad uuid
) RETURNS boolean
 LANGUAGE sql STABLE SET search_path=pg_catalog,public,pg_temp
 RETURN EXISTS (
   SELECT 1
   FROM public.empresa e
   JOIN public.cotizacion c ON c.empresa_id=e.id AND c.id=p_cotizacion
   JOIN public.oportunidad o ON o.empresa_id=e.id AND o.id=p_oportunidad AND o.cliente_id=c.cliente_id
   JOIN public.membresia m ON m.empresa_id=e.id AND m.id=c.creado_por
   JOIN public.cliente cl ON cl.empresa_id=e.id AND cl.id=c.cliente_id
   WHERE e.id=p_empresa AND e.slug='demo-' || m.usuario_id::text
     AND c.folio ~ '^COT-00000[1-6]$' AND o.creado_por=m.id
     AND c.eliminado_en IS NULL AND o.eliminado_en IS NULL
     AND cl.eliminado_en IS NULL AND cl.bloqueado_en IS NULL AND cl.anonimizado_en IS NULL
     AND (
       SELECT count(DISTINCT b.entidad_tipo) FROM public.bitacora_auditoria b
       WHERE b.empresa_id=e.id AND b.creado_por=m.id AND b.accion='crear'
         AND b.request_id IS NULL AND b.dispositivo_id IS NULL AND b.ip_truncada IS NULL
         AND ((b.entidad_tipo='cotizacion' AND b.entidad_id=c.id) OR
              (b.entidad_tipo='oportunidad' AND b.entidad_id=o.id))
     )=2
 );
REVOKE ALL ON FUNCTION public.es_vinculo_demo_inicial(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.es_vinculo_demo_inicial(uuid,uuid,uuid) TO nucleo_app;

CREATE OR REPLACE FUNCTION public.proteger_cotizacion_enviada() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF (NEW.empresa_id,NEW.id,NEW.folio,NEW.creado_por,NEW.creado_en) IS DISTINCT FROM (OLD.empresa_id,OLD.id,OLD.folio,OLD.creado_por,OLD.creado_en) OR
 (OLD.estado<>'borrador' AND (NEW.cliente_id,NEW.vendedor_id,NEW.fecha_emision,NEW.vigencia_hasta,NEW.moneda,NEW.subtotal,NEW.descuento_total,NEW.impuestos_total,NEW.total,NEW.condiciones,NEW.notas_internas,NEW.eliminado_en,NEW.folio_local) IS DISTINCT FROM (OLD.cliente_id,OLD.vendedor_id,OLD.fecha_emision,OLD.vigencia_hasta,OLD.moneda,OLD.subtotal,OLD.descuento_total,OLD.impuestos_total,OLD.total,OLD.condiciones,OLD.notas_internas,OLD.eliminado_en,OLD.folio_local)) THEN
   RAISE EXCEPTION 'La cotización enviada conserva sus datos históricos.' USING ERRCODE='23514';
 END IF;

 -- Las primeras demos omitieron el vínculo CRM. Solo lo admite entre filas de la carga inicial.
 IF OLD.estado<>'borrador' AND NEW.oportunidad_id IS DISTINCT FROM OLD.oportunidad_id AND NOT (
   OLD.oportunidad_id IS NULL AND NEW.oportunidad_id IS NOT NULL
   AND public.es_vinculo_demo_inicial(OLD.empresa_id, OLD.id, NEW.oportunidad_id)
 ) THEN
   RAISE EXCEPTION 'La cotización enviada conserva sus datos históricos.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;

COMMIT;
