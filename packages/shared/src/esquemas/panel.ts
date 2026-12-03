import { z } from 'zod';
import { Decimal } from 'decimal.js';
import {
  decimalSchema,
  enteroSchema,
  fechaHoraSchema,
  fechaSchema,
  monedaNegocioSchema,
  zonaHorariaSchema,
} from './base.js';
import { importeAgregadoSchema } from './cobranza.js';
const D = Decimal.clone({ precision: 40 });
const porcentaje = decimalSchema(3, 2).refine((v) => new D(v).lte(100));
export const panelPeriodoSchema = z
  .strictObject({
    inicio_mes: fechaSchema,
    inicio_mes_anterior: fechaSchema,
    fin_mes_anterior: fechaSchema,
  })
  .refine((p) => p.inicio_mes_anterior < p.fin_mes_anterior && p.fin_mes_anterior < p.inicio_mes);
export const panelVentasSchema = z
  .strictObject({
    mes_actual: importeAgregadoSchema,
    mes_anterior: importeAgregadoSchema,
    variacion_pct: decimalSchema(24, 2, true).nullable(),
    serie: z.array(z.strictObject({ fecha: fechaSchema, total: importeAgregadoSchema })).max(31),
  })
  .superRefine((v, c) => {
    const anterior = new D(v.mes_anterior);
    const esperada = anterior.isZero()
      ? null
      : new D(v.mes_actual).minus(anterior).div(anterior).times(100).toFixed(2);
    const fechas = v.serie.map((d) => d.fecha);
    if (
      v.variacion_pct !== esperada ||
      !v.serie.reduce((s, d) => s.plus(d.total), new D(0)).eq(v.mes_actual) ||
      fechas.some((f, i) => i > 0 && f <= fechas[i - 1]!)
    )
      c.addIssue({
        code: 'custom',
        message: 'Las ventas, su serie y la comparación no coinciden.',
      });
  });
export const panelCobranzaSchema = z
  .strictObject({
    pendiente: importeAgregadoSchema,
    vencida: importeAgregadoSchema,
  })
  .refine((c) => new D(c.vencida).lte(c.pendiente));
export const panelCotizacionesSchema = z
  .strictObject({
    abiertas: enteroSchema,
    evaluadas_mes: enteroSchema,
    ganadas_mes: enteroSchema,
    cierre_pct: porcentaje.nullable(),
  })
  .refine(
    (c) =>
      c.ganadas_mes <= c.evaluadas_mes &&
      c.cierre_pct ===
        (c.evaluadas_mes === 0
          ? null
          : new D(c.ganadas_mes).div(c.evaluadas_mes).times(100).toFixed(2)),
  );
export const panelInventarioSchema = z.strictObject({
  bajo_minimo: enteroSchema,
  alcance: z.literal('todos'),
});
export const panelTareasSchema = z.strictObject({
  hoy: enteroSchema,
  alcance: z.enum(['todos', 'propios']),
});
export const panelResumenSchema = z
  .strictObject({
    generado_en: fechaHoraSchema,
    vigente_hasta: fechaHoraSchema,
    fecha_corte: fechaSchema,
    zona_horaria: zonaHorariaSchema,
    moneda: monedaNegocioSchema.optional(),
    alcance: z.enum(['todos', 'propios']),
    periodo: panelPeriodoSchema,
    ventas: panelVentasSchema.nullable(),
    cobranza: panelCobranzaSchema.nullable(),
    cotizaciones: panelCotizacionesSchema.nullable(),
    inventario: panelInventarioSchema.nullable(),
    tareas: panelTareasSchema.nullable(),
  })
  .superRefine((p, c) => {
    const duracion = Date.parse(p.vigente_hasta) - Date.parse(p.generado_en);
    if (
      duracion < 60_000 ||
      duracion > 300_000 ||
      p.fecha_corte < p.periodo.inicio_mes ||
      p.ventas?.serie.some((d) => d.fecha < p.periodo.inicio_mes || d.fecha > p.fecha_corte)
    )
      c.addIssue({
        code: 'custom',
        message: 'El periodo o la vigencia del resumen no son válidos.',
      });
  });
export type PanelResumen = z.infer<typeof panelResumenSchema>;
export type PanelPeriodo = z.infer<typeof panelPeriodoSchema>;
