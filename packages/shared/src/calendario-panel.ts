import { fechaCalendarioEmpresa } from './calendario-cobranza.js';
import { panelPeriodoSchema } from './esquemas/panel.js';

/** Las fechas de documentos son días civiles; no se restan meses como milisegundos. */
export function calendarioPanel(instante: Date, zona: string) {
  const fecha_corte = fechaCalendarioEmpresa(instante, zona);
  const inicio_mes = fecha_corte.slice(0, 7) + '-01';
  const anterior = new Date(inicio_mes + 'T00:00:00Z');
  anterior.setUTCDate(0);
  if (anterior.getUTCFullYear() < 1)
    throw new Error('El mes anterior está fuera del calendario admitido.');
  const fin_mes_anterior = anterior.toISOString().slice(0, 10);
  const periodo = panelPeriodoSchema.parse({
    inicio_mes,
    inicio_mes_anterior: fin_mes_anterior.slice(0, 7) + '-01',
    fin_mes_anterior,
  });
  return {
    fecha_corte,
    periodo,
    dias: Array.from(
      { length: Number(fecha_corte.slice(8)) },
      (_, i) => inicio_mes.slice(0, 8) + String(i + 1).padStart(2, '0'),
    ),
  };
}
export type CalendarioPanel = ReturnType<typeof calendarioPanel>;
