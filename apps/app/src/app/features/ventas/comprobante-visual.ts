import { formatearImporte, type MonedaNegocio } from 'shared';

export interface PartidaVisual {
  readonly descripcion: string;
  readonly cantidad: string;
  readonly unidad: string;
  readonly total_partida: string;
}

export interface DatosComprobanteVisual {
  readonly tipo: 'Nota de venta' | 'Cotización';
  readonly negocio: string;
  readonly moneda?: MonedaNegocio;
  readonly folio: string;
  readonly fecha: string;
  readonly cliente: string;
  readonly estadoTexto: string;
  readonly subtotal: string;
  readonly impuestos: string;
  readonly total: string;
  readonly saldo?: string | null;
  readonly partidas: readonly PartidaVisual[];
}

function cortarTexto(ctx: CanvasRenderingContext2D, texto: string, anchoMax: number): string {
  if (ctx.measureText(texto).width <= anchoMax) return texto;
  let actual = texto;
  while (actual.length > 3 && ctx.measureText(`${actual}…`).width > anchoMax) {
    actual = actual.slice(0, -1);
  }
  return `${actual}…`;
}

export async function generarComprobantePng(datos: DatosComprobanteVisual): Promise<Blob> {
  const ancho = 720;
  const maxFilas = Math.min(datos.partidas.length, 16);
  const filasExtra = datos.partidas.length - maxFilas;
  const alto = 410 + maxFilas * 44 + (filasExtra > 0 ? 32 : 0) + (datos.saldo ? 34 : 0);

  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la imagen.');

  // Siempre modo claro para máxima legibilidad al enviar por WhatsApp.
  ctx.fillStyle = 'rgb(246, 245, 242)';
  ctx.fillRect(0, 0, ancho, alto);

  // Tarjeta principal
  ctx.fillStyle = 'rgb(255, 255, 255)';
  ctx.beginPath();
  ctx.roundRect(24, 24, ancho - 48, alto - 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgb(218, 214, 206)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Banda superior
  ctx.fillStyle = 'rgb(27, 73, 101)';
  ctx.beginPath();
  ctx.roundRect(24, 24, ancho - 48, 108, [24, 24, 0, 0]);
  ctx.fill();

  ctx.fillStyle = 'rgb(255, 255, 255)';
  ctx.font = '600 16px sans-serif';
  ctx.fillText(datos.tipo.toUpperCase(), 52, 62);

  ctx.font = '700 26px sans-serif';
  ctx.fillText(cortarTexto(ctx, datos.negocio || 'Núcleo', 400), 52, 98);

  ctx.textAlign = 'right';
  ctx.font = '700 22px sans-serif';
  ctx.fillText(datos.folio, ancho - 52, 66);
  ctx.font = '500 15px sans-serif';
  ctx.fillText(datos.fecha, ancho - 52, 96);
  ctx.textAlign = 'left';

  // Cliente y estado
  let y = 166;
  ctx.fillStyle = 'rgb(91, 88, 81)';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('CLIENTE', 52, y);
  ctx.fillStyle = 'rgb(28, 27, 25)';
  ctx.font = '600 20px sans-serif';
  ctx.fillText(cortarTexto(ctx, datos.cliente, 420), 52, y + 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgb(27, 73, 101)';
  ctx.font = '600 15px sans-serif';
  ctx.fillText(datos.estadoTexto, ancho - 52, y + 20);
  ctx.textAlign = 'left';

  // Separador
  y += 50;
  ctx.strokeStyle = 'rgb(239, 237, 232)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, y);
  ctx.lineTo(ancho - 52, y);
  ctx.stroke();

  // Partidas
  y += 30;
  ctx.fillStyle = 'rgb(91, 88, 81)';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('CONCEPTO', 52, y);
  ctx.textAlign = 'right';
  ctx.fillText('IMPORTE', ancho - 52, y);
  ctx.textAlign = 'left';
  y += 18;

  for (let i = 0; i < maxFilas; i++) {
    const p = datos.partidas[i]!;
    y += 28;
    ctx.fillStyle = 'rgb(28, 27, 25)';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(cortarTexto(ctx, p.descripcion, 380), 52, y);
    ctx.fillStyle = 'rgb(91, 88, 81)';
    ctx.font = '400 13px sans-serif';
    ctx.fillText(`${p.cantidad} ${p.unidad}`, 52, y + 16);

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgb(28, 27, 25)';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(formatearImporte(p.total_partida, datos.moneda), ancho - 52, y + 6);
    ctx.textAlign = 'left';
    y += 16;
  }

  if (filasExtra > 0) {
    y += 24;
    ctx.fillStyle = 'rgb(91, 88, 81)';
    ctx.font = '500 14px sans-serif';
    ctx.fillText(`+ ${filasExtra} conceptos adicionales en el PDF completo.`, 52, y);
  }

  // Totales
  y += 28;
  ctx.strokeStyle = 'rgb(218, 214, 206)';
  ctx.beginPath();
  ctx.moveTo(52, y);
  ctx.lineTo(ancho - 52, y);
  ctx.stroke();

  y += 32;
  const lineaTotal = (etiqueta: string, valor: string, destacado = false) => {
    ctx.fillStyle = destacado ? 'rgb(28, 27, 25)' : 'rgb(91, 88, 81)';
    ctx.font = destacado ? '700 22px sans-serif' : '500 16px sans-serif';
    ctx.fillText(etiqueta, 52, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = destacado ? 'rgb(27, 73, 101)' : 'rgb(28, 27, 25)';
    ctx.fillText(formatearImporte(valor, datos.moneda), ancho - 52, y);
    ctx.textAlign = 'left';
    y += destacado ? 32 : 26;
  };

  lineaTotal('Subtotal', datos.subtotal);
  lineaTotal('Impuestos', datos.impuestos);
  lineaTotal('Total', datos.total, true);
  if (datos.saldo) {
    lineaTotal('Saldo pendiente', datos.saldo);
  }

  const blob = await new Promise<Blob | null>((resolver) => canvas.toBlob(resolver, 'image/png'));
  if (!blob) throw new Error('No se pudo exportar la imagen PNG.');
  return blob;
}
