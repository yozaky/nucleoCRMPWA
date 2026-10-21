import { z } from 'zod';
import { Decimal } from 'decimal.js';
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { cotizacionPartidaSchema, cotizacionSchema } from '../esquemas/ventas.js';
import { calcularPartida, calcularTotales } from '../dinero.js';
import { formatearImporte } from '../formatos.js';

const contacto = z.strictObject({
  nombre: z.string().trim().min(1).max(300),
  razon_social: z.string().trim().max(300).nullable().optional(),
  rfc: z.string().trim().max(13).nullable().optional(),
  telefono: z.string().trim().max(30).nullable().optional(),
  correo: z.email().max(254).nullable().optional(),
});
const partida = cotizacionPartidaSchema.pick({
  descripcion: true,
  unidad: true,
  cantidad: true,
  precio_unitario: true,
  precio_incluye_iva: true,
  descuento_pct: true,
  tasa_impuesto: true,
  exento: true,
  importe: true,
  impuesto_monto: true,
  total_partida: true,
});
/** Proyección para compartir con el cliente: excluye costos, notas internas e identificadores. */
export const cotizacionPdfEntradaSchema = z
  .strictObject({
    empresa: contacto,
    cliente: contacto.pick({ nombre: true, razon_social: true, rfc: true }),
    cotizacion: cotizacionSchema.pick({
      folio: true,
      estado: true,
      fecha_emision: true,
      vigencia_hasta: true,
      moneda: true,
      condiciones: true,
      subtotal: true,
      impuestos_total: true,
      descuento_total: true,
      total: true,
    }),
    partidas: z.array(partida).min(1).max(100),
  })
  .superRefine((d, c) => {
    try {
      for (const [i, p] of d.partidas.entries()) {
        if (p.exento && !new Decimal(p.tasa_impuesto).isZero())
          throw new Error('IVA exento con tasa.');
        const esperado = calcularPartida(p);
        for (const k of ['importe', 'impuesto_monto', 'total_partida'] as const)
          if (!new Decimal(p[k]).eq(esperado[k]))
            c.addIssue({
              code: 'custom',
              path: ['partidas', i, k],
              message: 'El importe no coincide con el cálculo de la partida.',
            });
      }
      const totales = calcularTotales(d.partidas);
      for (const k of ['subtotal', 'impuestos_total', 'descuento_total', 'total'] as const)
        if (!new Decimal(d.cotizacion[k]).eq(totales[k]))
          c.addIssue({
            code: 'custom',
            path: ['cotizacion', k],
            message: 'El total no coincide con las partidas.',
          });
    } catch {
      c.addIssue({
        code: 'custom',
        path: ['partidas'],
        message: 'Revisa los importes e impuestos del documento.',
      });
    }
  });
export type CotizacionPdfEntrada = z.infer<typeof cotizacionPdfEntradaSchema>;
const fecha = (s: string) =>
  new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(s + 'T00:00:00Z'));
