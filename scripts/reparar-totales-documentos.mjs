// Repara documentos cuya cabecera no coincide con la suma de sus partidas vivas
// (por ejemplo, filas sembradas con totales escritos a mano). Recalcula subtotal,
// descuento_total, impuestos_total y total desde las partidas no eliminadas con
// redondeo half-up a dos decimales, y ajusta total_pagado, saldo, estatus_cobro
// de las notas emitidas y el saldo_cache de sus clientes con las mismas reglas
// que el API (calcularSaldoNota y calcularSaldoCliente).
//
// Uso: node scripts/reparar-totales-documentos.mjs [--aplicar] [--forzar] [--url <cadena>]
// Sin --aplicar imprime el plan (dry-run). La cadena de conexión
// nunca se imprime; se toma de --url, DATABASE_ADMIN_URL o DATABASE_URL. Debe
// conectar con un rol propietario o superusuario: las tablas tienen RLS forzada
// y el rol de la API no ve filas sin contexto de empresa.
//
// Los documentos enviados son históricos por diseño (disparadores documento_
// inmutable/documento_protegido): la corrección de un borrador aplica con la
// regla normal; un documento congelado se omite y se reporta. Solo --forzar,
// pensada para datos demo sembrados con totales a mano y ejecutada por un
// superusuario, deshabilita temporalmente esos tres disparadores y los vuelve
// a habilitar al terminar.
//
// Si una nota tuviera abonos que excedan el total recalculado, se omite y se
// reporta para revisión manual (no se fuerza un saldo negativo).
import pg from 'pg';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

const argumentos = process.argv.slice(2);
const aplicar = argumentos.includes('--aplicar');
const forzar = argumentos.includes('--forzar');
const indiceUrl = argumentos.indexOf('--url');
let connectionString;
if (indiceUrl >= 0) {
  // Otras bases (por ejemplo Supabase) se pasan explícitamente con --url.
  connectionString = argumentos[indiceUrl + 1];
  if (!connectionString) {
    console.error('--url requiere una cadena de conexión.');
    process.exit(1);
  }
} else {
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_ADMIN_URL, 'postgres', 'postgres');
  url.pathname = '/nucleo_dev';
  connectionString = url.href;
}

const tablas = [
  { tabla: 'cotizacion', col: 'cotizacion_id' },
  { tabla: 'pedido', col: 'pedido_id' },
  { tabla: 'nota_venta', col: 'nota_venta_id' },
];

const cliente = new pg.Client({
  connectionString,
  connectionTimeoutMillis: 10000,
  statement_timeout: 60_000,
});
await cliente.connect();

const encontrados = [];
for (const { tabla, col } of tablas) {
  const filas = await cliente.query(
    `SELECT d.id::text, d.folio,
       d.subtotal::text AS cab_subtotal, d.descuento_total::text AS cab_descuento,
       d.impuestos_total::text AS cab_impuestos, d.total::text AS cab_total,
       COALESCE((SELECT round(sum(p.importe),2) FROM ${tabla}_partida p
         WHERE p.empresa_id = d.empresa_id AND p.${col} = d.id AND p.eliminado_en IS NULL), 0)::text AS suma_importe,
       COALESCE((SELECT round(sum(p.cantidad * p.precio_unitario * p.descuento_pct / 100),2) FROM ${tabla}_partida p
         WHERE p.empresa_id = d.empresa_id AND p.${col} = d.id AND p.eliminado_en IS NULL), 0)::text AS suma_descuento,
       COALESCE((SELECT round(sum(p.impuesto_monto),2) FROM ${tabla}_partida p
         WHERE p.empresa_id = d.empresa_id AND p.${col} = d.id AND p.eliminado_en IS NULL), 0)::text AS suma_iva,
       COALESCE((SELECT round(sum(p.total_partida),2) FROM ${tabla}_partida p
         WHERE p.empresa_id = d.empresa_id AND p.${col} = d.id AND p.eliminado_en IS NULL), 0)::text AS suma_total
     FROM ${tabla} d`,
  );
  for (const f of filas.rows) {
    if (
      f.cab_subtotal === f.suma_importe &&
      f.cab_descuento === f.suma_descuento &&
      f.cab_impuestos === f.suma_iva &&
      f.cab_total === f.suma_total
    )
      continue;
    encontrados.push({ tabla, ...f });
  }
}

if (!encontrados.length) {
  console.log('Sin descuadres: todas las cabeceras coinciden con sus partidas vivas.');
  await cliente.end();
  process.exit(0);
}

console.log(`Documentos con cabecera descuadrada: ${encontrados.length}`);
for (const f of encontrados)
  console.log(
    `${f.tabla} ${f.folio}: cabecera ${f.cab_subtotal}/${f.cab_descuento}/${f.cab_impuestos}/${f.cab_total} -> partidas ${f.suma_importe}/${f.suma_descuento}/${f.suma_iva}/${f.suma_total}`,
  );

if (!aplicar) {
  console.log('Dry-run: sin cambios. Repite con --aplicar para corregir.');
  await cliente.end();
  process.exit(0);
}

const disparadores = [
  'cotizacion|documento_inmutable',
  'pedido|documento_protegido',
  'nota_venta|documento_protegido',
];

