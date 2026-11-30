BEGIN;

ALTER TABLE nucleo_jobs.evento_facturacion_stripe
  ADD COLUMN intentos smallint NOT NULL DEFAULT 0 CHECK (intentos BETWEEN 0 AND 12),
  ADD COLUMN reintentar_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN reclamado_hasta timestamptz,
  ADD COLUMN llave_reclamo uuid,
  ADD CHECK ((reclamado_hasta IS NULL) = (llave_reclamo IS NULL));

CREATE INDEX evento_facturacion_stripe_pendiente_idx
  ON nucleo_jobs.evento_facturacion_stripe(reintentar_en, id)
  WHERE procesado_en IS NULL AND intentos < 12;

CREATE FUNCTION nucleo_jobs.reclamar_evento_stripe()
RETURNS TABLE(id text, tipo text, referencia text, llave uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH siguiente AS (
    SELECT e.id
    FROM nucleo_jobs.evento_facturacion_stripe e
    WHERE e.procesado_en IS NULL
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

CREATE FUNCTION nucleo_jobs.resolver_evento_stripe(evento text, reclamo uuid, aplicado boolean)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH resuelto AS (
    UPDATE nucleo_jobs.evento_facturacion_stripe
    SET procesado_en = CASE WHEN aplicado THEN CURRENT_TIMESTAMP END,
        reintentar_en = CASE
          WHEN aplicado THEN reintentar_en
          ELSE CURRENT_TIMESTAMP + make_interval(secs => LEAST(300, 5 * (1 << LEAST(6, intentos - 1))))
        END,
        reclamado_hasta = NULL, llave_reclamo = NULL
    WHERE id = evento AND llave_reclamo = reclamo
      AND procesado_en IS NULL AND reclamado_hasta > CURRENT_TIMESTAMP
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM resuelto);
$$;

REVOKE ALL ON FUNCTION nucleo_jobs.reclamar_evento_stripe(),
  nucleo_jobs.resolver_evento_stripe(text,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION nucleo_jobs.reclamar_evento_stripe(),
  nucleo_jobs.resolver_evento_stripe(text,uuid,boolean) TO nucleo_app;

DO $$
DECLARE
  rol text;
BEGIN
  FOR rol IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format(
      'REVOKE ALL ON FUNCTION nucleo_jobs.reclamar_evento_stripe(), nucleo_jobs.resolver_evento_stripe(text,uuid,boolean) FROM %I',
      rol
    );
  END LOOP;
END;
$$;

-- Permite que una API anterior termine eventos durante el cambio de versión.
CREATE OR REPLACE FUNCTION nucleo_jobs.completar_evento_stripe(evento text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH completado AS (
    UPDATE nucleo_jobs.evento_facturacion_stripe SET procesado_en = CURRENT_TIMESTAMP
    WHERE id = evento AND procesado_en IS NULL AND llave_reclamo IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM completado);
$$;

SELECT nucleo_jobs.create_queue(
  'stripe_procesar',
  '{"policy":"standard","partition":false,"expireInSeconds":120,"retryLimit":3,"retryDelay":5,"retryBackoff":true}'::jsonb
);

COMMIT;
