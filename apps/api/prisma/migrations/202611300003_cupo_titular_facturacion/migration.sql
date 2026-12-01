CREATE OR REPLACE FUNCTION public.excedentes_cupo_gratis(p_empresa uuid, p_ahora timestamptz)
RETURNS TABLE (membresia_id uuid, usuario_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH titular AS (
    SELECT COALESCE(
      (SELECT titular_id FROM public.titular_facturacion WHERE empresa_id = p_empresa),
      (SELECT titular_id FROM public.intento_pago_stripe
       WHERE empresa_id = p_empresa AND estado <> 'cerrado')
    ) AS id
  ), miembros AS (
    SELECT m.id, m.usuario_id, m.creado_en,
      r.clave = 'dueno' AND u.estado = 'activo' AND u.correo_verificado_en IS NOT NULL AS dueno_elegible
    FROM public.membresia m
    JOIN public.empresa e ON e.id = m.empresa_id
    JOIN public.rol r ON r.id = m.rol_id
    JOIN public.usuario u ON u.id = m.usuario_id
    WHERE m.empresa_id = p_empresa AND e.estado = 'activa'
      AND m.estado = 'activa' AND m.eliminado_en IS NULL
      AND m.desde <= p_ahora AND (m.hasta IS NULL OR m.hasta > p_ahora)
  ), dueno AS (
    SELECT m.id FROM miembros m CROSS JOIN titular t WHERE m.dueno_elegible
    ORDER BY (m.id = t.id) DESC NULLS LAST, m.creado_en, m.id LIMIT 1
  ), cupo AS (
    SELECT l.valor FROM public.plan_limite l JOIN public.plan p ON p.id = l.plan_id
    WHERE p.clave = 'gratis' AND l.limite_clave = 'usuarios' AND l.valor IS NOT NULL
  )
  SELECT m.id, m.usuario_id FROM miembros m CROSS JOIN dueno d CROSS JOIN cupo
  WHERE m.id <> d.id
  ORDER BY m.creado_en, m.id
  OFFSET GREATEST(0, (SELECT valor FROM cupo) - 1);
$$;
