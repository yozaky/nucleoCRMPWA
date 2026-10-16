BEGIN;

-- Persistencia mínima para registrar empresas y recuperar el acceso.
-- Ampliar tabla
ALTER TABLE "sesion" ADD COLUMN     "usada_en" TIMESTAMPTZ(6);

-- Crear tabla
CREATE TABLE "almacen" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "nombre" TEXT NOT NULL,
    "es_principal" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "almacen_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "serie_folio" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "tipo_documento" TEXT NOT NULL,
    "prefijo" TEXT NOT NULL,
    "ultimo_numero" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "serie_folio_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "pipeline_etapa" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "nombre" TEXT NOT NULL,
    "orden" INTEGER NOT NULL,
    "probabilidad" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,

    CONSTRAINT "pipeline_etapa_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "plantilla_mensaje" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "clave" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "plantilla_mensaje_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "consentimiento" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "usuario_id" UUID NOT NULL,
    "finalidad" TEXT NOT NULL,
    "otorgado" BOOLEAN NOT NULL,
    "aviso_version_id" UUID NOT NULL,
    "medio" TEXT NOT NULL,
    "otorgado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revocado_en" TIMESTAMPTZ(6),

    CONSTRAINT "consentimiento_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "auth_token" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "usuario_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "usado_en" TIMESTAMPTZ(6),
    "revocado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_token_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "aviso_privacidad_version" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID,
    "tipo" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "contenido" TEXT NOT NULL,
    "vigente_desde" TIMESTAMPTZ(6) NOT NULL,
    "vigente_hasta" TIMESTAMPTZ(6),

    CONSTRAINT "aviso_privacidad_version_pkey" PRIMARY KEY ("id")
);

-- Crear índice
CREATE INDEX "almacen_empresa_id_actualizado_en_idx" ON "almacen"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "almacen_empresa_id_nombre_idx" ON "almacen"("empresa_id", "nombre");

-- Crear índice
CREATE UNIQUE INDEX "almacen_empresa_id_id_key" ON "almacen"("empresa_id", "id");

-- Crear índice
CREATE INDEX "serie_folio_empresa_id_actualizado_en_idx" ON "serie_folio"("empresa_id", "actualizado_en");

-- Crear índice
CREATE UNIQUE INDEX "serie_folio_empresa_id_id_key" ON "serie_folio"("empresa_id", "id");

-- Crear índice
CREATE UNIQUE INDEX "serie_folio_empresa_id_tipo_documento_prefijo_key" ON "serie_folio"("empresa_id", "tipo_documento", "prefijo");

-- Crear índice
CREATE INDEX "pipeline_etapa_empresa_id_actualizado_en_idx" ON "pipeline_etapa"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "pipeline_etapa_empresa_id_orden_idx" ON "pipeline_etapa"("empresa_id", "orden");

-- Crear índice
CREATE UNIQUE INDEX "pipeline_etapa_empresa_id_id_key" ON "pipeline_etapa"("empresa_id", "id");

-- Crear índice
CREATE INDEX "plantilla_mensaje_empresa_id_actualizado_en_idx" ON "plantilla_mensaje"("empresa_id", "actualizado_en");

-- Crear índice
CREATE UNIQUE INDEX "plantilla_mensaje_empresa_id_id_key" ON "plantilla_mensaje"("empresa_id", "id");

-- Crear índice
CREATE UNIQUE INDEX "plantilla_mensaje_empresa_id_clave_canal_key" ON "plantilla_mensaje"("empresa_id", "clave", "canal");

-- Crear índice
CREATE INDEX "consentimiento_empresa_id_actualizado_en_idx" ON "consentimiento"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "consentimiento_empresa_id_usuario_id_idx" ON "consentimiento"("empresa_id", "usuario_id");

-- Crear índice
CREATE UNIQUE INDEX "consentimiento_empresa_id_id_key" ON "consentimiento"("empresa_id", "id");

-- Crear índice
CREATE UNIQUE INDEX "auth_token_token_hash_key" ON "auth_token"("token_hash");

-- Crear índice
CREATE INDEX "auth_token_usuario_id_tipo_idx" ON "auth_token"("usuario_id", "tipo");

-- Crear índice
CREATE INDEX "auth_token_expira_en_idx" ON "auth_token"("expira_en");

