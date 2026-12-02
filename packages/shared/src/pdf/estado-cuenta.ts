import { z } from 'zod';
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { estadoCuentaRespuestaSchema, notaCuentaSchema } from '../esquemas/cobranza.js';
import { pagoRespuestaSchema } from '../esquemas/pagos.js';
import { nombreSchema } from '../esquemas/base.js';
import { formatearImporteAgregado } from '../formatos.js';
import { fechaPdf } from './plantilla-venta.js';
export const estadoCuentaPdfEntradaSchema = z.strictObject({
  empresa: nombreSchema,
  cuenta: z
    .strictObject({
      ...estadoCuentaRespuestaSchema.shape,
      notas: z.array(notaCuentaSchema).max(2000),
      pagos: z.array(pagoRespuestaSchema).max(2000),
    })
    .superRefine((d, c) => {
      const r = estadoCuentaRespuestaSchema.safeParse({
        ...d,
        notas: d.notas.slice(0, 50),
        pagos: d.pagos.slice(0, 50),
      });
      if (!r.success)
        for (const e of r.error.issues)
          c.addIssue({ code: 'custom', path: e.path, message: e.message });
      if (d.siguiente_notas || d.siguiente_pagos)
        c.addIssue({ code: 'custom', message: 'El PDF debe incluir todas las filas del periodo.' });
    }),
});
export type EstadoCuentaPdfEntrada = z.infer<typeof estadoCuentaPdfEntradaSchema>;
export function plantillaEstadoCuentaPdf(entrada: EstadoCuentaPdfEntrada): TDocumentDefinitions {
  const { empresa, cuenta: c } = estadoCuentaPdfEntradaSchema.parse(entrada);
  const dinero = (s: string): TableCell => ({
    text: formatearImporteAgregado(s, c.moneda),
    alignment: 'right',
    color: s.startsWith('-') ? '#B42318' : '#1C1B19',
  });
  const tabla = (
    encabezados: string[],
    filas: TableCell[][],
    anchos: Array<string | number>,
  ): Content => ({
    table: {
      headerRows: 1,
      widths: anchos,
      body: [encabezados.map((text) => ({ text, bold: true, fillColor: '#EFEDE8' })), ...filas],
    },
    layout: 'lightHorizontalLines',
    margin: [0, 8, 0, 16],
  });
  return {
    pageSize: 'A4',
    pageMargins: [32, 32, 32, 40],
    defaultStyle: { font: 'Roboto', fontSize: 9, color: '#1C1B19' },
    content: [
      { text: empresa, fontSize: 16, bold: true },
      { text: 'Estado de cuenta', fontSize: 20, bold: true, margin: [0, 8, 0, 8] },
      { text: c.cliente.nombre, bold: true },
      {
        text: `Saldo vigente al ${fechaPdf(c.fecha_corte)} (${c.zona_horaria}).`,
        margin: [0, 4, 0, 4],
      },
      {
        text:
          c.alcance === 'propios'
            ? 'Importes y movimientos del alcance propio de quien consulta.'
            : 'Importes y movimientos del cliente.',
      },
      {
        text: `Filas del periodo: ${c.periodo.fecha_desde ? fechaPdf(c.periodo.fecha_desde) : 'desde el inicio'} al ${c.periodo.fecha_hasta ? fechaPdf(c.periodo.fecha_hasta) : 'día de consulta'}. Los filtros no cambian el saldo vigente.`,
        margin: [0, 4, 0, 12],
      },
      tabla(
        ['Saldo de notas', 'Pagos sin aplicar', 'Saldo vigente'],
        [[dinero(c.saldo_notas), dinero(c.saldo_a_favor), dinero(c.saldo_actual)]],
        ['*', '*', '*'],
      ),
      { text: 'Notas de venta emitidas', bold: true, fontSize: 12 },
      c.notas.length
        ? tabla(
            ['Folio', 'Emisión', 'Vencimiento', 'Total', 'Abonos', 'Saldo'],
            c.notas.map((n) => [
              n.folio,
              fechaPdf(n.fecha_emision),
              fechaPdf(n.fecha_vencimiento),
              dinero(n.total),
              dinero(n.total_pagado),
              dinero(n.saldo),
            ]),
            ['*', 'auto', 'auto', 'auto', 'auto', 'auto'],
          )
        : { text: 'Sin notas en el periodo.', margin: [0, 8, 0, 16] },
      { text: 'Pagos', bold: true, fontSize: 12 },
      c.pagos.length
        ? tabla(
            ['Recibo', 'Fecha', 'Estado', 'Monto', 'Aplicado', 'Sin aplicar'],
            c.pagos.map((p) => [
              p.folio_recibo,
              fechaPdf(p.fecha_pago),
              p.estado === 'cancelado' ? 'Cancelado' : 'Aplicado',
              dinero(p.monto),
              dinero(p.monto_aplicado),
              dinero(p.sin_aplicar),
            ]),
            ['*', 'auto', 'auto', 'auto', 'auto', 'auto'],
          )
        : { text: 'Sin pagos en el periodo.', margin: [0, 8, 0, 16] },
      {
        text: 'Un saldo vigente negativo representa saldo a favor. Los pagos cancelados se conservan como historial y no afectan el saldo.',
        fontSize: 9,
        margin: [0, 8, 0, 0],
      },
    ],
    footer: (pagina, total) => ({
      text: `Página ${pagina} de ${total}`,
      alignment: 'right',
      margin: [32, 8, 32, 0],
      fontSize: 9,
    }),
    info: { title: 'Estado de cuenta', author: empresa },
  };
}
