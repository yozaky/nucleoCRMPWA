import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { accesoDatosRespuestaSchema, type AccesoDatosRespuesta } from '../esquemas/acceso-datos.js';
import { formatearImporteAgregado } from '../formatos.js';
import { fechaPdf } from './plantilla-venta.js';
/** Documento de la proyección autorizada; no lee recursos ni agrega datos del servidor. */
export function plantillaDatosClientePdf(entrada: AccesoDatosRespuesta): TDocumentDefinitions {
  const d = accesoDatosRespuestaSchema.parse(entrada),
    c = d.cliente;
  const fechaHora = (f: string) =>
    new Intl.DateTimeFormat('es-MX', {
      timeZone: d.zona_horaria,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(f));
  const dinero = (s: string): TableCell => ({
    text: formatearImporteAgregado(s),
    alignment: 'right',
    color: s.startsWith('-') ? '#B42318' : '#1C1B19',
  });
  const seccion = (text: string): Content => ({
    text,
    bold: true,
    fontSize: 13,
    margin: [0, 16, 0, 8],
  });
  const tabla = (
    cabecera: string[],
    filas: TableCell[][],
    anchos: Array<string | number>,
  ): Content =>
    filas.length
      ? {
          table: {
            headerRows: 1,
            dontBreakRows: !filas.some((f) =>
              f.some((c) => typeof c === 'string' && c.length > 1200),
            ),
            widths: anchos,
            body: [cabecera.map((text) => ({ text, bold: true, fillColor: '#EFEDE8' })), ...filas],
          },
          layout: 'lightHorizontalLines',
          margin: [0, 4, 0, 12],
        }
      : { text: 'Sin registros.', color: '#5B5851', margin: [0, 4, 0, 8] };
  const edicion = (v: string) => (v.startsWith('negocio-') ? `Edición ${v.split('-').at(-1)}` : v);
  const finalidad = {
    principal: 'Operación del negocio',
    comunicaciones: 'Seguimiento y cobro',
    marketing: 'Promociones',
  };
  const medios = {
    app: 'Aplicación',
    verbal: 'Verbal',
    formulario: 'Formulario',
    importado: 'Importado',
  };
  const tipo = { cotizacion: 'Cotización', pedido: 'Pedido', nota_venta: 'Nota de venta' };
  const pares: Array<[string, string | null]> = [
    ['Nombre', c.nombre],
    ['Razón social', c.razon_social],
    ['Correo', c.correo],
    ['Teléfono', c.telefono],
    ['WhatsApp', c.whatsapp],
    ['RFC', c.rfc],
    ['Régimen fiscal', c.regimen_fiscal],
    ['Código postal fiscal', c.cp_fiscal],
    ['Días de crédito', String(c.dias_credito)],
    ['Límite de crédito', c.limite_credito ? formatearImporteAgregado(c.limite_credito) : null],
    ['Contacto', c.acepta_contacto ? 'Habilitado en la ficha' : 'No acepta recibir mensajes'],
    [
      'Estado del registro',
      c.anonimizado_en ? 'Anonimizado' : c.bloqueado_en ? 'Bloqueado' : 'Sin bloqueo',
    ],
    ['Aviso entregado', c.aviso_entregado_en ? fechaHora(c.aviso_entregado_en) : null],
  ];
  return {
    pageSize: 'A4',
    pageMargins: [32, 32, 32, 40],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#1C1B19' },
    info: { title: 'Copia de datos del cliente', author: d.empresa },
    content: [
      { text: d.empresa, fontSize: 16, bold: true },
      { text: 'Copia de datos del cliente', fontSize: 20, bold: true, margin: [0, 8, 0, 8] },
      {
        text: `Generada el ${fechaHora(d.generado_en)}. Zona horaria: ${d.zona_horaria}.`,
        color: '#5B5851',
      },
      {
        text: 'Revisa el alcance de la copia antes de entregarla. El responsable debe revisar los registros excluidos y responder por el medio acordado.',
        margin: [0, 8, 0, 8],
      },
      seccion('Datos del cliente'),
      tabla(
        ['Dato', 'Valor'],
        pares.map(([k, v]) => [k, v ?? 'Sin dato']),
        [145, '*'],
      ),
      {
        text: [
          { text: 'Saldo conservado en la ficha: ', bold: true },
          {
            text: formatearImporteAgregado(c.saldo),
            color: c.saldo.startsWith('-') ? '#B42318' : '#1C1B19',
          },
        ],
      },
      seccion('Direcciones'),
      tabla(
        ['Tipo', 'Domicilio'],
        d.direcciones.map((f) => [
          f.tipo,
          [f.calle, f.num_exterior, f.num_interior, f.colonia, f.municipio, f.estado, f.cp]
            .filter(Boolean)
            .join(', '),
        ]),
        [70, '*'],
      ),
      seccion('Documentos comerciales'),
      {
        text: `Periodo: ${d.periodo.fecha_desde ? fechaPdf(d.periodo.fecha_desde) : 'desde el inicio'} a ${d.periodo.fecha_hasta ? fechaPdf(d.periodo.fecha_hasta) : 'la fecha de consulta'}. Los filtros no cambian el saldo de la ficha.`,
        color: '#5B5851',
        margin: [0, 0, 0, 8],
      },
      tabla(
        ['Tipo y folio', 'Fecha', 'Estado', 'Total', 'Saldo'],
        d.documentos.map((f) => [
          `${tipo[f.tipo]}\n${f.folio}`,
          fechaPdf(f.fecha),
          f.estado,
          dinero(f.total),
          f.saldo === null ? 'No aplica' : dinero(f.saldo),
        ]),
        ['*', 62, 65, 65, 65],
      ),
      seccion('Pagos'),
      tabla(
        ['Recibo', 'Fecha', 'Estado', 'Monto'],
        d.pagos.map((f) => [f.folio, fechaPdf(f.fecha), f.estado, dinero(f.monto)]),
        ['*', 70, 70, 80],
      ),
      seccion('Decisiones por finalidad'),
      tabla(
        ['Finalidad y aviso', 'Decisión', 'Registro'],
        d.consentimientos.map((f) => [
          `${finalidad[f.finalidad]}\n${edicion(f.aviso_version)}`,
          f.revocado_en ? 'Revocado' : f.otorgado ? 'Otorgado' : 'No otorgado',
          `${fechaHora(f.otorgado_en)} · ${medios[f.medio]}${f.revocado_en ? '\nRetiro: ' + fechaHora(f.revocado_en) : ''}`,
        ]),
        ['*', 80, 170],
      ),
      seccion('Entrega del aviso'),
      tabla(
        ['Fecha', 'Medio', 'Aviso'],
        d.entregas.map((f) => [fechaHora(f.fecha), f.medio, edicion(f.aviso_version)]),
        [100, 100, '*'],
      ),
      {
        stack: [seccion('Alcance y revisión pendiente'), { ul: d.exclusiones }],
        unbreakable: d.exclusiones.join('').length < 2000,
        margin: [0, 0, 0, 12],
      },
    ],
    footer: (pagina, total) => ({
      text: `Página ${pagina} de ${total}`,
      alignment: 'right',
      margin: [32, 8, 32, 0],
      fontSize: 9,
      color: '#5B5851',
    }),
  };
}