-- Crear índice
CREATE UNIQUE INDEX "aviso_privacidad_version_empresa_id_tipo_version_key" ON "aviso_privacidad_version"("empresa_id", "tipo", "version") NULLS NOT DISTINCT;

-- Agregar llave foránea
ALTER TABLE "almacen" ADD CONSTRAINT "almacen_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "almacen" ADD CONSTRAINT "almacen_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "almacen" ADD CONSTRAINT "almacen_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "serie_folio" ADD CONSTRAINT "serie_folio_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "serie_folio" ADD CONSTRAINT "serie_folio_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "serie_folio" ADD CONSTRAINT "serie_folio_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "pipeline_etapa" ADD CONSTRAINT "pipeline_etapa_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "pipeline_etapa" ADD CONSTRAINT "pipeline_etapa_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "pipeline_etapa" ADD CONSTRAINT "pipeline_etapa_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "plantilla_mensaje" ADD CONSTRAINT "plantilla_mensaje_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "plantilla_mensaje" ADD CONSTRAINT "plantilla_mensaje_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "plantilla_mensaje" ADD CONSTRAINT "plantilla_mensaje_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "consentimiento" ADD CONSTRAINT "consentimiento_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "consentimiento" ADD CONSTRAINT "consentimiento_aviso_version_id_fkey" FOREIGN KEY ("aviso_version_id") REFERENCES "aviso_privacidad_version"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "consentimiento" ADD CONSTRAINT "consentimiento_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "consentimiento" ADD CONSTRAINT "consentimiento_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "consentimiento" ADD CONSTRAINT "consentimiento_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "auth_token" ADD CONSTRAINT "auth_token_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "aviso_privacidad_version" ADD CONSTRAINT "aviso_privacidad_version_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

