BEGIN;
SELECT nucleo_jobs.create_queue('privacidad_anonimizar','{"policy":"standard","partition":false,"retryLimit":5,"retryDelay":10,"retryBackoff":true,"expireInSeconds":120}'::jsonb);
-- Excepción acotada: no concede UPDATE general sobre actividad.
CREATE FUNCTION public.anonimizar_cliente_programado(objetivo uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE emp uuid:=NULLIF(current_setting('app.empresa_id',true),'')::uuid; c public.cliente; p public.conservacion_cliente; zona text; cantidad bigint;
BEGIN
 IF emp IS NULL THEN RETURN false; END IF;
 SELECT zona_horaria INTO zona FROM public.empresa WHERE id=emp AND estado='activa' FOR UPDATE;
 IF zona IS NULL THEN RETURN false; END IF;
 SELECT * INTO p FROM public.conservacion_cliente WHERE empresa_id=emp AND cliente_id=objetivo FOR UPDATE;
 IF NOT FOUND OR p.estado<>'programada' OR p.fecha>(now() AT TIME ZONE zona)::date THEN RETURN false; END IF;
 SELECT * INTO c FROM public.cliente WHERE empresa_id=emp AND id=objetivo FOR UPDATE;
 IF NOT FOUND OR c.bloqueado_en IS NULL OR c.anonimizado_en IS NOT NULL THEN RETURN false; END IF;
 SELECT (SELECT count(*) FROM public.contacto WHERE empresa_id=emp AND cliente_id=c.id)
 +(SELECT count(*) FROM public.direccion WHERE empresa_id=emp AND cliente_id=c.id)
 +(SELECT count(*) FROM public.nota WHERE empresa_id=emp AND cliente_id=c.id)
 +(SELECT count(*) FROM public.tarea WHERE empresa_id=emp AND cliente_id=c.id)
 +(SELECT count(*) FROM public.oportunidad WHERE empresa_id=emp AND cliente_id=c.id)
 +(SELECT count(*) FROM public.actividad WHERE empresa_id=emp AND cliente_id=c.id) INTO cantidad;
 IF cantidad>2000 THEN RAISE EXCEPTION 'El volumen requiere revisión manual de conservación.' USING ERRCODE='54000'; END IF;
 UPDATE public.cliente SET nombre='Cliente anonimizado',razon_social=NULL,rfc=NULL,regimen_fiscal=NULL,cp_fiscal=NULL,uso_cfdi_defecto=NULL,correo=NULL,telefono=NULL,whatsapp=NULL,acepta_contacto=false,anonimizado_en=now(),actualizado_por=NULL WHERE empresa_id=emp AND id=c.id;
 UPDATE public.contacto SET nombre='Contacto anonimizado',puesto=NULL,correo=NULL,telefono=NULL,whatsapp=NULL,eliminado_en=COALESCE(eliminado_en,now()),actualizado_por=NULL WHERE empresa_id=emp AND cliente_id=c.id;
 UPDATE public.direccion SET calle='Datos retirados',num_exterior=NULL,num_interior=NULL,colonia=NULL,municipio=NULL,estado=NULL,cp=NULL,referencias=NULL,eliminado_en=COALESCE(eliminado_en,now()),actualizado_por=NULL WHERE empresa_id=emp AND cliente_id=c.id;
 UPDATE public.nota SET contenido='Contenido retirado por conservación',eliminado_en=COALESCE(eliminado_en,now()),actualizado_por=NULL WHERE empresa_id=emp AND cliente_id=c.id;
 UPDATE public.tarea SET titulo='Tarea de cliente anonimizado',descripcion=NULL,recordar_en=NULL,eliminado_en=COALESCE(eliminado_en,now()),actualizado_por=NULL WHERE empresa_id=emp AND cliente_id=c.id;
 UPDATE public.oportunidad SET titulo='Oportunidad de cliente anonimizado',motivo_perdida=NULL,eliminado_en=COALESCE(eliminado_en,now()),actualizado_por=NULL WHERE empresa_id=emp AND cliente_id=c.id;
 UPDATE public.actividad SET resumen='Actividad de cliente anonimizado',actualizado_por=NULL WHERE empresa_id=emp AND cliente_id=c.id;
 UPDATE public.conservacion_cliente SET estado='ejecutada',ejecutada_en=now() WHERE empresa_id=emp AND id=p.id;
 INSERT INTO public.bitacora_auditoria(empresa_id,accion,entidad_tipo,entidad_id) VALUES(emp,'actualizar','cliente_anonimizacion',c.id);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.anonimizar_cliente_programado(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.anonimizar_cliente_programado(uuid) TO nucleo_app;
COMMIT;
