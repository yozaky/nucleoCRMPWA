BEGIN;

-- Extensiones idempotentes, también presentes en bases recién preparadas.
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;

-- Crear esquema
CREATE SCHEMA IF NOT EXISTS "public";

-- Crear tabla
CREATE TABLE "usuario" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "correo" CITEXT NOT NULL,
    "correo_verificado_en" TIMESTAMPTZ(6),
    "password_hash" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT,
    "idioma" TEXT NOT NULL DEFAULT 'es-MX',
    "estado" TEXT NOT NULL DEFAULT 'activo',
    "intentos_fallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueado_hasta" TIMESTAMPTZ(6),
    "ultimo_acceso_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "empresa" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "slug" TEXT NOT NULL,
    "nombre_comercial" TEXT NOT NULL,
    "razon_social" TEXT,
    "rfc" TEXT,
    "regimen_fiscal" TEXT,
    "cp_fiscal" TEXT,
    "telefono" TEXT,
    "correo" CITEXT,
    "logo_archivo_id" UUID,
    "zona_horaria" TEXT NOT NULL DEFAULT 'America/Mexico_City',
    "moneda" TEXT NOT NULL DEFAULT 'MXN',
    "permite_stock_negativo" BOOLEAN NOT NULL DEFAULT true,
    "estado" TEXT NOT NULL DEFAULT 'activa',
    "terminos_version" TEXT,
    "terminos_aceptados_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "empresa_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "rol" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID,
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "es_sistema" BOOLEAN NOT NULL,

    CONSTRAINT "rol_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "permiso" (
    "clave" TEXT NOT NULL,
    "modulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,

    CONSTRAINT "permiso_pkey" PRIMARY KEY ("clave")
);

-- Crear tabla
CREATE TABLE "rol_permiso" (
    "rol_id" UUID NOT NULL,
    "permiso_clave" TEXT NOT NULL,
    "alcance" TEXT NOT NULL,

    CONSTRAINT "rol_permiso_pkey" PRIMARY KEY ("rol_id","permiso_clave")
);

-- Crear tabla
CREATE TABLE "membresia" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "usuario_id" UUID NOT NULL,
    "rol_id" UUID NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'activa',
    "alcance_datos" TEXT NOT NULL DEFAULT 'todos',
    "desde" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hasta" TIMESTAMPTZ(6),

    CONSTRAINT "membresia_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "invitacion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "correo" CITEXT NOT NULL,
    "rol_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "aceptada_en" TIMESTAMPTZ(6),
    "invitada_por" UUID NOT NULL,

    CONSTRAINT "invitacion_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "sesion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "usuario_id" UUID NOT NULL,
    "empresa_id" UUID NOT NULL,
    "dispositivo_id" UUID,
    "refresh_hash" CHAR(64) NOT NULL,
    "familia_id" UUID NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "revocada_en" TIMESTAMPTZ(6),
    "ip_truncada" TEXT,
    "user_agent" TEXT,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesion_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "dispositivo" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "usuario_id" UUID NOT NULL,
    "plataforma" TEXT NOT NULL,
    "nombre" TEXT,
    "version_app" TEXT,
    "ultimo_sync_en" TIMESTAMPTZ(6),

    CONSTRAINT "dispositivo_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "push_suscripcion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "dispositivo_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "endpoint_o_token" TEXT NOT NULL,
    "claves" JSONB,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "push_suscripcion_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "mfa_metodo" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "usuario_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'totp',
    "secreto_cifrado" TEXT NOT NULL,
    "confirmado_en" TIMESTAMPTZ(6),

    CONSTRAINT "mfa_metodo_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "plan" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "precio_mensual_mxn" DECIMAL(14,2) NOT NULL,
    "precio_anual_mxn" DECIMAL(14,2) NOT NULL,
    "dias_prueba" INTEGER NOT NULL DEFAULT 0,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL,

    CONSTRAINT "plan_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "capacidad" (
    "clave" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,

    CONSTRAINT "capacidad_pkey" PRIMARY KEY ("clave")
);

