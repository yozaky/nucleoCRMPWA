-- CRM: se conservan pipeline_etapa y plantilla_mensaje ya sembradas.
BEGIN;

CREATE TABLE public.oportunidad (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 eliminado_en timestamptz(6), versiones_campos jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(versiones_campos)='object'),
 cliente_id uuid NOT NULL, etapa_id uuid NOT NULL, responsable_id uuid,
 titulo text NOT NULL CHECK(length(btrim(titulo)) BETWEEN 1 AND 200),
 monto_estimado numeric(14,2) CHECK(monto_estimado IS NULL OR monto_estimado>=0),
 cierre_estimado date, motivo_perdida text CHECK(length(motivo_perdida)<=10000), cerrada_en timestamptz(6),
 CONSTRAINT oportunidad_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT oportunidad_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT oportunidad_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT oportunidad_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT oportunidad_empresa_id_etapa_id_fkey FOREIGN KEY(empresa_id,etapa_id) REFERENCES public.pipeline_etapa(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT oportunidad_empresa_id_responsable_id_fkey FOREIGN KEY(empresa_id,responsable_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX oportunidad_empresa_id_creado_por_idx ON public.oportunidad(empresa_id,creado_por);
CREATE INDEX oportunidad_empresa_id_actualizado_por_idx ON public.oportunidad(empresa_id,actualizado_por);
CREATE INDEX oportunidad_empresa_id_cliente_id_idx ON public.oportunidad(empresa_id,cliente_id);
CREATE INDEX oportunidad_empresa_id_etapa_id_idx ON public.oportunidad(empresa_id,etapa_id);
CREATE INDEX oportunidad_empresa_id_responsable_id_idx ON public.oportunidad(empresa_id,responsable_id);
CREATE INDEX oportunidad_empresa_id_actualizado_en_id_idx ON public.oportunidad(empresa_id,actualizado_en,id);
SELECT public.habilitar_rls('public.oportunidad'::regclass);
REVOKE ALL ON public.oportunidad FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.oportunidad TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.oportunidad FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE TRIGGER zz_versiones_campos BEFORE INSERT OR UPDATE ON public.oportunidad FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_relacion_cliente('cliente_id','etapa_id','responsable_id','titulo','monto_estimado','cierre_estimado','motivo_perdida');

CREATE TABLE public.tarea (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 eliminado_en timestamptz(6), versiones_campos jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(versiones_campos)='object'),
 asignada_a uuid, cliente_id uuid, oportunidad_id uuid,
 titulo text NOT NULL CHECK(length(btrim(titulo)) BETWEEN 1 AND 200), descripcion text CHECK(length(descripcion)<=10000),
 vence_en timestamptz(6), recordar_en timestamptz(6), prioridad text NOT NULL DEFAULT 'media' CHECK(prioridad IN ('baja','media','alta')),
 estado text NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','hecha','cancelada')),
 completada_en timestamptz(6), origen_tipo text NOT NULL DEFAULT 'manual' CHECK(origen_tipo IN ('manual','cobranza')), origen_id uuid,
 CONSTRAINT tarea_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT tarea_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT tarea_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT tarea_empresa_id_asignada_a_fkey FOREIGN KEY(empresa_id,asignada_a) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT tarea_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT tarea_empresa_id_oportunidad_id_fkey FOREIGN KEY(empresa_id,oportunidad_id) REFERENCES public.oportunidad(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX tarea_empresa_id_creado_por_idx ON public.tarea(empresa_id,creado_por);
CREATE INDEX tarea_empresa_id_actualizado_por_idx ON public.tarea(empresa_id,actualizado_por);
CREATE INDEX tarea_empresa_id_asignada_a_idx ON public.tarea(empresa_id,asignada_a);
CREATE INDEX tarea_empresa_id_cliente_id_idx ON public.tarea(empresa_id,cliente_id);
CREATE INDEX tarea_empresa_id_oportunidad_id_idx ON public.tarea(empresa_id,oportunidad_id);
CREATE INDEX tarea_empresa_id_actualizado_en_id_idx ON public.tarea(empresa_id,actualizado_en,id);
SELECT public.habilitar_rls('public.tarea'::regclass);
REVOKE ALL ON public.tarea FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.tarea TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.tarea FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE TRIGGER zz_versiones_campos BEFORE INSERT OR UPDATE ON public.tarea FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_relacion_cliente('asignada_a','cliente_id','oportunidad_id','titulo','descripcion','vence_en','recordar_en','prioridad','estado');

CREATE TABLE public.nota (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 eliminado_en timestamptz(6), versiones_campos jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(versiones_campos)='object'),
 cliente_id uuid NOT NULL, oportunidad_id uuid, autor_id uuid NOT NULL,
 contenido text NOT NULL CHECK(length(btrim(contenido)) BETWEEN 1 AND 10000), fijada boolean NOT NULL DEFAULT false,
 CONSTRAINT nota_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT nota_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_empresa_id_oportunidad_id_fkey FOREIGN KEY(empresa_id,oportunidad_id) REFERENCES public.oportunidad(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT nota_empresa_id_autor_id_fkey FOREIGN KEY(empresa_id,autor_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX nota_empresa_id_creado_por_idx ON public.nota(empresa_id,creado_por);
CREATE INDEX nota_empresa_id_actualizado_por_idx ON public.nota(empresa_id,actualizado_por);
CREATE INDEX nota_empresa_id_cliente_id_idx ON public.nota(empresa_id,cliente_id);
CREATE INDEX nota_empresa_id_oportunidad_id_idx ON public.nota(empresa_id,oportunidad_id);
CREATE INDEX nota_empresa_id_autor_id_idx ON public.nota(empresa_id,autor_id);
CREATE INDEX nota_empresa_id_actualizado_en_id_idx ON public.nota(empresa_id,actualizado_en,id);
SELECT public.habilitar_rls('public.nota'::regclass);
REVOKE ALL ON public.nota FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.nota TO nucleo_app;
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.nota FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE TRIGGER zz_versiones_campos BEFORE INSERT OR UPDATE ON public.nota FOR EACH ROW EXECUTE FUNCTION public.estampar_campos_relacion_cliente('cliente_id','oportunidad_id','contenido','fijada');

CREATE TABLE public.actividad (
 id uuid NOT NULL DEFAULT uuidv7(), empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 creado_en timestamptz(6) NOT NULL DEFAULT now(), actualizado_en timestamptz(6) NOT NULL DEFAULT now(),
 creado_por uuid, actualizado_por uuid, version integer NOT NULL DEFAULT 1 CHECK(version>0),
 
 cliente_id uuid NOT NULL, autor_id uuid,
 tipo text NOT NULL CHECK(tipo IN ('llamada','whatsapp','correo','visita','cambio_etapa','documento')),
 resumen text NOT NULL CHECK(length(btrim(resumen)) BETWEEN 1 AND 10000), ref_tipo text CHECK(length(btrim(ref_tipo)) BETWEEN 1 AND 200), ref_id uuid, ocurrio_en timestamptz(6) NOT NULL,
 CONSTRAINT actividad_pkey PRIMARY KEY(empresa_id,id),
 CONSTRAINT actividad_empresa_id_creado_por_fkey FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT actividad_empresa_id_actualizado_por_fkey FOREIGN KEY(empresa_id,actualizado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT actividad_empresa_id_cliente_id_fkey FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION,
 CONSTRAINT actividad_empresa_id_autor_id_fkey FOREIGN KEY(empresa_id,autor_id) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX actividad_empresa_id_creado_por_idx ON public.actividad(empresa_id,creado_por);
CREATE INDEX actividad_empresa_id_actualizado_por_idx ON public.actividad(empresa_id,actualizado_por);
CREATE INDEX actividad_empresa_id_cliente_id_idx ON public.actividad(empresa_id,cliente_id);
CREATE INDEX actividad_empresa_id_autor_id_idx ON public.actividad(empresa_id,autor_id);
CREATE INDEX actividad_empresa_id_actualizado_en_id_idx ON public.actividad(empresa_id,actualizado_en,id);
SELECT public.habilitar_rls('public.actividad'::regclass);
REVOKE ALL ON public.actividad FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT ON public.actividad TO nucleo_app;
CREATE INDEX tarea_empresa_agenda_idx ON public.tarea(empresa_id,asignada_a,estado,vence_en,id);
CREATE INDEX actividad_empresa_linea_idx ON public.actividad(empresa_id,cliente_id,ocurrio_en,id);
COMMIT;
