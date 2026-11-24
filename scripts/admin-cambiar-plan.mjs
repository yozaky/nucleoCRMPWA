import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PLANES, regresoAGratis } from '../packages/shared/dist/index.js';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @typedef {'gratis' | 'inicio' | 'negocio' | 'crece'} PlanClave
 * @typedef {'nucleo_dev' | 'nucleo_test'} BaseLocal
 */

/**
 * Parsea los argumentos de línea de comandos.
 * @param {string[]} args
 * @returns {{ empresa: string; plan: PlanClave; motivo: string; base: BaseLocal }}
 */
export function parsearArgumentos(args) {
  const flags = args.filter((a) => a.startsWith('--'));
  const pos = args.filter((a) => !a.startsWith('--'));

  const primerArg = pos[0];
  const segundoArg = pos[1];

  if (!primerArg || !segundoArg) {
    throw new Error(
      'Uso: pnpm admin:cambiar-plan <empresa_id|nombre> <gratis|inicio|negocio|crece> [motivo] [--dev|--test]',
    );
  }

  const empresa = primerArg.trim();
  const planArg = segundoArg.trim().toLowerCase();
  const motivo = pos.slice(2).join(' ').trim() || 'Cambio de plan por consola administrativa (CLI)';

  if (!PLANES.includes(/** @type {PlanClave} */ (planArg))) {
    throw new Error(`Plan inválido: "${planArg}". Los planes válidos son: ${PLANES.join(', ')}.`);
  }

  const base = flags.includes('--test') ? 'nucleo_test' : 'nucleo_dev';

  return {
    empresa,
    plan: /** @type {PlanClave} */ (planArg),
    motivo,
    base,
  };
}

/**
 * Ejecuta el cambio de plan desde CLI de manera segura bajo RLS y con auditoría.
 * @param {string[]} args
 * @param {pg.Client} [clienteExterno]
 */
