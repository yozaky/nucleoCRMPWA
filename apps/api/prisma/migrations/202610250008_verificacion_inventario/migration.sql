BEGIN;
-- Proyección global limitada a identificadores y calendario técnico.
CREATE TABLE nucleo_jobs.revision_inventario (
 empresa_id uuid PRIMARY KEY REFERENCES public.empresa(id) ON DELETE CASCADE,
 revisar_desde timestamptz NOT NULL DEFAULT now(),
 ultima_publicacion timestamptz
);
CREATE INDEX revision_inventario_pendiente_idx ON nucleo_jobs.revision_inventario(revisar_desde,empresa_id);
REVOKE ALL ON nucleo_jobs.revision_inventario FROM PUBLIC,nucleo_app;
GRANT SELECT,UPDATE ON nucleo_jobs.revision_inventario TO nucleo_app;
CREATE FUNCTION public.programar_revision_inventario() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 INSERT INTO nucleo_jobs.revision_inventario(empresa_id) VALUES(NEW.id)
 ON CONFLICT(empresa_id) DO UPDATE SET revisar_desde=now();
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.programar_revision_inventario() FROM PUBLIC,nucleo_app;
CREATE TRIGGER revision_inventario_programada AFTER INSERT OR UPDATE OF zona_horaria,estado ON public.empresa
 FOR EACH ROW EXECUTE FUNCTION public.programar_revision_inventario();
CREATE POLICY traslado_revision_inventario ON public.empresa FOR SELECT TO nucleo_migrator USING(true);
INSERT INTO nucleo_jobs.revision_inventario(empresa_id) SELECT id FROM public.empresa;
DROP POLICY traslado_revision_inventario ON public.empresa;

CREATE TABLE nucleo_jobs.diferencia_inventario (
 empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
 id uuid NOT NULL DEFAULT uuidv7(),
 almacen_id uuid NOT NULL,
 producto_id uuid NOT NULL,
 huella char(64) NOT NULL CHECK(huella ~ '^[a-f0-9]{64}$'),
 observado jsonb NOT NULL CHECK(jsonb_typeof(observado)='object'),
 esperado jsonb NOT NULL CHECK(jsonb_typeof(esperado)='object'),
 detectado_en timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(empresa_id,id),
 UNIQUE(empresa_id,almacen_id,producto_id,huella),
 FOREIGN KEY(empresa_id,almacen_id) REFERENCES public.almacen(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,producto_id) REFERENCES public.producto(empresa_id,id) ON DELETE RESTRICT,
 CHECK(observado<>esperado)
);
CREATE INDEX diferencia_inventario_fecha_idx ON nucleo_jobs.diferencia_inventario(empresa_id,detectado_en,id);
ALTER TABLE nucleo_jobs.diferencia_inventario ENABLE ROW LEVEL SECURITY;
ALTER TABLE nucleo_jobs.diferencia_inventario FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON nucleo_jobs.diferencia_inventario
 USING(empresa_id=NULLIF(current_setting('app.empresa_id',true),'')::uuid)
 WITH CHECK(empresa_id=NULLIF(current_setting('app.empresa_id',true),'')::uuid);
REVOKE ALL ON nucleo_jobs.diferencia_inventario FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT ON nucleo_jobs.diferencia_inventario TO nucleo_app;
SELECT nucleo_jobs.create_queue('inventario_verificar',
 '{"policy":"standard","partition":false,"retryLimit":5,"retryDelay":5,"retryBackoff":true,"expireInSeconds":120}'::jsonb);
COMMIT;
