BEGIN;

ALTER TABLE public.pago ADD COLUMN moneda TEXT NOT NULL DEFAULT 'MXN';
ALTER TABLE public.pago ADD CONSTRAINT pago_moneda_check CHECK (moneda IN ('MXN', 'USD', 'EUR'));

CREATE FUNCTION public.verificar_moneda_aplicacion_pago() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.pago p JOIN public.nota_venta n
      ON n.empresa_id=p.empresa_id AND n.id=NEW.nota_venta_id
    WHERE p.empresa_id=NEW.empresa_id AND p.id=NEW.pago_id AND p.moneda<>n.moneda
  ) THEN
    RAISE EXCEPTION 'El pago y la nota deben usar la misma moneda' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER moneda_aplicacion_pago BEFORE INSERT OR UPDATE ON public.pago_aplicacion
FOR EACH ROW EXECUTE FUNCTION public.verificar_moneda_aplicacion_pago();

CREATE FUNCTION public.proteger_moneda_pago() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
BEGIN
  RAISE EXCEPTION 'La moneda de un pago registrado es inmutable' USING ERRCODE='23514';
END;
$$;

CREATE TRIGGER moneda_pago_inmutable BEFORE UPDATE OF moneda ON public.pago
FOR EACH ROW WHEN (OLD.moneda IS DISTINCT FROM NEW.moneda) EXECUTE FUNCTION public.proteger_moneda_pago();

COMMIT;
