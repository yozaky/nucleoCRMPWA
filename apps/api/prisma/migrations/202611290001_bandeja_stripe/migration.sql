BEGIN;

CREATE TABLE nucleo_jobs.evento_facturacion_stripe (
  id text PRIMARY KEY CHECK (id ~ '^evt_[A-Za-z0-9_]{1,128}$'),
  tipo text NOT NULL,
  referencia text NOT NULL,
  recibido_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  procesado_en timestamptz,
  CHECK (
    (tipo = 'invoice.payment_succeeded' AND referencia ~ '^in_[A-Za-z0-9_]{1,128}$')
    OR (tipo = 'checkout.session.expired' AND referencia ~ '^cs_test_[A-Za-z0-9_]{1,128}$')
    OR (
      tipo IN ('customer.subscription.updated', 'customer.subscription.deleted')
      AND referencia ~ '^sub_[A-Za-z0-9_]{1,128}$'
    )
  )
);

ALTER TABLE nucleo_jobs.evento_facturacion_stripe ENABLE ROW LEVEL SECURITY;
ALTER TABLE nucleo_jobs.evento_facturacion_stripe FORCE ROW LEVEL SECURITY;
CREATE POLICY proceso_facturacion ON nucleo_jobs.evento_facturacion_stripe
  TO nucleo_migrator USING (true) WITH CHECK (true);
REVOKE ALL ON nucleo_jobs.evento_facturacion_stripe FROM PUBLIC, nucleo_app;

CREATE FUNCTION nucleo_jobs.registrar_evento_stripe(evento text, clase text, objeto text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO nucleo_jobs.evento_facturacion_stripe (id, tipo, referencia)
    VALUES (evento, clase, objeto) ON CONFLICT (id) DO NOTHING;
  RETURN (
    SELECT procesado_en IS NULL
    FROM nucleo_jobs.evento_facturacion_stripe
    WHERE id = evento AND tipo = clase AND referencia = objeto
  );
END;
$$;

CREATE FUNCTION nucleo_jobs.completar_evento_stripe(evento text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH completado AS (
    UPDATE nucleo_jobs.evento_facturacion_stripe SET procesado_en = CURRENT_TIMESTAMP
    WHERE id = evento AND procesado_en IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM completado);
$$;

REVOKE ALL ON FUNCTION nucleo_jobs.registrar_evento_stripe(text,text,text),
  nucleo_jobs.completar_evento_stripe(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nucleo_jobs.registrar_evento_stripe(text,text,text),
  nucleo_jobs.completar_evento_stripe(text) TO nucleo_app;

DO $$
DECLARE
  rol text;
BEGIN
  FOR rol IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON nucleo_jobs.evento_facturacion_stripe FROM %I', rol);
    EXECUTE format(
      'REVOKE ALL ON FUNCTION nucleo_jobs.registrar_evento_stripe(text,text,text), nucleo_jobs.completar_evento_stripe(text) FROM %I',
      rol
    );
  END LOOP;
END;
$$;

COMMIT;
