BEGIN;

CREATE TABLE public.cambio_plan_stripe (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
  suscripcion_id uuid NOT NULL,
  oferta_id uuid NOT NULL REFERENCES public.oferta_suscripcion(id) ON DELETE RESTRICT,
  creado_por uuid NOT NULL,
  sesion_id uuid NOT NULL,
  autorizado_hasta timestamptz NOT NULL,
  efectivo_en timestamptz NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  estado text NOT NULL DEFAULT 'preparada'
    CHECK (estado IN ('preparada','programada','aplicada','cancelada','caducada')),
  programa_externo text CHECK (programa_externo IS NULL OR programa_externo ~ '^sub_sched_[A-Za-z0-9_]{1,128}$'),
  FOREIGN KEY (empresa_id,suscripcion_id) REFERENCES public.suscripcion(empresa_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (empresa_id,creado_por) REFERENCES public.membresia(empresa_id,id) ON DELETE RESTRICT
);

CREATE INDEX cambio_plan_stripe_empresa_id_suscripcion_id_efectivo_en_idx
  ON public.cambio_plan_stripe (empresa_id,suscripcion_id,efectivo_en);
CREATE UNIQUE INDEX cambio_plan_stripe_abierto_uq
  ON public.cambio_plan_stripe (empresa_id,suscripcion_id) WHERE estado IN ('preparada','programada');
ALTER TABLE public.cambio_plan_stripe OWNER TO nucleo_migrator;
SELECT public.habilitar_rls('public.cambio_plan_stripe'::regclass);
REVOKE ALL ON TABLE public.cambio_plan_stripe FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT ON TABLE public.cambio_plan_stripe TO nucleo_app;
GRANT UPDATE (sesion_id, autorizado_hasta, estado, programa_externo) ON public.cambio_plan_stripe TO nucleo_app;

COMMIT;
