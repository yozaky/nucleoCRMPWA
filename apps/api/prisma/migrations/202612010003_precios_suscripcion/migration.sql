BEGIN;

-- Cada contrato de Stripe conserva su referencia a la oferta que se autorizó.
UPDATE public.plan AS p
SET precio_mensual_mxn = nuevos.mensual,
    precio_anual_mxn = nuevos.anual
FROM (VALUES
  ('inicio', 149.00, 1490.00),
  ('negocio', 299.00, 2990.00),
  ('crece', 499.00, 4990.00)
) AS nuevos(clave, mensual, anual)
WHERE p.clave = nuevos.clave;

COMMIT;
