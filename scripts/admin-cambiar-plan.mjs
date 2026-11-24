import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  PLANES,
  coberturaPlanManualSchema,
  regresoAGratis,
} from '../packages/shared/dist/index.js';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @typedef {'gratis' | 'inicio' | 'negocio' | 'crece'} PlanClave
 * @typedef {'nucleo_dev' | 'nucleo_test'} BaseLocal
 */

/**
 * Parsea los argumentos de línea de comandos.
 * @param {string[]} args
 * @returns {{ empresa: string; plan: PlanClave; motivo: string; base: BaseLocal; fin: string | undefined; gracia: string | undefined }}
 */
export function parsearArgumentos(args) {
  const flags = args.filter((a) => a.startsWith('--'));
  const pos = args.filter((a) => !a.startsWith('--'));
  const desconocida = flags.find(
    (flag) => !['--dev', '--test', '--fin', '--gracia'].includes(flag.split('=')[0] ?? ''),
  );
  if (desconocida || flags.some((flag) => /^--(?:test|dev)=/.test(flag)))
    throw new Error('Usa solo las opciones --dev, --test, --fin y --gracia.');
  if (flags.includes('--dev') && flags.includes('--test'))
    throw new Error('Elige solo una base local con --dev o --test.');

  const primerArg = pos[0];
  const segundoArg = pos[1];

  if (!primerArg || !segundoArg) {
    throw new Error(
      'Uso: pnpm admin:cambiar-plan <empresa_id> <gratis|inicio|negocio|crece> [motivo] [--dev|--test] [--fin=<fecha ISO>] [--gracia=<fecha ISO>]',
    );
  }

  const empresa = primerArg.trim();
  const planArg = segundoArg.trim().toLowerCase();
  const motivo = pos.slice(2).join(' ').trim() || 'Cambio de plan por consola administrativa (CLI)';

  if (!PLANES.includes(/** @type {PlanClave} */ (planArg))) {
    throw new Error(`Plan inválido: "${planArg}". Los planes válidos son: ${PLANES.join(', ')}.`);
  }

  const fin = valorFecha(flags, '--fin');
  const gracia = valorFecha(flags, '--gracia');
  const cobertura = coberturaPlanManualSchema.safeParse({
    plan_clave: planArg,
    periodo_actual_fin: fin,
    gracia_hasta: gracia,
  });
  if (!cobertura.success) {
    const detalle = cobertura.error.issues[0];
    throw new Error(
      detalle?.code === 'custom'
        ? detalle.message
        : 'Las fechas deben incluir hora y zona. Ejemplo: 2027-01-01T00:00:00-06:00.',
    );
  }
  const base = flags.includes('--test') ? 'nucleo_test' : 'nucleo_dev';

  return {
    empresa,
    plan: cobertura.data.plan_clave,
    motivo,
    base,
    fin,
    gracia,
  };
}

/** @param {string[]} flags @param {string} clave */
function valorFecha(flags, clave) {
  const coincidencias = flags.filter((flag) => flag === clave || flag.startsWith(`${clave}=`));
  if (coincidencias.length === 0) return undefined;
  const [opcion] = coincidencias;
  const valor = opcion?.slice(clave.length + 1);
  if (coincidencias.length > 1 || !valor)
    throw new Error(`Indica una sola fecha con ${clave}=<fecha ISO>.`);
  return valor;
}

/**
 * Ejecuta el cambio de plan desde CLI de manera segura bajo RLS y con auditoría.
 * @param {string[]} args
 * @param {pg.Client} [clienteExterno]
 */
export async function cambiarPlanCli(args, clienteExterno) {
  const {
    empresa: empresaArg,
    plan: nuevoPlanClave,
    motivo,
    base,
    fin,
    gracia,
  } = parsearArgumentos(args);

  let cliente = clienteExterno;
  let cerrarConexion = false;

  if (!cliente) {
    const entorno = await cargarEntornoLocal();
    const url = validarUrlLocal(entorno.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
    url.pathname = `/${base}`;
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
    const pago = await cliente.query(
      "SELECT id FROM intento_pago_stripe WHERE empresa_id = $1 AND estado <> 'cerrado' LIMIT 1",
      [empresaId],
    );
    if (pago.rowCount) throw new Error('La suscripción está gestionada por Stripe.');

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
    const finNuevo = fin ? new Date(fin) : null;
    const graciaNueva = gracia ? new Date(gracia) : null;
    if (finNuevo && finNuevo <= ahora)
      throw new Error('El fin del periodo debe ser posterior a ahora.');
    const resSuscripcion = await cliente.query(
      `SELECT s.id, p.clave AS plan_clave, s.estado, s.periodicidad, s.periodo_actual_fin, s.gracia_hasta, s.cancelar_al_final, s.proveedor_pago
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
    if (anterior.proveedor_pago === 'stripe' && anterior.periodo_actual_fin > ahora)
      throw new Error('La vigencia pagada se conserva hasta el final del periodo.');
    const bajarAGratis = nuevoPlanClave === 'gratis' && anterior.plan_clave !== 'gratis';
    if (bajarAGratis || regresoAGratis(anterior, anterior.plan_clave, ahora))
      await cliente.query('SELECT public.aplicar_cupo_gratis($1::uuid, $2::timestamptz)', [
        empresaId,
        ahora,
      ]);
    const mismaCobertura =
      nuevoPlanClave === anterior.plan_clave &&
      finNuevo?.getTime() === anterior.periodo_actual_fin?.getTime() &&
      graciaNueva?.getTime() === anterior.gracia_hasta?.getTime();
    const crearPeriodo =
      anterior.proveedor_pago === 'stripe' ||
      bajarAGratis ||
      (finNuevo !== null && !mismaCobertura) ||
      (anterior.periodo_actual_fin && anterior.periodo_actual_fin <= ahora);

    // Actualizar la suscripción
    const resActualizar = crearPeriodo
      ? await cliente.query(
          `INSERT INTO suscripcion (empresa_id, plan_id, inicio_en, periodicidad, periodo_actual_fin, gracia_hasta)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, actualizado_en`,
          [
            empresaId,
            nuevoPlanId,
            ahora,
            bajarAGratis ? 'mensual' : anterior.periodicidad,
            finNuevo,
            graciaNueva,
          ],
        )
      : await cliente.query(
          `UPDATE suscripcion
         SET plan_id = $1,
             estado = 'activa',
             gracia_hasta = CASE WHEN periodo_actual_fin IS NULL THEN NULL ELSE gracia_hasta END,
             cancelar_al_final = FALSE,
             actualizado_en = NOW(),
             actualizado_por = NULL,
             version = version + 1
         WHERE id = $2 AND empresa_id = $3
         RETURNING id, actualizado_en`,
          [nuevoPlanId, anterior.id, empresaId],
        );

    const { id: suscripcionId, actualizado_en } = resActualizar.rows[0];
    const cambiadoEn = actualizado_en.toISOString();

    // Registrar en bitácora de auditoría
    const cambiosJson = JSON.stringify({
      plan_anterior: anterior.plan_clave,
      plan_nuevo: nuevoPlanClave,
      motivo,
      operador_cli: true,
      ...(crearPeriodo ? { suscripcion_anterior_id: anterior.id } : {}),
      ...(finNuevo ? { periodo_actual_fin: finNuevo.toISOString() } : {}),
      ...(graciaNueva ? { gracia_hasta: graciaNueva.toISOString() } : {}),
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
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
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
