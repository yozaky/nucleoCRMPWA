import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';
import { ComprobanteProcesador, MAX_BYTES_COMPROBANTE } from './comprobante-procesador.service.js';
class ProcesadorPrueba extends ComprobanteProcesador {
  mime: string | undefined = 'application/pdf';
  protected override tipo() {
    return Promise.resolve(this.mime);
  }
}
describe('comprobantes privados', () => {
  it('rechaza vacío y exceso antes de procesar', async () => {
    const p = new ProcesadorPrueba();
    await expect(p.procesar(undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(p.procesar(Buffer.alloc(MAX_BYTES_COMPROBANTE + 1))).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );
  });
  it('no acepta ejecutables ni PDF incompleto', async () => {
    const p = new ProcesadorPrueba();
    p.mime = 'application/x-msdownload';
    await expect(p.procesar(Buffer.from('MZ'))).rejects.toBeInstanceOf(
      UnsupportedMediaTypeException,
    );
    p.mime = 'application/pdf';
    await expect(p.procesar(Buffer.from('%PDF-1.4'))).rejects.toBeInstanceOf(BadRequestException);
  });
  it('regenera la imagen sin conservar nombre ni metadatos originales', async () => {
    const p = new ProcesadorPrueba();
    p.mime = 'image/png';
    const original = await sharp({
      create: { width: 16, height: 16, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    const r = await p.procesar(original);
    expect(r.nombre).toBe('comprobante.webp');
    expect((await sharp(r.contenido).metadata()).format).toBe('webp');
  });
});
