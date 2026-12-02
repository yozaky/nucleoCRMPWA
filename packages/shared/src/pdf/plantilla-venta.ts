import { z } from 'zod';
import { Decimal } from 'decimal.js';
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { formatearImporte } from '../formatos.js';
import type { CotizacionPdfEntrada } from './cotizacion.js';
import { contactoPdfSchema as contacto } from './datos.js';
export interface PresentacionVentaPdf {
  titulo: string;
  estado: string;
  fechaSecundaria: string;
  aviso: string | null;
  resumen?: { etiqueta: string; importe: string }[];
  detalles?: string[];
}
export const fechaPdf = (s: string) =>
  new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(s + 'T00:00:00Z'));
const monograma =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#1B4965" d="M4 28V4h5l14 17V4h5v24h-5L9 11v17Z"/></svg>';
/** Definición pura para pdfmake; no lee archivos, red, sesión, DOM ni reloj. */
export function plantillaVentaPdf(
  d: CotizacionPdfEntrada,
  presentacion: PresentacionVentaPdf,
): TDocumentDefinitions {
  const c = d.cotizacion;
  const importe = (valor: string) => formatearImporte(valor, c.moneda);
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
    { text: importe(p.precio_unitario), alignment: 'right' },
    {
      text: p.exento ? 'Exento' : `${new Decimal(p.tasa_impuesto).times(100).toString()} %`,
      alignment: 'right',
    },
    { text: importe(p.total_partida), alignment: 'right' },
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
            { text: presentacion.titulo, fontSize: 14, bold: true },
            { text: c.folio, fontSize: 16, bold: true, margin: [0, 4, 0, 0] },
            { text: presentacion.estado, style: 'secundario', margin: [0, 4, 0, 0] },
          ],
        },
      ],
      columnGap: 12,
      margin: [0, 0, 0, 24],
    },
    ...(presentacion.aviso
      ? [
          {
            text: presentacion.aviso!,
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
            { text: `Fecha: ${fechaPdf(c.fecha_emision)}` },
            {
              text: presentacion.fechaSecundaria,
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
              ['Subtotal', { text: importe(c.subtotal), alignment: 'right' }],
              ['IVA', { text: importe(c.impuestos_total), alignment: 'right' }],
              [
                { text: 'Total', bold: true, fontSize: 14 },
                { text: importe(c.total), bold: true, fontSize: 14, alignment: 'right' },
              ],
              [
                { text: 'Descuento incluido', style: 'secundario' },
                {
                  text: importe(c.descuento_total),
                  alignment: 'right',
                  style: 'secundario',
                },
              ],
              ...(presentacion.resumen ?? []).map((f) => [
                { text: f.etiqueta },
                { text: importe(f.importe), alignment: 'right' as const },
              ]),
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
    ...(presentacion.detalles?.map((text) => ({ text, margin: [0, 8, 0, 0] }) as Content) ?? []),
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
      title: `${presentacion.titulo} ${c.folio}`,
      author: d.empresa.nombre,
      subject: presentacion.titulo,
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
