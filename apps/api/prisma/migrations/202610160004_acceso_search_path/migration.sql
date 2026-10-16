BEGIN;
-- Defensa adicional para la función privilegiada: los temporales se resuelven al final.
-- Se agrega otra migración porque la anterior ya se aplicó durante su verificación.
ALTER FUNCTION public.indexar_acceso_membresia() SET search_path = pg_catalog, public, pg_temp;
COMMIT;
