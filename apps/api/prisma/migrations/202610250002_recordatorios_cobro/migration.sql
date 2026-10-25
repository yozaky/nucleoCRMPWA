BEGIN;
CREATE TABLE public.config_cobranza (
 empresa_id uuid PRIMARY KEY REFERENCES public.empresa(id) ON DELETE RESTRICT,
 id uuid NOT NULL DEFAULT uuidv7(), creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, eliminado_en timestamptz(6) CHECK(eliminado_en IS NULL), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 dias_recordatorio integer[] NOT NULL DEFAULT ARRAY[-3,0,3,7,15], notificar_push boolean NOT NULL DEFAULT false,
 hora_aviso time(0) NOT NULL DEFAULT time '09:00:00', UNIQUE(empresa_id,id),
 FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 CHECK(hora_aviso < time '24:00:00')
);
-- La validación de elementos se realiza con una función inmutable, sin subconsultas en CHECK.
CREATE FUNCTION public.dias_cobranza_validos(dias integer[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT COALESCE(array_ndims(dias),1)=1 AND cardinality(dias)<=32 AND NOT EXISTS(SELECT 1 FROM unnest(dias) d WHERE d IS NULL OR d NOT BETWEEN -365 AND 365)
 AND cardinality(dias)=(SELECT count(DISTINCT d) FROM unnest(dias) d)
$$;
ALTER TABLE public.config_cobranza ADD CONSTRAINT config_cobranza_dias_validos CHECK(public.dias_cobranza_validos(dias_recordatorio));
ALTER TABLE public.nota_venta ADD CONSTRAINT nota_venta_cliente_compuesto UNIQUE(empresa_id,id,cliente_id);
CREATE TABLE public.recordatorio_cobro (
 empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT, id uuid NOT NULL DEFAULT uuidv7(),
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(), creado_por uuid, actualizado_por uuid,
 eliminado_en timestamptz(6) CHECK(eliminado_en IS NULL), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 nota_venta_id uuid NOT NULL, cliente_id uuid NOT NULL, destinatario_id uuid,
 programado_para date NOT NULL CHECK(programado_para BETWEEN date '0001-01-01' AND date '9999-12-31'),
 tipo text NOT NULL CHECK(tipo IN ('antes','vence_hoy','vencida')), canal text NOT NULL DEFAULT 'whatsapp_manual' CHECK(canal IN ('whatsapp_manual','correo','push')),
 estado text NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','notificado','enviado','omitido')),
 mensaje_sugerido text CHECK(length(btrim(mensaje_sugerido)) BETWEEN 1 AND 10000), atendido_en timestamptz(6),
 PRIMARY KEY(empresa_id,id), UNIQUE(empresa_id,nota_venta_id,programado_para),
 FOREIGN KEY(empresa_id,nota_venta_id,cliente_id) REFERENCES public.nota_venta(empresa_id,id,cliente_id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,destinatario_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 CHECK((estado='enviado')=(atendido_en IS NOT NULL))
);
CREATE TABLE public.notificacion (
 empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT, id uuid NOT NULL DEFAULT uuidv7(),
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(), creado_por uuid, actualizado_por uuid,
 eliminado_en timestamptz(6), version integer NOT NULL DEFAULT 1 CHECK(version>0), usuario_id uuid NOT NULL,
 tipo text NOT NULL CHECK(tipo IN ('cobro','tarea','limite_plan','sistema')), titulo text NOT NULL CHECK(length(btrim(titulo)) BETWEEN 1 AND 200), cuerpo text NOT NULL CHECK(length(cuerpo)<=1000),
 ref_tipo text CHECK(length(ref_tipo)<=80), ref_id uuid, leida_en timestamptz(6), push_enviada_en timestamptz(6),
 PRIMARY KEY(empresa_id,id), UNIQUE(empresa_id,usuario_id,ref_tipo,ref_id),
 FOREIGN KEY(empresa_id,usuario_id) REFERENCES public.membresia(empresa_id,usuario_id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX config_cobranza_actualizado_idx ON public.config_cobranza(empresa_id,actualizado_en,id);
CREATE INDEX recordatorio_cobro_fecha_idx ON public.recordatorio_cobro(empresa_id,programado_para,estado,id);
CREATE INDEX recordatorio_cobro_cliente_idx ON public.recordatorio_cobro(empresa_id,cliente_id);
CREATE INDEX recordatorio_cobro_destinatario_idx ON public.recordatorio_cobro(empresa_id,destinatario_id);
CREATE INDEX recordatorio_cobro_actualizado_idx ON public.recordatorio_cobro(empresa_id,actualizado_en,id);
CREATE INDEX notificacion_usuario_idx ON public.notificacion(empresa_id,usuario_id,leida_en,id);
CREATE INDEX notificacion_actualizado_idx ON public.notificacion(empresa_id,actualizado_en,id);
DO $$ DECLARE tabla text; BEGIN
 FOREACH tabla IN ARRAY ARRAY['config_cobranza','recordatorio_cobro','notificacion'] LOOP
  PERFORM public.habilitar_rls(('public.'||tabla)::regclass);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,nucleo_app',tabla);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.%I TO nucleo_app',tabla);
  EXECUTE format('CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.actualizar_version()',tabla);
  EXECUTE format('CREATE INDEX %I ON public.%I(empresa_id,creado_por)',tabla||'_creador_idx',tabla);
  EXECUTE format('CREATE INDEX %I ON public.%I(empresa_id,actualizado_por)',tabla||'_editor_idx',tabla);
 END LOOP;
END $$;
CREATE FUNCTION public.iniciar_config_cobranza() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 INSERT INTO public.config_cobranza(empresa_id) VALUES(NEW.id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.iniciar_config_cobranza() FROM PUBLIC,nucleo_app;
CREATE TRIGGER config_cobranza_inicial AFTER INSERT ON public.empresa FOR EACH ROW EXECUTE FUNCTION public.iniciar_config_cobranza();
CREATE POLICY traslado_cobranza ON public.empresa FOR SELECT TO nucleo_migrator USING(true);
CREATE POLICY traslado_cobranza ON public.config_cobranza FOR INSERT TO nucleo_migrator WITH CHECK(true);
INSERT INTO public.config_cobranza(empresa_id) SELECT id FROM public.empresa;
DROP POLICY traslado_cobranza ON public.config_cobranza;
DROP POLICY traslado_cobranza ON public.empresa;
COMMIT;
