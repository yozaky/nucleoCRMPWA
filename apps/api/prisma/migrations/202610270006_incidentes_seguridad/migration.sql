BEGIN;
CREATE TABLE public.incidente_seguridad(
 id uuid PRIMARY KEY DEFAULT uuidv7(),empresa_id uuid REFERENCES public.empresa(id) ON DELETE RESTRICT,
 creado_por uuid,creado_en timestamptz NOT NULL DEFAULT now(),actualizado_en timestamptz NOT NULL DEFAULT now(),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 descripcion text NOT NULL CHECK(length(descripcion) BETWEEN 10 AND 10000),severidad text NOT NULL CHECK(severidad IN('baja','media','alta')),
 estado text NOT NULL DEFAULT 'abierto' CHECK(estado IN('abierto','contenido','cerrado')),
 detectado_en timestamptz NOT NULL,notificado_en timestamptz,acciones text CHECK(length(acciones) BETWEEN 10 AND 10000),
 huella_creacion char(64) NOT NULL,
 CHECK(estado='abierto' OR acciones IS NOT NULL),CHECK(notificado_en IS NULL OR notificado_en>=detectado_en),
 UNIQUE(empresa_id,id),FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX incidente_empresa_estado_id_idx ON public.incidente_seguridad(empresa_id,estado,id);
ALTER TABLE public.incidente_seguridad ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidente_seguridad FORCE ROW LEVEL SECURITY;
CREATE POLICY lectura ON public.incidente_seguridad FOR SELECT USING(empresa_id IS NULL OR empresa_id=NULLIF(current_setting('app.empresa_id',true),'')::uuid);
CREATE POLICY escritura ON public.incidente_seguridad FOR ALL USING(empresa_id=NULLIF(current_setting('app.empresa_id',true),'')::uuid) WITH CHECK(empresa_id=NULLIF(current_setting('app.empresa_id',true),'')::uuid);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.incidente_seguridad FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
REVOKE ALL ON public.incidente_seguridad FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.incidente_seguridad TO nucleo_app;
COMMIT;
