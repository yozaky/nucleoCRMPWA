import { z } from 'zod';
import { Decimal } from 'decimal.js';
import {
  idSchema,
  nombreSchema,
  importeSchema,
  importeConSignoSchema,
  enteroSchema,
  zonaHorariaSchema,
  monedaNegocioSchema,
} from './base.js';
import { ESTADOS_COBRO } from '../constantes.js';
import { paginacionSchema } from './transversales.js';
import {
  camposPeriodoCobranza,
  fechaPagoSchema,
  pagoRespuestaSchema,
  validarPeriodoCobranza,
} from './pagos.js';
const DecimalCobranza = Decimal.clone({ precision: 40 });
/** Un agregado puede superar el máximo de una fila NUMERIC(14,2). */
export const importeAgregadoSchema = z.string().regex(/^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/);
export const importeAgregadoConSignoSchema = z
  .string()
  .regex(/^-?(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/);
export const clienteCobranzaSchema = z.strictObject({
  id: idSchema,
  nombre: nombreSchema,
  telefono: z
    .string()
    .regex(/^\+[1-9][0-9]{7,14}$/)
    .nullable(),
  saldo: importeConSignoSchema,
});
export const clientesCobranzaConsultaSchema = paginacionSchema.extend({
  q: z.string().trim().max(200).optional(),
  cursor: idSchema.optional(),
});
export const clientesCobranzaListaSchema = z.strictObject({
  datos: z.array(clienteCobranzaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const notaCuentaSchema = z
  .strictObject({
    id: idSchema,
    folio: z.string().min(1).max(40),
    fecha_emision: fechaPagoSchema,
    fecha_vencimiento: fechaPagoSchema,
    total: importeSchema,
    total_pagado: importeSchema,
    saldo: importeSchema,
    estatus_cobro: z.enum(ESTADOS_COBRO),
  })
  .superRefine((n, c) => {
    const saldo = new Decimal(n.saldo),
      pagado = new Decimal(n.total_pagado);
    if (
      !saldo.plus(pagado).eq(n.total) ||
      (saldo.isZero()
        ? n.estatus_cobro !== 'pagada'
        : n.estatus_cobro === 'pagada' ||
          (n.estatus_cobro === 'parcial' && pagado.isZero()) ||
          (n.estatus_cobro === 'pendiente' && !pagado.isZero()))
    )
      c.addIssue({
        code: 'custom',
        path: ['saldo'],
        message: 'El saldo, los abonos y el estado no corresponden con el total de la nota.',
      });
  });
export const estadoCuentaConsultaSchema = paginacionSchema
  .pick({ limit: true })
  .extend({
    cursor_notas: idSchema.optional(),
    cursor_pagos: idSchema.optional(),
    moneda: monedaNegocioSchema.optional(),
    ...camposPeriodoCobranza,
  })
  .superRefine(validarPeriodoCobranza);
export const estadoCuentaRespuestaSchema = z
  .strictObject({
    cliente: clienteCobranzaSchema.extend({ saldo: importeAgregadoConSignoSchema }),
    alcance: z.enum(['todos', 'propios']).default('todos'),
    fecha_corte: fechaPagoSchema,
    zona_horaria: zonaHorariaSchema,
    periodo: z.strictObject({
      fecha_desde: fechaPagoSchema.nullable(),
      fecha_hasta: fechaPagoSchema.nullable(),
    }),
    saldo_actual: importeAgregadoConSignoSchema,
    saldo_notas: importeAgregadoSchema,
    saldo_a_favor: importeAgregadoSchema,
    moneda: monedaNegocioSchema.optional(),
    notas: z.array(notaCuentaSchema).max(50),
    pagos: z.array(pagoRespuestaSchema).max(50),
    siguiente_notas: idSchema.nullable(),
    siguiente_pagos: idSchema.nullable(),
  })
  .superRefine((d, c) => {
    if (
      !new DecimalCobranza(d.saldo_notas).minus(d.saldo_a_favor).eq(d.saldo_actual) ||
      !new DecimalCobranza(d.cliente.saldo).eq(d.saldo_actual)
    )
      c.addIssue({
        code: 'custom',
        path: ['saldo_actual'],
        message: 'El saldo del cliente no coincide con sus notas y pagos sin aplicar.',
      });
  });
export const cobranzaConsultaSchema = paginacionSchema.extend({
  cursor: idSchema.optional(),
  moneda: monedaNegocioSchema.optional(),
  q: z.string().trim().max(200).optional(),
});
export const clienteSaldoCobranzaSchema = clienteCobranzaSchema.extend({
  saldo: importeAgregadoConSignoSchema,
  saldo_vencido: importeAgregadoSchema,
  notas_pendientes: enteroSchema,
  notas_vencidas: enteroSchema,
});
export const cobranzaResumenSchema = z.strictObject({
  alcance: z.enum(['todos', 'propios']).default('todos'),
  fecha_corte: fechaPagoSchema,
  zona_horaria: zonaHorariaSchema,
  moneda: monedaNegocioSchema.optional(),
  total_notas_pendientes: importeAgregadoSchema,
  total_vencido: importeAgregadoSchema,
  saldo_a_favor: importeAgregadoSchema,
  saldo_clientes: importeAgregadoConSignoSchema,
  datos: z.array(clienteSaldoCobranzaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const notaVencidaCobranzaSchema = z
  .strictObject({
    ...notaCuentaSchema.shape,
    cliente_id: idSchema,
    cliente_nombre: nombreSchema,
    dias_vencidos: enteroSchema.min(1),
  })
  .superRefine((n, c) => {
    const validacion = notaCuentaSchema.safeParse({
      id: n.id,
      folio: n.folio,
      fecha_emision: n.fecha_emision,
      fecha_vencimiento: n.fecha_vencimiento,
      total: n.total,
      total_pagado: n.total_pagado,
      saldo: n.saldo,
      estatus_cobro: n.estatus_cobro,
    });
    if (!validacion.success || n.estatus_cobro !== 'vencida' || new Decimal(n.saldo).lte(0))
      c.addIssue({
        code: 'custom',
        path: ['saldo'],
        message: 'La nota vencida debe conservar un saldo positivo y datos coherentes.',
      });
  });
export const cobranzaVencidasSchema = z.strictObject({
  alcance: z.enum(['todos', 'propios']).default('todos'),
  fecha_corte: fechaPagoSchema,
  zona_horaria: zonaHorariaSchema,
  moneda: monedaNegocioSchema.optional(),
  datos: z.array(notaVencidaCobranzaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export type ClienteCobranza = z.infer<typeof clienteCobranzaSchema>;
export type EstadoCuentaConsulta = z.infer<typeof estadoCuentaConsultaSchema>;
export type EstadoCuentaRespuesta = z.infer<typeof estadoCuentaRespuestaSchema>;
export type CobranzaConsulta = z.infer<typeof cobranzaConsultaSchema>;
export type CobranzaResumen = z.infer<typeof cobranzaResumenSchema>;
export type CobranzaVencidas = z.infer<typeof cobranzaVencidasSchema>;
