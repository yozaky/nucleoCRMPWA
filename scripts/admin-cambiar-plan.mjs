import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PLANES } from '../packages/shared/dist/index.js';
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
    // 1. Localizar la empresa (por UUID, slug o nombre comercial)
    const esUuid = UUID_REGEX.test(empresaArg);
    let empresaFila;

    if (esUuid) {
      await cliente.query("SELECT set_config('app.empresa_id', $1, false)", [empresaArg]);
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
    await cliente.query('BEGIN');
    try {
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
      const resSuscripcion = await cliente.query(
        `SELECT s.id, s.plan_id, p.clave AS plan_clave,
                CASE WHEN s.periodo_actual_fin <= NOW() THEN s.periodo_actual_fin END AS periodo_anterior_fin
         FROM suscripcion s
         JOIN plan p ON p.id = s.plan_id
         WHERE s.empresa_id = $1 AND s.eliminado_en IS NULL
         ORDER BY s.inicio_en DESC, s.creado_en DESC
         LIMIT 1`,
        [empresaId],
      );

      if (resSuscripcion.rows.length === 0) {
        throw new Error(
          `La empresa "${empresaNombre}" (${empresaId}) no tiene una suscripción activa.`,
        );
      }

      const suscripcionId = resSuscripcion.rows[0].id;
      const planAnteriorClave = resSuscripcion.rows[0].plan_clave;

      // Actualizar la suscripción
      const resActualizar = await cliente.query(
        `UPDATE suscripcion
         SET plan_id = $1,
             estado = 'activa',
             periodo_actual_fin = CASE WHEN periodo_actual_fin <= NOW() THEN NULL ELSE periodo_actual_fin END,
             gracia_hasta = NULL,
             cancelar_al_final = FALSE,
             actualizado_en = NOW(),
             actualizado_por = NULL,
             version = version + 1
         WHERE id = $2 AND empresa_id = $3
         RETURNING id, actualizado_en`,
        [nuevoPlanId, suscripcionId, empresaId],
      );

      const cambiadoEn = resActualizar.rows[0].actualizado_en.toISOString();

      // Registrar en bitácora de auditoría
      const cambiosJson = JSON.stringify({
        plan_anterior: planAnteriorClave,
        plan_nuevo: nuevoPlanClave,
        motivo,
        operador_cli: true,
        ...(resSuscripcion.rows[0].periodo_anterior_fin
          ? { periodo_anterior_fin: resSuscripcion.rows[0].periodo_anterior_fin.toISOString() }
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
        plan_anterior: planAnteriorClave,
        plan_nuevo: nuevoPlanClave,
        capacidades,
        limites,
        cambiado_en: cambiadoEn,
      };
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    }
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