try {
  await cliente.query('BEGIN');
  if (forzar)
    for (const d of disparadores) {
      const [tabla, nombre] = d.split('|');
      await cliente.query(`ALTER TABLE ${tabla} DISABLE TRIGGER ${nombre}`);
    }
  let corregidos = 0;
  let congelados = 0;
  let saldosOmitidos = 0;
  const clientesAfectados = new Set();
  for (const f of encontrados) {
    const { tabla } = tablas.find((t) => t.tabla === f.tabla);
    await cliente.query('SAVEPOINT documento');
    try {
      if (tabla === 'nota_venta') {
        // El CHECK exige una sola instrucción: para notas emitidas los saldos van
        // junto con los totales; en borrador saldo y total_pagado permanecen en cero.
        const nota = await cliente.query(
          `SELECT n.estado,
             COALESCE((SELECT sum(a.monto_aplicado) FROM pago_aplicacion a
               JOIN pago p ON p.empresa_id = a.empresa_id AND p.id = a.pago_id
               WHERE a.empresa_id = n.empresa_id AND a.nota_venta_id = n.id
                 AND p.estado = 'aplicado' AND p.eliminado_en IS NULL), 0)::text AS pagado,
             n.fecha_vencimiento::text AS vencimiento, e.zona_horaria,
             n.cliente_id::text AS cliente_id
           FROM nota_venta n JOIN empresa e ON e.id = n.empresa_id
           WHERE n.id = $1::uuid`,
          [f.id],
        );
        const d = nota.rows[0];
        if (!d) throw new Error('La nota de venta desapareció durante la corrección.');
        if (d.estado === 'emitida') {
          if (Number(d.pagado) > Number(f.suma_total)) {
            saldosOmitidos += 1;
            console.log(
              `nota_venta ${f.folio} omitida: sus abonos (${d.pagado}) exceden el total recalculado (${f.suma_total}). Revisar manualmente.`,
            );
            await cliente.query('RELEASE SAVEPOINT documento');
            continue;
          }
          const saldo = (Number(f.suma_total) - Number(d.pagado)).toFixed(2);
          const hoy = new Intl.DateTimeFormat('en-CA', {
            timeZone: d.zona_horaria,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date());
          const estatus =
            Number(saldo) === 0
              ? 'pagada'
              : d.vencimiento && d.vencimiento.slice(0, 10) < hoy
                ? 'vencida'
                : Number(d.pagado) === 0
                  ? 'pendiente'
                  : 'parcial';
          await cliente.query(
            `UPDATE nota_venta
             SET subtotal = $1::numeric, descuento_total = $2::numeric,
               impuestos_total = $3::numeric, total = $4::numeric,
               total_pagado = $5::numeric, saldo = $6::numeric, estatus_cobro = $7::text
             WHERE id = $8::uuid`,
            [
              f.suma_importe,
              f.suma_descuento,
              f.suma_iva,
              f.suma_total,
              d.pagado,
              saldo,
              estatus,
              f.id,
            ],
          );
          clientesAfectados.add(d.cliente_id);
        } else {
          await cliente.query(
            `UPDATE nota_venta
             SET subtotal = $1::numeric, descuento_total = $2::numeric,
               impuestos_total = $3::numeric, total = $4::numeric
             WHERE id = $5::uuid`,
            [f.suma_importe, f.suma_descuento, f.suma_iva, f.suma_total, f.id],
          );
        }
      } else {
        await cliente.query(
          `UPDATE ${tabla}
           SET subtotal = $1::numeric, descuento_total = $2::numeric,
             impuestos_total = $3::numeric, total = $4::numeric
           WHERE id = $5::uuid`,
          [f.suma_importe, f.suma_descuento, f.suma_iva, f.suma_total, f.id],
        );
      }
    } catch (error) {
      await cliente.query('ROLLBACK TO SAVEPOINT documento');
      if (error.code === '23514' && !forzar) {
        congelados += 1;
        console.log(
          `${tabla} ${f.folio} omitido: el documento ya no es borrador y conserva sus datos históricos por diseño. Repite con --forzar solo si es un dato demo sembrado a mano.`,
        );
        continue;
      }
      throw error;
    }
    corregidos += 1;
  }
  for (const clienteId of clientesAfectados) {
    await cliente.query(
      `UPDATE cliente c
       SET saldo_cache = (
         COALESCE((SELECT sum(n.saldo) FROM nota_venta n
           WHERE n.empresa_id = c.empresa_id AND n.cliente_id = c.id
             AND n.estado = 'emitida' AND n.eliminado_en IS NULL), 0)
         - COALESCE((SELECT sum(p.monto - p.monto_aplicado) FROM pago p
           WHERE p.empresa_id = c.empresa_id AND p.cliente_id = c.id
             AND p.estado = 'aplicado' AND p.eliminado_en IS NULL), 0)
       )::numeric(14,2)
       WHERE c.id = $1::uuid`,
      [clienteId],
    );
  }
  await cliente.query('COMMIT');
  console.log(`Corrección aplicada: ${corregidos} de ${encontrados.length} documentos.`);
  if (congelados) console.log(`${congelados} documentos congelados por diseño quedaron sin tocar.`);
  if (clientesAfectados.size)
    console.log(`Saldo_cache recalculado para ${clientesAfectados.size} clientes.`);
  if (saldosOmitidos)
    console.log(`${saldosOmitidos} notas quedaron sin tocar por abonos mayores al nuevo total.`);
} catch (error) {
  await cliente.query('ROLLBACK');
  console.error('Se revirtió toda la corrección:', error.message);
  process.exitCode = 1;
} finally {
  if (aplicar && forzar) {
    // Si el lote falló, el ROLLBACK del DISABLE ya restauró los disparadores;
    // si se confirmó, esta pasada garantiza que queden habilitados.
    for (const d of disparadores) {
      const [tabla, nombre] = d.split('|');
      try {
        await cliente.query(`ALTER TABLE ${tabla} ENABLE TRIGGER ${nombre}`);
      } catch (error) {
        console.error(`${tabla}/${nombre} no se pudo re-habilitar: ${error.message}`);
      }
    }
  }
  await cliente.end();
}
