BEGIN;

CREATE TABLE public.oferta_suscripcion (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  plan_id uuid NOT NULL REFERENCES public.plan(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  proveedor text NOT NULL CHECK (proveedor = 'stripe'),
  entorno text NOT NULL CHECK (entorno IN ('prueba', 'produccion')),
  periodicidad text NOT NULL CHECK (periodicidad IN ('mensual', 'anual')),
  moneda text NOT NULL CHECK (moneda ~ '^[A-Z]{3}$'),
  importe_base_centavos integer NOT NULL CHECK (importe_base_centavos > 0),
  impuesto_centavos integer NOT NULL CHECK (impuesto_centavos >= 0),
  monto_centavos integer NOT NULL CHECK (monto_centavos::bigint = importe_base_centavos::bigint + impuesto_centavos),
  precio_externo text NOT NULL CHECK (precio_externo ~ '^price_[A-Za-z0-9]{1,128}$'),
  vigente_desde timestamptz NOT NULL,
  vigente_hasta timestamptz CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT oferta_suscripcion_plan_id_id_key UNIQUE (plan_id, id),
  CONSTRAINT oferta_suscripcion_version_uq UNIQUE (plan_id, proveedor, entorno, periodicidad, moneda, version),
  CONSTRAINT oferta_suscripcion_precio_uq UNIQUE (proveedor, entorno, precio_externo)
);

CREATE INDEX oferta_suscripcion_catalogo_idx
  ON public.oferta_suscripcion (entorno, proveedor, moneda, vigente_desde);

CREATE FUNCTION public.proteger_oferta_suscripcion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(OLD) - 'vigente_hasta') IS DISTINCT FROM (to_jsonb(NEW) - 'vigente_hasta')
      OR OLD.vigente_hasta IS NOT NULL OR NEW.vigente_hasta IS NULL THEN
      RAISE EXCEPTION 'Publica otra versión para cambiar las condiciones de la oferta.'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws(':', 'nucleo:oferta', NEW.plan_id,
    NEW.proveedor, NEW.entorno, NEW.periodicidad, NEW.moneda), 0));
  IF EXISTS (
    SELECT 1 FROM public.oferta_suscripcion o
    WHERE o.plan_id = NEW.plan_id AND o.proveedor = NEW.proveedor AND o.entorno = NEW.entorno
      AND o.periodicidad = NEW.periodicidad AND o.moneda = NEW.moneda
      AND tstzrange(o.vigente_desde, o.vigente_hasta, '[)') &&
          tstzrange(NEW.vigente_desde, NEW.vigente_hasta, '[)')
  ) THEN
    RAISE EXCEPTION 'Ya hay una oferta publicada para esa vigencia.'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER proteger_oferta_suscripcion BEFORE INSERT OR UPDATE ON public.oferta_suscripcion
FOR EACH ROW EXECUTE FUNCTION public.proteger_oferta_suscripcion();

ALTER TABLE public.intento_pago_stripe ADD COLUMN oferta_id uuid,
  ADD FOREIGN KEY (plan_id, oferta_id) REFERENCES public.oferta_suscripcion(plan_id, id) ON DELETE RESTRICT;
ALTER TABLE public.suscripcion ADD COLUMN oferta_id uuid,
  ADD FOREIGN KEY (plan_id, oferta_id) REFERENCES public.oferta_suscripcion(plan_id, id) ON DELETE RESTRICT;
ALTER TABLE public.cobro_suscripcion ADD COLUMN oferta_id uuid
  REFERENCES public.oferta_suscripcion(id) ON DELETE RESTRICT;

ALTER TABLE public.oferta_suscripcion OWNER TO nucleo_migrator;
ALTER FUNCTION public.proteger_oferta_suscripcion() OWNER TO nucleo_migrator;
REVOKE ALL ON TABLE public.oferta_suscripcion FROM PUBLIC, nucleo_app;
REVOKE ALL ON FUNCTION public.proteger_oferta_suscripcion() FROM PUBLIC, nucleo_app;
GRANT SELECT ON TABLE public.oferta_suscripcion TO nucleo_app;

COMMIT;
