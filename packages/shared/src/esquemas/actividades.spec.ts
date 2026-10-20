import { expect, it } from 'vitest';
import { actividadCrearSchema, lineaTiempoConsultaSchema } from './actividades.js';
it('actividades: solo registra tipos manuales sin autor, referencia o fecha elegidos por cliente', () => {
  expect(actividadCrearSchema.parse({ tipo: 'llamada', resumen: '  Acordamos llamar  ' })).toEqual({
    tipo: 'llamada',
    resumen: 'Acordamos llamar',
  });
  for (const e of [
    { tipo: 'documento', resumen: 'No' },
    { tipo: 'cambio_etapa', resumen: 'No' },
    { tipo: 'visita', resumen: '   ' },
    { tipo: 'whatsapp', resumen: 'No', autor_id: 'otro' },
    { tipo: 'llamada', resumen: 'No', ocurrio_en: new Date().toISOString() },
  ])
    expect(actividadCrearSchema.safeParse(e).success).toBe(false);
  expect(lineaTiempoConsultaSchema.safeParse({ limit: '51' }).success).toBe(false);
});