-- Crear tabla
CREATE TABLE "plan_capacidad" (
    "plan_id" UUID NOT NULL,
    "capacidad_clave" TEXT NOT NULL,

    CONSTRAINT "plan_capacidad_pkey" PRIMARY KEY ("plan_id","capacidad_clave")
);

-- Crear tabla
CREATE TABLE "plan_limite" (
    "plan_id" UUID NOT NULL,
    "limite_clave" TEXT NOT NULL,
    "valor" INTEGER,

    CONSTRAINT "plan_limite_pkey" PRIMARY KEY ("plan_id","limite_clave")
);

-- Crear tabla
CREATE TABLE "suscripcion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "plan_id" UUID NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'activa',
    "periodicidad" TEXT NOT NULL DEFAULT 'mensual',
    "inicio_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "periodo_actual_fin" TIMESTAMPTZ(6),
    "gracia_hasta" TIMESTAMPTZ(6),
    "cancelar_al_final" BOOLEAN NOT NULL DEFAULT false,
    "proveedor_pago" TEXT NOT NULL DEFAULT 'manual',
    "referencia_externa" TEXT,

    CONSTRAINT "suscripcion_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "suscripcion_ajuste" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "suscripcion_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "valor" INTEGER,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "vigente_hasta" TIMESTAMPTZ(6),
    "motivo" TEXT,

    CONSTRAINT "suscripcion_ajuste_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "cobro_suscripcion" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "suscripcion_id" UUID NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "moneda" TEXT NOT NULL DEFAULT 'MXN',
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "proveedor" TEXT,
    "referencia_externa" TEXT,
    "periodo_inicio" TIMESTAMPTZ(6),
    "periodo_fin" TIMESTAMPTZ(6),
    "pagado_en" TIMESTAMPTZ(6),

    CONSTRAINT "cobro_suscripcion_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "uso_empresa" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "limite_clave" TEXT NOT NULL,
    "periodo" TEXT NOT NULL DEFAULT 'total',
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "uso_empresa_pkey" PRIMARY KEY ("empresa_id","limite_clave","periodo")
);

-- Crear tabla
CREATE TABLE "archivo" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eliminado_en" TIMESTAMPTZ(6),
    "creado_por" UUID,
    "actualizado_por" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "categoria" TEXT NOT NULL,
    "nombre_original" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamano_bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "ruta_storage" TEXT NOT NULL,
    "subido_por" UUID,

    CONSTRAINT "archivo_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "unidad_medida" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "clave_sat" TEXT,
    "nombre" TEXT NOT NULL,
    "abreviatura" TEXT NOT NULL,

    CONSTRAINT "unidad_medida_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "impuesto" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "empresa_id" UUID,
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tasa" DECIMAL(6,4),
    "codigo_sat" TEXT,

    CONSTRAINT "impuesto_pkey" PRIMARY KEY ("id")
);

-- Crear tabla
CREATE TABLE "metodo_pago" (
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "codigo_sat" TEXT,

    CONSTRAINT "metodo_pago_pkey" PRIMARY KEY ("clave")
);

-- Crear índice
CREATE UNIQUE INDEX "usuario_correo_key" ON "usuario"("correo");

-- Crear índice
CREATE UNIQUE INDEX "empresa_slug_key" ON "empresa"("slug");

-- Crear índice
CREATE UNIQUE INDEX "rol_empresa_id_clave_key" ON "rol"("empresa_id", "clave") NULLS NOT DISTINCT;

-- Crear índice
CREATE INDEX "membresia_empresa_id_actualizado_en_idx" ON "membresia"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "membresia_empresa_id_rol_id_idx" ON "membresia"("empresa_id", "rol_id");

-- Crear índice
CREATE UNIQUE INDEX "membresia_empresa_id_id_key" ON "membresia"("empresa_id", "id");

-- Crear índice
CREATE UNIQUE INDEX "membresia_empresa_id_usuario_id_key" ON "membresia"("empresa_id", "usuario_id");

-- Crear índice
CREATE INDEX "invitacion_empresa_id_actualizado_en_idx" ON "invitacion"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "invitacion_empresa_id_correo_idx" ON "invitacion"("empresa_id", "correo");

