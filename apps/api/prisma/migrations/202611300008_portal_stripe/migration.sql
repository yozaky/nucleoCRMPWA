BEGIN;

ALTER TABLE nucleo_jobs.evento_facturacion_stripe
  DROP CONSTRAINT evento_facturacion_stripe_tipo_referencia_check,
  ADD CONSTRAINT evento_facturacion_stripe_tipo_referencia_check CHECK (
    (tipo IN ('invoice.payment_succeeded', 'invoice.payment_failed') AND referencia ~ '^in_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'checkout.session.expired' AND referencia ~ '^cs_test_[A-Za-z0-9_]{1,128}$')
    OR (tipo IN ('customer.subscription.updated', 'customer.subscription.deleted') AND referencia ~ '^sub_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'customer.updated' AND referencia ~ '^cus_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'charge.refunded' AND referencia ~ '^ch_[A-Za-z0-9_]{1,128}$')
    OR (tipo IN ('refund.created', 'refund.updated') AND referencia ~ '^re_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'charge.dispute.closed' AND referencia ~ '^du_[A-Za-z0-9_]{1,128}$')
  );

COMMIT;