const estados = {
  borrador: 'Borrador',
  enviada: 'Enviada',
  aceptada: 'Aceptada',
  rechazada: 'Rechazada',
  vencida: 'Vencida',
  convertida: 'Convertida',
} as const;
const monograma =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#1B4965" d="M4 28V4h5l14 17V4h5v24h-5L9 11v17Z"/></svg>';
/** Definición pura para pdfmake; no lee archivos, red, sesión, DOM ni reloj. */
export function plantillaCotizacionPdf(entrada: CotizacionPdfEntrada): TDocumentDefinitions {
  const d = cotizacionPdfEntradaSchema.parse(entrada),
    c = d.cotizacion;
  const textoContacto = (p: z.infer<typeof contacto>) =>
    [
      p.razon_social && p.razon_social !== p.nombre ? p.razon_social : null,
      p.rfc ? `RFC: ${p.rfc}` : null,
      p.telefono,
      p.correo,
    ]
      .filter((v): v is string => !!v)
      .join('\n');
  const encabezado: TableCell[] = ['Cantidad', 'Descripción', 'Precio', 'IVA', 'Total'].map(
    (text, i) => ({ text, style: 'cabeceraTabla', alignment: i === 0 || i > 1 ? 'right' : 'left' }),
  );
  const filas: TableCell[][] = d.partidas.map((p) => [
    { text: new Decimal(p.cantidad).toFixed(3), alignment: 'right' },
    {
      stack: [
        { text: p.descripcion, bold: true },
        {
          text: [
            `Unidad: ${p.unidad}`,
            `Descuento: ${new Decimal(p.descuento_pct).toString()} %`,
            p.precio_incluye_iva ? 'Precio con IVA' : 'Precio sin IVA',
          ].join(' | '),
          style: 'secundario',
          margin: [0, 4, 0, 0],
        },
      ],
    },
    { text: formatearImporte(p.precio_unitario), alignment: 'right' },
    {
      text: p.exento ? 'Exento' : `${new Decimal(p.tasa_impuesto).times(100).toString()} %`,
      alignment: 'right',
    },
    { text: formatearImporte(p.total_partida), alignment: 'right' },
  ]);
  const contenido: Content[] = [
    {
      columns: [
        { svg: monograma, width: 32 },
        {
          width: '*',
          stack: [
            { text: d.empresa.nombre, fontSize: 18, bold: true },
            { text: textoContacto(d.empresa), style: 'secundario', margin: [0, 4, 0, 0] },
          ],
        },
        {
          width: 150,
          alignment: 'right',
          stack: [
            { text: 'Cotización', fontSize: 14, bold: true },
            { text: c.folio, fontSize: 16, bold: true, margin: [0, 4, 0, 0] },
            { text: estados[c.estado], style: 'secundario', margin: [0, 4, 0, 0] },
          ],
        },
      ],
      columnGap: 12,
      margin: [0, 0, 0, 24],
    },
    ...(c.estado === 'borrador'
      ? [
          {
            text: 'Borrador. Revisa los datos antes de compartir la cotización.',
            color: '#1B4965',
            margin: [0, 0, 0, 16],
          } as Content,
        ]
      : []),
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: 'Cliente', style: 'secundario' },
            { text: d.cliente.nombre, bold: true, fontSize: 12, margin: [0, 4, 0, 0] },
            { text: textoContacto(d.cliente), style: 'secundario', margin: [0, 4, 0, 0] },
          ],
        },
        {
          width: 150,
          stack: [
            { text: `Fecha: ${fecha(c.fecha_emision)}` },
            {
              text: c.vigencia_hasta
                ? `Vigencia: ${fecha(c.vigencia_hasta)}`
                : 'Vigencia: sin fecha indicada',
              margin: [0, 4, 0, 0],
            },
            { text: 'Moneda: MXN', style: 'secundario', margin: [0, 4, 0, 0] },
          ],
        },
      ],
      columnGap: 16,
      margin: [0, 0, 0, 20],
    },
    {
      table: {
        headerRows: 1,
        widths: [44, '*', 72, 45, 78],
        body: [encabezado, ...filas],
        // Una fila extensa puede continuar; las partidas ordinarias permanecen juntas.
        dontBreakRows: !d.partidas.some((p) => p.descripcion.length > 1200),
      },
      layout: {
        hLineWidth: (i) => (i === 0 ? 0 : 0.5),
        vLineWidth: () => 0,
        hLineColor: () => '#DAD6CE',
        paddingLeft: (i) => (i === 0 ? 0 : 6),
        paddingRight: () => 6,
        paddingTop: () => 8,
        paddingBottom: () => 8,
      },
    },
    {
      unbreakable: true,
      margin: [0, 16, 0, 0],
      columns: [
        { width: '*', text: '' },
        {
          width: 236,
          table: {
            widths: ['*', 100],
            body: [
              ['Subtotal', { text: formatearImporte(c.subtotal), alignment: 'right' }],
              ['IVA', { text: formatearImporte(c.impuestos_total), alignment: 'right' }],
              [
                { text: 'Total', bold: true, fontSize: 14 },
                { text: formatearImporte(c.total), bold: true, fontSize: 14, alignment: 'right' },
              ],
              [
                { text: 'Descuento incluido', style: 'secundario' },
                {
                  text: formatearImporte(c.descuento_total),
                  alignment: 'right',
                  style: 'secundario',
                },
              ],
            ],
          },
          layout: {
            hLineWidth: (i) => (i === 2 ? 0.5 : 0),
            vLineWidth: () => 0,
            hLineColor: () => '#DAD6CE',
            paddingTop: () => 6,
            paddingBottom: () => 6,
            paddingLeft: () => 0,
            paddingRight: () => 0,
          },
        },
      ],
    },
    ...(c.condiciones
      ? ([
          { text: 'Condiciones', bold: true, fontSize: 12, margin: [0, 20, 0, 8] },
          { text: c.condiciones },
        ] as Content[])
      : []),
  ];
  return {
    pageSize: 'LETTER',
    pageMargins: [40, 40, 40, 48],
    background: () => ({
      canvas: [{ type: 'rect', x: 0, y: 0, w: 612, h: 792, color: '#FFFFFF' }],
    }),
    info: {
      title: `Cotización ${c.folio}`,
      author: d.empresa.nombre,
      subject: 'Propuesta comercial',
      creator: 'Núcleo',
    },
    defaultStyle: {
      font: 'Roboto',
      fontSize: 10,
      color: '#1C1B19',
      lineHeight: 1.2,
    },
    styles: {
      secundario: { fontSize: 9, color: '#5B5851' },
      cabeceraTabla: { bold: true, fillColor: '#EFEDE8', fontSize: 10 },
    },
    content: contenido,
    footer: (pagina, total) => ({
      text: `${c.folio} | Importes en MXN | Página ${pagina} de ${total}`,
      alignment: 'right',
      fontSize: 9,
      color: '#5B5851',
      margin: [40, 16, 40, 0],
    }),
  };
}