-- Crear índice
CREATE UNIQUE INDEX "invitacion_empresa_id_id_key" ON "invitacion"("empresa_id", "id");

-- Crear índice
CREATE UNIQUE INDEX "invitacion_empresa_id_token_hash_key" ON "invitacion"("empresa_id", "token_hash");

-- Crear índice
CREATE UNIQUE INDEX "sesion_refresh_hash_key" ON "sesion"("refresh_hash");

-- Crear índice
CREATE INDEX "sesion_usuario_id_revocada_en_idx" ON "sesion"("usuario_id", "revocada_en");

-- Crear índice
CREATE INDEX "sesion_familia_id_idx" ON "sesion"("familia_id");

-- Crear índice
CREATE INDEX "sesion_empresa_id_usuario_id_idx" ON "sesion"("empresa_id", "usuario_id");

-- Crear índice
CREATE UNIQUE INDEX "dispositivo_usuario_id_id_key" ON "dispositivo"("usuario_id", "id");

-- Crear índice
CREATE INDEX "push_suscripcion_dispositivo_id_idx" ON "push_suscripcion"("dispositivo_id");

-- Crear índice
CREATE UNIQUE INDEX "mfa_metodo_usuario_id_tipo_key" ON "mfa_metodo"("usuario_id", "tipo");

-- Crear índice
CREATE UNIQUE INDEX "plan_clave_key" ON "plan"("clave");

-- Crear índice
CREATE INDEX "suscripcion_empresa_id_actualizado_en_idx" ON "suscripcion"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "suscripcion_empresa_id_estado_idx" ON "suscripcion"("empresa_id", "estado");

-- Crear índice
CREATE UNIQUE INDEX "suscripcion_empresa_id_id_key" ON "suscripcion"("empresa_id", "id");

-- Crear índice
CREATE INDEX "suscripcion_ajuste_empresa_id_actualizado_en_idx" ON "suscripcion_ajuste"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "suscripcion_ajuste_empresa_id_suscripcion_id_idx" ON "suscripcion_ajuste"("empresa_id", "suscripcion_id");

-- Crear índice
CREATE UNIQUE INDEX "suscripcion_ajuste_empresa_id_id_key" ON "suscripcion_ajuste"("empresa_id", "id");

-- Crear índice
CREATE INDEX "cobro_suscripcion_empresa_id_actualizado_en_idx" ON "cobro_suscripcion"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "cobro_suscripcion_empresa_id_suscripcion_id_idx" ON "cobro_suscripcion"("empresa_id", "suscripcion_id");

-- Crear índice
CREATE UNIQUE INDEX "cobro_suscripcion_empresa_id_id_key" ON "cobro_suscripcion"("empresa_id", "id");

-- Crear índice
CREATE INDEX "uso_empresa_empresa_id_actualizado_en_idx" ON "uso_empresa"("empresa_id", "actualizado_en");

-- Crear índice
CREATE UNIQUE INDEX "uso_empresa_empresa_id_id_key" ON "uso_empresa"("empresa_id", "id");

-- Crear índice
CREATE INDEX "archivo_empresa_id_actualizado_en_idx" ON "archivo"("empresa_id", "actualizado_en");

-- Crear índice
CREATE INDEX "archivo_empresa_id_categoria_idx" ON "archivo"("empresa_id", "categoria");

-- Crear índice
CREATE UNIQUE INDEX "archivo_empresa_id_id_key" ON "archivo"("empresa_id", "id");

-- Crear índice
CREATE UNIQUE INDEX "unidad_medida_clave_sat_key" ON "unidad_medida"("clave_sat");

-- Crear índice
CREATE UNIQUE INDEX "impuesto_empresa_id_clave_key" ON "impuesto"("empresa_id", "clave") NULLS NOT DISTINCT;

