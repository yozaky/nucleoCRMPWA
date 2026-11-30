BEGIN;

ALTER TABLE nucleo_jobs.evento_facturacion_stripe
  DROP CONSTRAINT evento_facturacion_stripe_tipo_referencia_check,
  ADD CONSTRAINT evento_facturacion_stripe_tipo_referencia_check CHECK (
    (tipo IN ('invoice.payment_succeeded', 'invoice.payment_failed') AND referencia ~ '^in_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'checkout.session.expired' AND referencia ~ '^cs_test_[A-Za-z0-9_]{1,128}$')
    OR (tipo IN ('customer.subscription.updated', 'customer.subscription.deleted') AND referencia ~ '^sub_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'charge.refunded' AND referencia ~ '^ch_[A-Za-z0-9_]{1,128}$')
    OR (tipo IN ('refund.created', 'refund.updated') AND referencia ~ '^re_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'charge.dispute.closed' AND referencia ~ '^du_[A-Za-z0-9_]{1,128}$')
  );

CREATE TABLE public.reversion_cobro_stripe (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES public.empresa(id) ON DELETE RESTRICT,
  cobro_id uuid NOT NULL,
  tipo text NOT NULL,
  referencia_externa text NOT NULL,
  cargo_externo text NOT NULL CHECK (cargo_externo ~ '^ch_[A-Za-z0-9_]{1,128}$'),
  monto_centavos integer NOT NULL CHECK (monto_centavos > 0),
  creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (empresa_id, cobro_id) REFERENCES public.cobro_suscripcion(empresa_id, id) ON DELETE RESTRICT,
  CONSTRAINT reversion_cobro_stripe_referencia_uq UNIQUE (empresa_id, tipo, referencia_externa),
  CONSTRAINT reversion_cobro_stripe_tipo_check CHECK (
    (tipo = 'reembolso_total' AND referencia_externa = cargo_externo)
    OR (tipo = 'contracargo_perdido' AND referencia_externa ~ '^du_[A-Za-z0-9_]{1,128}$')
  )
);

CREATE INDEX reversion_cobro_stripe_empresa_id_cobro_id_idx ON public.reversion_cobro_stripe (empresa_id, cobro_id);
ALTER TABLE public.reversion_cobro_stripe OWNER TO nucleo_migrator;
SELECT public.habilitar_rls('public.reversion_cobro_stripe'::regclass);
REVOKE ALL ON TABLE public.reversion_cobro_stripe FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT ON TABLE public.reversion_cobro_stripe TO nucleo_app;

COMMIT;
