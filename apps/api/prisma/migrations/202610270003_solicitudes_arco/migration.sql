BEGIN;
CREATE TABLE public.solicitud_arco (
 id uuid PRIMARY KEY DEFAULT uuidv7(),empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
 cliente_id uuid,usuario_id uuid,creado_por uuid NOT NULL,creado_en timestamptz NOT NULL DEFAULT now(),
 actualizado_en timestamptz NOT NULL DEFAULT now(),version integer NOT NULL DEFAULT 1 CHECK(version>0),
 derecho text NOT NULL CHECK(derecho IN('acceso','rectificacion','cancelacion','oposicion','revocacion')),
 solicitante text NOT NULL CHECK(length(solicitante) BETWEEN 1 AND 200),
 contacto text NOT NULL CHECK(length(contacto) BETWEEN 1 AND 254),
 descripcion text NOT NULL CHECK(length(descripcion) BETWEEN 1 AND 10000),
 estado text NOT NULL DEFAULT 'recibida' CHECK(estado IN('recibida','en_proceso','atendida','rechazada')),
 recibida_en timestamptz NOT NULL DEFAULT now(),fecha_limite date NOT NULL,
 ampliada_en timestamptz,identidad_verificada_en timestamptz,resuelta_en timestamptz,resolucion text,
 UNIQUE(empresa_id,id),CHECK((cliente_id IS NULL)<>(usuario_id IS NULL)),
 CHECK((estado IN('atendida','rechazada'))=(resuelta_en IS NOT NULL AND resolucion IS NOT NULL)),
 FOREIGN KEY(empresa_id,cliente_id) REFERENCES public.cliente(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(usuario_id) REFERENCES public.usuario(id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,usuario_id) REFERENCES public.membresia(empresa_id,usuario_id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX solicitud_arco_empresa_estado_id_idx ON public.solicitud_arco(empresa_id,estado,id);
CREATE INDEX solicitud_arco_empresa_cliente_id_idx ON public.solicitud_arco(empresa_id,cliente_id,id);
SELECT public.habilitar_rls('public.solicitud_arco'::regclass);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON public.solicitud_arco FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE TABLE public.evento_arco (
 id uuid PRIMARY KEY DEFAULT uuidv7(),empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
 solicitud_id uuid NOT NULL,registrado_por uuid NOT NULL,
 accion text NOT NULL CHECK(accion IN('recibir','iniciar','verificar_identidad','revisar_plazo','ampliar','atender','rechazar')),
 estado text NOT NULL CHECK(estado IN('recibida','en_proceso','atendida','rechazada')),
 fecha_limite date NOT NULL,comentario text CHECK(length(comentario)<=10000),ocurrio_en timestamptz NOT NULL DEFAULT now(),
 UNIQUE(empresa_id,id),
 FOREIGN KEY(empresa_id,solicitud_id) REFERENCES public.solicitud_arco(empresa_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(empresa_id,registrado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);
CREATE INDEX evento_arco_empresa_solicitud_id_idx ON public.evento_arco(empresa_id,solicitud_id,id);
SELECT public.habilitar_rls('public.evento_arco'::regclass);
REVOKE ALL ON public.solicitud_arco,public.evento_arco FROM PUBLIC,nucleo_app;
GRANT SELECT,INSERT,UPDATE ON public.solicitud_arco TO nucleo_app;
GRANT SELECT,INSERT ON public.evento_arco TO nucleo_app;
COMMIT;
