import {
  clienteConsultaSchema,
  idSchema,
  notaVentaResumenSchema,
  pagoRespuestaSchema,
  type CambioSync,
} from 'shared';
import type { BaseLocal } from './base-local.js';

export const CORTE_COBRANZA_LOCAL = 'cobranza:sincronizada_en';
const clienteSchema = clienteConsultaSchema
  .extend({
    responsable_id: idSchema.nullable().optional(),
  })
  .pick({ id: true, nombre: true, telefono: true, responsable_id: true })
  .strip();
const notaSchema = notaVentaResumenSchema
  .pick({
    estado: true,
    folio: true,
    cliente_id: true,
    vendedor_id: true,
    fecha_emision: true,
    fecha_vencimiento: true,
    total: true,
    total_pagado: true,
    saldo: true,
    moneda: true,
  })
  .strip();

type DatosFila =
  | { entidad: 'cliente'; datos: ReturnType<typeof clienteSchema.parse> }
  | { entidad: 'nota_venta'; datos: ReturnType<typeof notaSchema.parse> }
  | { entidad: 'pago'; datos: ReturnType<typeof pagoRespuestaSchema.parse> };

export type FilaCobranzaGuardada = {
  empresa_id: string;
  fase: 'corte' | 'descarga';
  id: string;
  cliente_id: string;
} & (DatosFila | { entidad: DatosFila['entidad']; datos: null });

function proyectar(cambio: CambioSync, empresa_id: string): FilaCobranzaGuardada | null {
  const { id, entidad } = cambio;
  const base = { id, empresa_id, fase: 'descarga' as const };
  if (entidad !== 'cliente' && entidad !== 'nota_venta' && entidad !== 'pago') return null;
  const retirar = { ...base, entidad, cliente_id: id, datos: null };
  if (cambio.accion === 'delete') return retirar;
  const { datos } = cambio;
  if (entidad === 'cliente') {
    const cliente = clienteSchema.parse(datos);
    return { ...base, entidad, datos: cliente, cliente_id: id };
  }
  if (entidad === 'nota_venta') {
    const nota = notaSchema.safeParse(datos);
    return nota.success && nota.data.estado === 'emitida'
      ? { ...base, entidad, datos: nota.data, cliente_id: nota.data.cliente_id }
      : retirar;
  }
  const { aplicaciones, ...recibo } = datos;
  void aplicaciones;
  const pago = pagoRespuestaSchema.parse(recibo);
  return { ...base, entidad, datos: pago, cliente_id: pago.cliente_id };
}

/** Se llama dentro de la transacción que confirma la página de sync. */
export async function guardarDescargaCobranza(
  base: BaseLocal,
  empresa: string,
  cambios: CambioSync[],
  completa: boolean,
  migrarCopiaAnterior: boolean,
) {
  const proyectadas = cambios.flatMap((cambio) => proyectar(cambio, empresa) ?? []);
  await base.cobranza.bulkPut(proyectadas);
  // Una retirada puede ser de privacidad. Deja de mostrar la fila al recibirla.
  const retiradas = new Set(
    cambios.filter((c) => c.accion === 'delete').map((c) => `${c.entidad}:${c.id}`),
  );
  await base.cobranza.bulkDelete(
    proyectadas
      .filter((f) => retiradas.has(`${f.entidad}:${f.id}`))
      .map((f) => [empresa, 'corte', f.entidad, f.id]),
  );
  if (!completa) return;

  const descarga = base.cobranza.where('[empresa_id+fase]').equals([empresa, 'descarga']);
  if (migrarCopiaAnterior && !(await base.meta.get(CORTE_COBRANZA_LOCAL))) {
    const remotos = await base.remotos
      .where('[empresa_id+entidad]')
      .anyOf([
        [empresa, 'cliente'],
        [empresa, 'nota_venta'],
        [empresa, 'pago'],
      ])
      .toArray();
    const anteriores = remotos.flatMap((cambio) => {
      const fila = proyectar(cambio, empresa);
      return fila?.datos ? [{ ...fila, fase: 'corte' as const }] : [];
    });
    await base.cobranza.bulkPut(anteriores);
  }
  const filas = await descarga.toArray();
  await base.cobranza.bulkDelete(
    filas.filter((f) => f.datos === null).map((f) => [empresa, 'corte', f.entidad, f.id]),
  );
  await base.cobranza.bulkPut(
    filas.filter((f) => f.datos !== null).map((f) => ({ ...f, fase: 'corte' })),
  );
  await descarga.delete();
  await base.meta.put({ clave: CORTE_COBRANZA_LOCAL, valor: new Date().toISOString() });
}
