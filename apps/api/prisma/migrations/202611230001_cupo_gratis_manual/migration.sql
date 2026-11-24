-- La API y la consola comparten el criterio de cupo bajo el contexto RLS vigente.
CREATE FUNCTION public.excedentes_cupo_gratis(p_empresa uuid, p_ahora timestamptz)
RETURNS TABLE (membresia_id uuid, usuario_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH miembros AS (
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
    SELECT id FROM miembros WHERE dueno_elegible ORDER BY creado_en, id LIMIT 1
  ), cupo AS (
    SELECT l.valor FROM public.plan_limite l JOIN public.plan p ON p.id = l.plan_id
    WHERE p.clave = 'gratis' AND l.limite_clave = 'usuarios' AND l.valor IS NOT NULL
  )
  SELECT m.id, m.usuario_id FROM miembros m CROSS JOIN dueno d CROSS JOIN cupo
  WHERE m.id <> d.id
  ORDER BY m.creado_en, m.id
  OFFSET GREATEST(0, (SELECT valor FROM cupo) - 1);
$$;

CREATE FUNCTION public.aplicar_cupo_gratis(p_empresa uuid, p_ahora timestamptz)
RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  membresias uuid[];
  usuarios uuid[];
BEGIN
  IF p_empresa IS DISTINCT FROM NULLIF(current_setting('app.empresa_id', true), '')::uuid THEN
    RETURN 0;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('nucleo:cupos:' || p_empresa::text, 0));

  WITH suspendidas AS (
    UPDATE public.membresia m SET estado = 'suspendida', actualizado_por = NULL
    FROM public.excedentes_cupo_gratis(p_empresa, p_ahora) x
    WHERE m.empresa_id = p_empresa AND m.id = x.membresia_id AND m.estado = 'activa'
    RETURNING m.id, m.usuario_id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]), COALESCE(array_agg(usuario_id), ARRAY[]::uuid[])
    INTO membresias, usuarios FROM suspendidas;

  -- Una sentencia nueva ve sesiones emitidas mientras la suspensión esperaba su bloqueo.
  UPDATE public.sesion SET revocada_en = p_ahora
  WHERE empresa_id = p_empresa AND usuario_id = ANY(usuarios) AND revocada_en IS NULL;

  INSERT INTO public.bitacora_auditoria (empresa_id, accion, entidad_tipo, entidad_id, cambios, ocurrio_en)
  SELECT p_empresa, 'actualizar', 'membresia', id,
    jsonb_build_object('estado_anterior', 'activa', 'estado_nuevo', 'suspendida', 'motivo', 'cupo_gratis'),
    p_ahora
  FROM unnest(membresias) AS ids(id);

  RETURN cardinality(membresias);
END
$$;

REVOKE ALL ON FUNCTION public.excedentes_cupo_gratis(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.aplicar_cupo_gratis(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.excedentes_cupo_gratis(uuid, timestamptz) TO nucleo_app, nucleo_migrator;
GRANT EXECUTE ON FUNCTION public.aplicar_cupo_gratis(uuid, timestamptz) TO nucleo_app, nucleo_migrator;