export async function cambiarPlanCli(args, clienteExterno) {
  const { empresa: empresaArg, plan: nuevoPlanClave, motivo, base } = parsearArgumentos(args);

  let cliente = clienteExterno;
  let cerrarConexion = false;

  if (!cliente) {
    const entorno = await cargarEntornoLocal();
    const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', base);
    cliente = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
    await cliente.connect();
    cerrarConexion = true;
  }

  try {
    await cliente.query('BEGIN');
    // 1. Localizar la empresa (por UUID, slug o nombre comercial)
    const esUuid = UUID_REGEX.test(empresaArg);
    let empresaFila;

    if (esUuid) {
      await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaArg]);
      const res = await cliente.query(
        'SELECT id, nombre_comercial, slug, estado FROM empresa WHERE id = $1',
        [empresaArg],
      );
      empresaFila = res.rows[0];
    } else {
      const res = await cliente.query(
        'SELECT id, nombre_comercial, slug, estado FROM empresa WHERE slug = LOWER($1) OR LOWER(nombre_comercial) = LOWER($1)',
        [empresaArg],
      );
      if (res.rows.length > 1) {
        throw new Error(
          `Múltiples empresas coinciden con el identificador "${empresaArg}". Especifica el UUID de la empresa.`,
        );
      }
      empresaFila = res.rows[0];
    }

    if (!empresaFila) {
      throw new Error(
        `No se encontró ninguna empresa con el identificador o nombre "${empresaArg}".`,
      );
    }

    if (empresaFila.estado !== 'activa') {
      throw new Error(
        `La empresa "${empresaFila.nombre_comercial}" no está activa (estado actual: ${empresaFila.estado}).`,
      );
    }

    const empresaId = empresaFila.id;
    const empresaNombre = empresaFila.nombre_comercial;

    // 2. Ejecutar la actualización en una transacción bajo RLS
    await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaId]);
    await cliente.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))', [
      `nucleo:cupos:${empresaId}`,
    ]);

    // Verificar que el nuevo plan existe
    const resPlan = await cliente.query('SELECT id, clave, nombre FROM plan WHERE clave = $1', [
      nuevoPlanClave,
    ]);
    if (resPlan.rows.length === 0) {
      throw new Error(`El plan "${nuevoPlanClave}" no existe en el catálogo.`);
    }
    const nuevoPlanId = resPlan.rows[0].id;

    // Localizar la suscripción activa actual
    const ahora = new Date();
    const resSuscripcion = await cliente.query(
      `SELECT s.id, p.clave AS plan_clave, s.estado, s.periodo_actual_fin, s.gracia_hasta, s.cancelar_al_final
         FROM suscripcion s
         JOIN plan p ON p.id = s.plan_id
         WHERE s.empresa_id = $1 AND s.eliminado_en IS NULL AND s.inicio_en <= $2
         ORDER BY s.inicio_en DESC, s.creado_en DESC, s.id DESC
         LIMIT 1`,
      [empresaId, ahora],
    );

    if (resSuscripcion.rows.length === 0) {
      throw new Error(
        `La empresa "${empresaNombre}" (${empresaId}) no tiene una suscripción activa.`,
      );
    }

    const anterior = resSuscripcion.rows[0];
    const bajarAGratis = nuevoPlanClave === 'gratis' && anterior.plan_clave !== 'gratis';
    if (bajarAGratis || regresoAGratis(anterior, anterior.plan_clave, ahora))
      await cliente.query('SELECT public.aplicar_cupo_gratis($1::uuid, $2::timestamptz)', [
        empresaId,
        ahora,
      ]);
    const periodoTerminado = anterior.periodo_actual_fin && anterior.periodo_actual_fin <= ahora;

    // Actualizar la suscripción
    const resActualizar = bajarAGratis
      ? await cliente.query(
          'INSERT INTO suscripcion (empresa_id, plan_id, inicio_en) VALUES ($1, $2, $3) RETURNING id, actualizado_en',
          [empresaId, nuevoPlanId, ahora],
        )
      : await cliente.query(
          `UPDATE suscripcion
         SET plan_id = $1,
             estado = 'activa',
             periodo_actual_fin = CASE WHEN $4 THEN NULL ELSE periodo_actual_fin END,
             gracia_hasta = NULL,
             cancelar_al_final = FALSE,
             actualizado_en = NOW(),
             actualizado_por = NULL,
             version = version + 1
         WHERE id = $2 AND empresa_id = $3
         RETURNING id, actualizado_en`,
          [nuevoPlanId, anterior.id, empresaId, !!periodoTerminado],
        );

    const { id: suscripcionId, actualizado_en } = resActualizar.rows[0];
    const cambiadoEn = actualizado_en.toISOString();

    // Registrar en bitácora de auditoría
    const cambiosJson = JSON.stringify({
      plan_anterior: anterior.plan_clave,
      plan_nuevo: nuevoPlanClave,
      motivo,
      operador_cli: true,
      ...(bajarAGratis ? { suscripcion_anterior_id: anterior.id } : {}),
      ...(periodoTerminado
        ? { periodo_anterior_fin: anterior.periodo_actual_fin.toISOString() }
        : {}),
    });

    await cliente.query(
      `INSERT INTO bitacora_auditoria (
           empresa_id, accion, entidad_tipo, entidad_id, cambios, ocurrio_en
         ) VALUES (
           $1, 'cambio_plan', 'suscripcion', $2, $3::jsonb, NOW()
         )`,
      [empresaId, suscripcionId, cambiosJson],
    );

    // Consultar capacidades y límites del nuevo plan
    const resCaps = await cliente.query(
      'SELECT capacidad_clave FROM plan_capacidad WHERE plan_id = $1 ORDER BY capacidad_clave',
      [nuevoPlanId],
    );
    const capacidades = resCaps.rows.map((r) => r.capacidad_clave);

    const resLimites = await cliente.query(
      'SELECT limite_clave, valor FROM plan_limite WHERE plan_id = $1 ORDER BY limite_clave',
      [nuevoPlanId],
    );
    /** @type {Record<string, number | null>} */
    const limites = {};
    for (const fila of resLimites.rows) {
      limites[fila.limite_clave] = fila.valor;
    }

    await cliente.query('COMMIT');

    return {
      empresa_id: empresaId,
      empresa_nombre: empresaNombre,
      suscripcion_id: suscripcionId,
      plan_anterior: anterior.plan_clave,
      plan_nuevo: nuevoPlanClave,
      capacidades,
      limites,
      cambiado_en: cambiadoEn,
    };
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    if (cerrarConexion && cliente) {
      await cliente.end();
    }
  }
}

// Ejecución directa si se invoca como script principal
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const res = await cambiarPlanCli(process.argv.slice(2));
    console.log('Cambio de plan realizado exitosamente:');
    console.log(`- Empresa: ${res.empresa_nombre} (${res.empresa_id})`);
    console.log(`- Plan: ${res.plan_anterior} -> ${res.plan_nuevo}`);
    console.log(`- Fecha: ${res.cambiado_en}`);
    console.log(`- Capacidades activas: ${res.capacidades.join(', ')}`);
    console.log(`- Limites: ${JSON.stringify(res.limites)}`);
    process.exit(0);
  } catch (error) {
    console.error(
      `Error al cambiar el plan: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }
}
