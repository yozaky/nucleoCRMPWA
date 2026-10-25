import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  inventarioEntradaSchema,
  inventarioSalidaSchema,
  inventarioAjusteSchema,
  inventarioReversoSchema,
  idSchema,
} from 'shared';
import { Prisma } from '../generated/prisma/client.js';
import { ProblemException } from '../common/problem-details.filter.js';
const Decimal = Prisma.Decimal.clone({ precision: 40 });
export type TipoManual = 'entrada' | 'salida' | 'ajuste' | 'merma' | 'reverso';
const claveSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._:-]+$/);
/** Canoniza la captura recibida, no el delta calculado ni el reloj del servidor. */
export function identidadMovimientoManual(
  tipo: TipoManual,
  entrada: unknown,
  clave: unknown,
  actor: string,
) {
  const k = claveSchema.safeParse(clave);
  if (!k.success)
    throw new ProblemException(
      400,
      'VALIDACION',
      'Envía Idempotency-Key con una clave válida de hasta 200 caracteres.',
    );
  let datos: Record<string, string | null>;
  if (tipo === 'reverso') {
    const e = inventarioReversoSchema.parse(entrada);
    datos = { movimiento_id: e.movimiento_id.toLowerCase(), motivo: e.motivo };
  } else if (tipo === 'ajuste') {
    const e = inventarioAjusteSchema.parse(entrada);
    datos = {
      almacen_id: e.almacen_id.toLowerCase(),
      producto_id: e.producto_id.toLowerCase(),
      cantidad_final: new Decimal(e.cantidad_final).toFixed(3),
      motivo: e.motivo,
    };
  } else {
    const e = (tipo === 'entrada' ? inventarioEntradaSchema : inventarioSalidaSchema).parse(
      entrada,
    );
    datos = {
      almacen_id: e.almacen_id.toLowerCase(),
      producto_id: e.producto_id.toLowerCase(),
      cantidad: new Decimal(e.cantidad).toFixed(3),
      costo_unitario:
        'costo_unitario' in e && typeof e.costo_unitario === 'string'
          ? new Decimal(e.costo_unitario).toFixed(2)
          : null,
      motivo: e.motivo,
    };
  }
  return {
    clave: 'manual:' + createHash('sha256').update(k.data).digest('hex'),
    huella: createHash('sha256')
      .update(JSON.stringify({ tipo, actor: idSchema.parse(actor).toLowerCase(), datos }))
      .digest('hex'),
  };
}
