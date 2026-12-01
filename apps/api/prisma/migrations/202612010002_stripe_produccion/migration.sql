BEGIN;

ALTER TABLE nucleo_jobs.evento_facturacion_stripe ADD COLUMN modo_real boolean NOT NULL DEFAULT false;

ALTER TABLE nucleo_jobs.evento_facturacion_stripe
  DROP CONSTRAINT evento_facturacion_stripe_tipo_referencia_check,
  ADD CONSTRAINT evento_facturacion_stripe_tipo_referencia_check CHECK (
    (tipo IN ('invoice.payment_succeeded', 'invoice.payment_failed') AND referencia ~ '^in_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'checkout.session.expired' AND ((modo_real AND referencia ~ '^cs_live_[A-Za-z0-9_]{1,128}$')
      OR (NOT modo_real AND referencia ~ '^cs_test_[A-Za-z0-9_]{1,128}$')))
    OR (tipo IN ('customer.subscription.updated', 'customer.subscription.deleted') AND referencia ~ '^sub_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'customer.updated' AND referencia ~ '^cus_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'charge.refunded' AND referencia ~ '^ch_[A-Za-z0-9_]{1,128}$')
    OR (tipo IN ('refund.created', 'refund.updated') AND referencia ~ '^re_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'charge.dispute.closed' AND referencia ~ '^du_[A-Za-z0-9_]{1,128}$')
  );

DROP INDEX nucleo_jobs.evento_facturacion_stripe_pendiente_idx;
CREATE INDEX evento_facturacion_stripe_pendiente_idx
  ON nucleo_jobs.evento_facturacion_stripe(modo_real, reintentar_en, id)
  WHERE procesado_en IS NULL AND intentos < 12;

CREATE FUNCTION nucleo_jobs.registrar_evento_stripe(evento text, clase text, objeto text, es_real boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO nucleo_jobs.evento_facturacion_stripe (id, tipo, referencia, modo_real)
    VALUES (evento, clase, objeto, es_real) ON CONFLICT (id) DO NOTHING;
  RETURN (
    SELECT procesado_en IS NULL
    FROM nucleo_jobs.evento_facturacion_stripe
    WHERE id = evento AND tipo = clase AND referencia = objeto AND modo_real = es_real
  );
END;
$$;

CREATE FUNCTION nucleo_jobs.reclamar_evento_stripe(es_real boolean)
RETURNS TABLE(id text, tipo text, referencia text, llave uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH siguiente AS (
    SELECT e.id
    FROM nucleo_jobs.evento_facturacion_stripe e
    WHERE e.modo_real = es_real
      AND e.procesado_en IS NULL
      AND e.intentos < 12
      AND e.reintentar_en <= CURRENT_TIMESTAMP
      AND (e.reclamado_hasta IS NULL OR e.reclamado_hasta <= CURRENT_TIMESTAMP)
    ORDER BY e.reintentar_en, e.id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE nucleo_jobs.evento_facturacion_stripe e
  SET reclamado_hasta = CURRENT_TIMESTAMP + interval '90 seconds',
      llave_reclamo = gen_random_uuid(), intentos = e.intentos + 1
  FROM siguiente
  WHERE e.id = siguiente.id
  RETURNING e.id, e.tipo, e.referencia, e.llave_reclamo;
$$;

REVOKE ALL ON FUNCTION nucleo_jobs.registrar_evento_stripe(text,text,text,boolean),
  nucleo_jobs.reclamar_evento_stripe(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nucleo_jobs.registrar_evento_stripe(text,text,text,boolean),
  nucleo_jobs.reclamar_evento_stripe(boolean) TO nucleo_app;

DO $$
DECLARE rol text;
BEGIN
  FOR rol IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format(
      'REVOKE ALL ON FUNCTION nucleo_jobs.registrar_evento_stripe(text,text,text,boolean), nucleo_jobs.reclamar_evento_stripe(boolean) FROM %I',
      rol
    );
  END LOOP;
END;
$$;

-- Una versión anterior de la API y la consola local siguen operando solo en pruebas.
CREATE OR REPLACE FUNCTION nucleo_jobs.registrar_evento_stripe(evento text, clase text, objeto text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT nucleo_jobs.registrar_evento_stripe(evento, clase, objeto, false);
$$;

CREATE OR REPLACE FUNCTION nucleo_jobs.reclamar_evento_stripe()
RETURNS TABLE(id text, tipo text, referencia text, llave uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM nucleo_jobs.reclamar_evento_stripe(false);
$$;

CREATE OR REPLACE FUNCTION nucleo_jobs.completar_evento_stripe(evento text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH completado AS (
    UPDATE nucleo_jobs.evento_facturacion_stripe SET procesado_en = CURRENT_TIMESTAMP
    WHERE id = evento AND NOT modo_real AND procesado_en IS NULL AND llave_reclamo IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM completado);
$$;

COMMIT;