SELECT public.habilitar_rls('public.almacen'::regclass);
ALTER TABLE almacen ADD CONSTRAINT almacen_version_check CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON almacen FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX almacen_activos_idx ON almacen (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX almacen_creado_por_idx ON almacen (empresa_id, creado_por);
CREATE INDEX almacen_actualizado_por_idx ON almacen (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.serie_folio'::regclass);
ALTER TABLE serie_folio ADD CONSTRAINT serie_folio_version_check CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON serie_folio FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX serie_folio_activos_idx ON serie_folio (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX serie_folio_creado_por_idx ON serie_folio (empresa_id, creado_por);
CREATE INDEX serie_folio_actualizado_por_idx ON serie_folio (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.pipeline_etapa'::regclass);
ALTER TABLE pipeline_etapa ADD CONSTRAINT pipeline_etapa_version_check CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON pipeline_etapa FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX pipeline_etapa_activos_idx ON pipeline_etapa (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX pipeline_etapa_creado_por_idx ON pipeline_etapa (empresa_id, creado_por);
CREATE INDEX pipeline_etapa_actualizado_por_idx ON pipeline_etapa (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.plantilla_mensaje'::regclass);
ALTER TABLE plantilla_mensaje ADD CONSTRAINT plantilla_mensaje_version_check CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON plantilla_mensaje FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX plantilla_mensaje_activos_idx ON plantilla_mensaje (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX plantilla_mensaje_creado_por_idx ON plantilla_mensaje (empresa_id, creado_por);
CREATE INDEX plantilla_mensaje_actualizado_por_idx ON plantilla_mensaje (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.consentimiento'::regclass);
ALTER TABLE consentimiento ADD CONSTRAINT consentimiento_version_check CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON consentimiento FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX consentimiento_activos_idx ON consentimiento (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX consentimiento_creado_por_idx ON consentimiento (empresa_id, creado_por);
CREATE INDEX consentimiento_actualizado_por_idx ON consentimiento (empresa_id, actualizado_por);

ALTER TABLE auth_token ADD CONSTRAINT auth_token_tipo_check CHECK (tipo IN ('verificar_correo', 'restablecer_password'));
ALTER TABLE auth_token ADD CONSTRAINT auth_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$');
ALTER TABLE auth_token ADD CONSTRAINT auth_token_fechas_check CHECK (
 expira_en > creado_en AND (usado_en IS NULL OR (usado_en >= creado_en AND usado_en < expira_en))
 AND (revocado_en IS NULL OR revocado_en >= creado_en));
ALTER TABLE sesion ADD CONSTRAINT sesion_rotacion_check CHECK (usada_en IS NULL OR (
 revocada_en IS NOT NULL AND usada_en >= creado_en AND usada_en < expira_en));
ALTER TABLE almacen ADD CONSTRAINT almacen_nombre_check CHECK (length(btrim(nombre)) BETWEEN 1 AND 200);
CREATE UNIQUE INDEX almacen_principal_idx ON almacen (empresa_id) WHERE es_principal AND activo AND eliminado_en IS NULL;
ALTER TABLE serie_folio ADD CONSTRAINT serie_folio_tipo_check CHECK (tipo_documento IN ('cotizacion','pedido','nota_venta','recibo'));
ALTER TABLE serie_folio ADD CONSTRAINT serie_folio_numero_check CHECK (ultimo_numero >= 0);
ALTER TABLE serie_folio ADD CONSTRAINT serie_folio_prefijo_check CHECK (prefijo ~ '^[A-Z][A-Z0-9]{0,9}-$');
ALTER TABLE pipeline_etapa ADD CONSTRAINT pipeline_etapa_tipo_check CHECK (tipo IN ('abierta','ganada','perdida'));
ALTER TABLE pipeline_etapa ADD CONSTRAINT pipeline_etapa_rangos_check CHECK (orden >= 0 AND probabilidad BETWEEN 0 AND 100);
ALTER TABLE pipeline_etapa ADD CONSTRAINT pipeline_etapa_nombre_check CHECK (length(btrim(nombre)) BETWEEN 1 AND 200);
ALTER TABLE plantilla_mensaje ADD CONSTRAINT plantilla_mensaje_clave_check CHECK (clave IN ('cobro','cotizacion','seguimiento'));
ALTER TABLE plantilla_mensaje ADD CONSTRAINT plantilla_mensaje_canal_check CHECK (canal IN ('whatsapp','correo'));
ALTER TABLE plantilla_mensaje ADD CONSTRAINT plantilla_mensaje_texto_check CHECK (length(btrim(texto)) BETWEEN 1 AND 20000);
ALTER TABLE consentimiento ADD CONSTRAINT consentimiento_finalidad_check CHECK (finalidad IN ('principal','comunicaciones','marketing'));
ALTER TABLE consentimiento ADD CONSTRAINT consentimiento_medio_check CHECK (medio IN ('app','verbal','formulario','importado'));
ALTER TABLE consentimiento ADD CONSTRAINT consentimiento_fechas_check CHECK (revocado_en IS NULL OR revocado_en >= otorgado_en);
ALTER TABLE consentimiento ADD CONSTRAINT consentimiento_empresa_usuario_fkey FOREIGN KEY (empresa_id, usuario_id)
 REFERENCES membresia (empresa_id, usuario_id) ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE aviso_privacidad_version ADD CONSTRAINT aviso_privacidad_tipo_check CHECK (tipo IN ('integral','simplificado'));
ALTER TABLE aviso_privacidad_version ADD CONSTRAINT aviso_privacidad_version_check CHECK (length(btrim(version)) BETWEEN 1 AND 80 AND length(btrim(contenido)) > 0);
ALTER TABLE aviso_privacidad_version ADD CONSTRAINT aviso_privacidad_fechas_check CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde);

ALTER TABLE aviso_privacidad_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE aviso_privacidad_version FORCE ROW LEVEL SECURITY;
CREATE POLICY lectura ON aviso_privacidad_version FOR SELECT USING (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY crear_propia ON aviso_privacidad_version FOR INSERT TO nucleo_app WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY actualizar_propia ON aviso_privacidad_version FOR UPDATE TO nucleo_app USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY eliminar_propia ON aviso_privacidad_version FOR DELETE TO nucleo_app USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY siembra ON aviso_privacidad_version TO nucleo_migrator USING (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);

-- La llave simple permite el aviso global; el trigger impide enlazar un aviso ajeno.
CREATE FUNCTION public.validar_aviso_empresa() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.aviso_privacidad_version WHERE id = NEW.aviso_version_id
   AND (empresa_id IS NULL OR empresa_id = NEW.empresa_id)) THEN
   RAISE foreign_key_violation USING MESSAGE = 'El aviso no está disponible para esta empresa.';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER aviso_de_empresa BEFORE INSERT OR UPDATE OF empresa_id, aviso_version_id ON consentimiento FOR EACH ROW EXECUTE FUNCTION public.validar_aviso_empresa();
REVOKE ALL ON FUNCTION public.validar_aviso_empresa() FROM PUBLIC, nucleo_app;
COMMIT;