-- Agregar llave foránea
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_id_logo_archivo_id_fkey" FOREIGN KEY ("id", "logo_archivo_id") REFERENCES "archivo"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "rol" ADD CONSTRAINT "rol_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_permiso_clave_fkey" FOREIGN KEY ("permiso_clave") REFERENCES "permiso"("clave") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "rol"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_empresa_id_invitada_por_fkey" FOREIGN KEY ("empresa_id", "invitada_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_usuario_id_dispositivo_id_fkey" FOREIGN KEY ("usuario_id", "dispositivo_id") REFERENCES "dispositivo"("usuario_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "dispositivo" ADD CONSTRAINT "dispositivo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "push_suscripcion" ADD CONSTRAINT "push_suscripcion_dispositivo_id_fkey" FOREIGN KEY ("dispositivo_id") REFERENCES "dispositivo"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "mfa_metodo" ADD CONSTRAINT "mfa_metodo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "plan_capacidad" ADD CONSTRAINT "plan_capacidad_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "plan_capacidad" ADD CONSTRAINT "plan_capacidad_capacidad_clave_fkey" FOREIGN KEY ("capacidad_clave") REFERENCES "capacidad"("clave") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "plan_limite" ADD CONSTRAINT "plan_limite_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_empresa_id_suscripcion_id_fkey" FOREIGN KEY ("empresa_id", "suscripcion_id") REFERENCES "suscripcion"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_empresa_id_suscripcion_id_fkey" FOREIGN KEY ("empresa_id", "suscripcion_id") REFERENCES "suscripcion"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_empresa_id_creado_por_fkey" FOREIGN KEY ("empresa_id", "creado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_empresa_id_actualizado_por_fkey" FOREIGN KEY ("empresa_id", "actualizado_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_empresa_id_subido_por_fkey" FOREIGN KEY ("empresa_id", "subido_por") REFERENCES "membresia"("empresa_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Agregar llave foránea
ALTER TABLE "impuesto" ADD CONSTRAINT "impuesto_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Estados y valores del dominio; los planes y sus precios viven en las tablas.
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_estado_check" CHECK ("estado" IN ('activo', 'bloqueado'));
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_idioma_check" CHECK ("idioma" IN ('es-MX'));
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_estado_check" CHECK ("estado" IN ('activa', 'suspendida', 'cancelada'));
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_moneda_check" CHECK ("moneda" IN ('MXN'));
ALTER TABLE "rol" ADD CONSTRAINT "rol_clave_check" CHECK ("clave" IN ('dueno', 'vendedor', 'caja_almacen', 'contador'));
ALTER TABLE "rol_permiso" ADD CONSTRAINT "rol_permiso_alcance_check" CHECK ("alcance" IN ('todos', 'propios'));
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_estado_check" CHECK ("estado" IN ('invitada', 'activa', 'suspendida', 'baja'));
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_alcance_datos_check" CHECK ("alcance_datos" IN ('todos', 'propios'));
ALTER TABLE "dispositivo" ADD CONSTRAINT "dispositivo_plataforma_check" CHECK ("plataforma" IN ('web', 'android', 'ios'));
ALTER TABLE "push_suscripcion" ADD CONSTRAINT "push_suscripcion_tipo_check" CHECK ("tipo" IN ('webpush', 'fcm'));
ALTER TABLE "mfa_metodo" ADD CONSTRAINT "mfa_metodo_tipo_check" CHECK ("tipo" IN ('totp'));
ALTER TABLE "plan" ADD CONSTRAINT "plan_clave_check" CHECK ("clave" IN ('gratis', 'inicio', 'negocio', 'crece'));
ALTER TABLE "capacidad" ADD CONSTRAINT "capacidad_tipo_check" CHECK ("tipo" IN ('modulo', 'funcion'));
ALTER TABLE "plan_limite" ADD CONSTRAINT "plan_limite_limite_clave_check" CHECK ("limite_clave" IN ('usuarios', 'clientes', 'productos', 'archivos_mb'));
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_estado_check" CHECK ("estado" IN ('prueba', 'activa', 'en_gracia', 'vencida', 'cancelada'));
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_periodicidad_check" CHECK ("periodicidad" IN ('mensual', 'anual'));
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_proveedor_pago_check" CHECK ("proveedor_pago" IN ('manual', 'mercadopago', 'stripe'));
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_tipo_check" CHECK ("tipo" IN ('capacidad', 'limite'));
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_estado_check" CHECK ("estado" IN ('pendiente', 'pagado', 'fallido'));
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_moneda_check" CHECK ("moneda" IN ('MXN'));
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_limite_clave_check" CHECK ("limite_clave" IN ('usuarios', 'clientes', 'productos', 'archivos_mb'));
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_categoria_check" CHECK ("categoria" IN ('logo', 'producto', 'comprobante', 'importacion', 'pdf'));
ALTER TABLE "impuesto" ADD CONSTRAINT "impuesto_clave_check" CHECK ("clave" IN ('iva_16', 'iva_8', 'iva_0', 'exento'));
ALTER TABLE "impuesto" ADD CONSTRAINT "impuesto_tipo_check" CHECK ("tipo" IN ('IVA', 'IEPS'));
ALTER TABLE "metodo_pago" ADD CONSTRAINT "metodo_pago_clave_check" CHECK ("clave" IN ('efectivo', 'transferencia', 'tarjeta', 'deposito', 'cheque', 'otro'));
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_intentos_check" CHECK (intentos_fallidos >= 0);
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_slug_check" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "empresa" ADD CONSTRAINT "empresa_terminos_check" CHECK ((terminos_version IS NULL) = (terminos_aceptados_en IS NULL));
ALTER TABLE "rol" ADD CONSTRAINT "rol_sistema_check" CHECK (es_sistema = (empresa_id IS NULL));
ALTER TABLE "plan" ADD CONSTRAINT "plan_importes_check" CHECK (precio_mensual_mxn >= 0 AND precio_anual_mxn >= 0);
ALTER TABLE "plan" ADD CONSTRAINT "plan_enteros_check" CHECK (dias_prueba >= 0 AND orden >= 0);
ALTER TABLE "capacidad" ADD CONSTRAINT "capacidad_modulo_check" CHECK ((clave IN ('crm', 'ventas', 'inventario')) = (tipo = 'modulo'));
ALTER TABLE "plan_limite" ADD CONSTRAINT "plan_limite_valor_check" CHECK (valor IS NULL OR valor >= 0);
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_fechas_check" CHECK (hasta IS NULL OR hasta >= desde);
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_hash_check" CHECK (token_hash ~ '^[0-9a-f]{64}$');
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_hash_check" CHECK (refresh_hash ~ '^[0-9a-f]{64}$');
ALTER TABLE "sesion" ADD CONSTRAINT "sesion_fechas_check" CHECK (expira_en > creado_en);
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_fechas_check" CHECK (periodo_actual_fin IS NULL OR periodo_actual_fin >= inicio_en);
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_clave_check" CHECK ((tipo = 'capacidad' AND clave IN ('crm','ventas','inventario','crm_avanzado','cotizacion_pdf','importar_excel','panel','contador','soporte_prioritario','datos_cfdi') AND valor IS NOT NULL AND valor IN (0,1)) OR (tipo = 'limite' AND clave IN ('usuarios','clientes','productos','archivos_mb') AND (valor IS NULL OR valor >= 0)));
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_monto_check" CHECK (monto >= 0);
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_fechas_check" CHECK (periodo_fin IS NULL OR periodo_inicio IS NULL OR periodo_fin >= periodo_inicio);
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_valor_check" CHECK (valor >= 0);
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_periodo_check" CHECK (periodo = 'total' OR periodo ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_tamano_check" CHECK (tamano_bytes >= 0);
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_hash_check" CHECK (sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE "impuesto" ADD CONSTRAINT "impuesto_tasa_check" CHECK ((clave = 'exento' AND tasa IS NULL) OR (clave <> 'exento' AND tasa IS NOT NULL AND tasa BETWEEN 0 AND 1));

-- El diccionario y el esquema se fijan para que los índices no dependan de search_path.
CREATE FUNCTION public.f_unaccent(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

CREATE FUNCTION public.actualizar_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.actualizado_en := clock_timestamp();
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.actualizar_fecha() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.actualizado_en := clock_timestamp();
  RETURN NEW;
END;
$$;

-- Seguridad de invocador: solo el dueño de la tabla puede modificar sus políticas.
CREATE FUNCTION public.habilitar_rls(tabla regclass) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$
DECLARE
  esquema text;
BEGIN
  SELECT n.nspname INTO esquema FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.oid = tabla AND c.relkind = 'r';
  IF esquema IS DISTINCT FROM 'public' OR NOT EXISTS (
    SELECT 1 FROM pg_attribute WHERE attrelid = tabla AND attname = 'empresa_id'
      AND atttypid = 'uuid'::regtype AND attnotnull AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'La tabla no admite aislamiento de empresa.';
  END IF;
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tabla);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tabla);
  EXECUTE format('DROP POLICY IF EXISTS aislamiento ON %s', tabla);
  EXECUTE format(
    'CREATE POLICY aislamiento ON %s USING (empresa_id = NULLIF(current_setting(''app.empresa_id'', true), '''')::uuid) WITH CHECK (empresa_id = NULLIF(current_setting(''app.empresa_id'', true), '''')::uuid)', tabla
  );
END;
$$;

CREATE FUNCTION public.validar_rol_empresa() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.rol WHERE id = NEW.rol_id
      AND (empresa_id IS NULL OR empresa_id = NEW.empresa_id)) THEN
    RAISE foreign_key_violation USING MESSAGE = 'El rol no está disponible para esta empresa.';
  END IF;
  RETURN NEW;
END;
$$;

SELECT public.habilitar_rls('public.membresia'::regclass);
ALTER TABLE "membresia" ADD CONSTRAINT "membresia_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "membresia" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "membresia_activos_idx" ON "membresia" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "membresia_creado_por_idx" ON "membresia" (empresa_id, creado_por);
CREATE INDEX "membresia_actualizado_por_idx" ON "membresia" (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.invitacion'::regclass);
ALTER TABLE "invitacion" ADD CONSTRAINT "invitacion_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "invitacion" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "invitacion_activos_idx" ON "invitacion" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "invitacion_creado_por_idx" ON "invitacion" (empresa_id, creado_por);
CREATE INDEX "invitacion_actualizado_por_idx" ON "invitacion" (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.suscripcion'::regclass);
ALTER TABLE "suscripcion" ADD CONSTRAINT "suscripcion_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "suscripcion" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "suscripcion_activos_idx" ON "suscripcion" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "suscripcion_creado_por_idx" ON "suscripcion" (empresa_id, creado_por);
CREATE INDEX "suscripcion_actualizado_por_idx" ON "suscripcion" (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.suscripcion_ajuste'::regclass);
ALTER TABLE "suscripcion_ajuste" ADD CONSTRAINT "suscripcion_ajuste_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "suscripcion_ajuste" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "suscripcion_ajuste_activos_idx" ON "suscripcion_ajuste" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "suscripcion_ajuste_creado_por_idx" ON "suscripcion_ajuste" (empresa_id, creado_por);
CREATE INDEX "suscripcion_ajuste_actualizado_por_idx" ON "suscripcion_ajuste" (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.cobro_suscripcion'::regclass);
ALTER TABLE "cobro_suscripcion" ADD CONSTRAINT "cobro_suscripcion_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "cobro_suscripcion" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "cobro_suscripcion_activos_idx" ON "cobro_suscripcion" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "cobro_suscripcion_creado_por_idx" ON "cobro_suscripcion" (empresa_id, creado_por);
CREATE INDEX "cobro_suscripcion_actualizado_por_idx" ON "cobro_suscripcion" (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.uso_empresa'::regclass);
ALTER TABLE "uso_empresa" ADD CONSTRAINT "uso_empresa_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "uso_empresa" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "uso_empresa_activos_idx" ON "uso_empresa" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "uso_empresa_creado_por_idx" ON "uso_empresa" (empresa_id, creado_por);
CREATE INDEX "uso_empresa_actualizado_por_idx" ON "uso_empresa" (empresa_id, actualizado_por);

SELECT public.habilitar_rls('public.archivo'::regclass);
ALTER TABLE "archivo" ADD CONSTRAINT "archivo_version_check" CHECK (version > 0);
CREATE TRIGGER version_actualizada BEFORE UPDATE ON "archivo" FOR EACH ROW EXECUTE FUNCTION public.actualizar_version();
CREATE INDEX "archivo_activos_idx" ON "archivo" (empresa_id, id) WHERE eliminado_en IS NULL;
CREATE INDEX "archivo_creado_por_idx" ON "archivo" (empresa_id, creado_por);
CREATE INDEX "archivo_actualizado_por_idx" ON "archivo" (empresa_id, actualizado_por);
CREATE TRIGGER fecha_actualizada BEFORE UPDATE ON "usuario" FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha();
CREATE TRIGGER fecha_actualizada BEFORE UPDATE ON "empresa" FOR EACH ROW EXECUTE FUNCTION public.actualizar_fecha();

ALTER TABLE "rol" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rol" FORCE ROW LEVEL SECURITY;
CREATE POLICY lectura ON "rol" FOR SELECT USING (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY crear_propia ON "rol" FOR INSERT TO nucleo_app WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY actualizar_propia ON "rol" FOR UPDATE TO nucleo_app USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY eliminar_propia ON "rol" FOR DELETE TO nucleo_app USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY siembra ON "rol" TO nucleo_migrator USING (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);

ALTER TABLE "impuesto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "impuesto" FORCE ROW LEVEL SECURITY;
CREATE POLICY lectura ON "impuesto" FOR SELECT USING (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY crear_propia ON "impuesto" FOR INSERT TO nucleo_app WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY actualizar_propia ON "impuesto" FOR UPDATE TO nucleo_app USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY eliminar_propia ON "impuesto" FOR DELETE TO nucleo_app USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
CREATE POLICY siembra ON "impuesto" TO nucleo_migrator USING (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (empresa_id IS NULL OR empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);

-- La empresa se aísla por su propio id.
ALTER TABLE empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON empresa USING (id = NULLIF(current_setting('app.empresa_id', true), '')::uuid) WITH CHECK (id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);

-- El permiso de un rol privado no puede revelar filas de otra empresa.
ALTER TABLE rol_permiso ENABLE ROW LEVEL SECURITY;
ALTER TABLE rol_permiso FORCE ROW LEVEL SECURITY;
CREATE POLICY lectura ON rol_permiso FOR SELECT USING (EXISTS (SELECT 1 FROM rol WHERE id = rol_id));
CREATE POLICY siembra ON rol_permiso TO nucleo_migrator USING (EXISTS (SELECT 1 FROM rol WHERE id = rol_id)) WITH CHECK (EXISTS (SELECT 1 FROM rol WHERE id = rol_id));

-- Un rol global es válido para todas las empresas; uno privado solo para la suya.
CREATE TRIGGER rol_de_empresa BEFORE INSERT OR UPDATE OF empresa_id, rol_id ON membresia FOR EACH ROW EXECUTE FUNCTION public.validar_rol_empresa();
CREATE TRIGGER rol_de_empresa BEFORE INSERT OR UPDATE OF empresa_id, rol_id ON invitacion FOR EACH ROW EXECUTE FUNCTION public.validar_rol_empresa();

-- Evita modificar desde la API los catálogos y la historia de migraciones.
REVOKE INSERT, UPDATE, DELETE ON plan, capacidad, permiso, plan_capacidad, plan_limite, unidad_medida, metodo_pago, rol_permiso FROM nucleo_app;
DO $$ BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON public._prisma_migrations FROM nucleo_app;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.habilitar_rls(regclass) FROM PUBLIC, nucleo_app;
REVOKE ALL ON FUNCTION public.actualizar_version(), public.actualizar_fecha(), public.validar_rol_empresa() FROM PUBLIC, nucleo_app;
GRANT EXECUTE ON FUNCTION public.f_unaccent(text) TO nucleo_app;
COMMIT;
