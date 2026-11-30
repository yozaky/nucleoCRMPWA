BEGIN;
ALTER TABLE nucleo_jobs.evento_facturacion_stripe
  DROP CONSTRAINT evento_facturacion_stripe_check,
  ADD CONSTRAINT evento_facturacion_stripe_tipo_referencia_check CHECK (
    (
      tipo IN ('invoice.payment_succeeded', 'invoice.payment_failed')
      AND referencia ~ '^in_[A-Za-z0-9_]{1,128}$'
    )
    OR (tipo = 'checkout.session.expired' AND referencia ~ '^cs_test_[A-Za-z0-9_]{1,128}$')
    OR (
      tipo IN ('customer.subscription.updated', 'customer.subscription.deleted')
      AND referencia ~ '^sub_[A-Za-z0-9_]{1,128}$'
    )
  );
COMMIT;
