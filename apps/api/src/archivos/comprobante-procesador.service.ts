import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';
export const MAX_BYTES_COMPROBANTE = 5 * 1024 * 1024;
@Injectable()
export class ComprobanteProcesador {
  async procesar(
    contenido: Buffer | undefined,
  ): Promise<{ contenido: Buffer; mime: 'application/pdf' | 'image/webp'; nombre: string }> {
    if (!contenido?.length) throw new BadRequestException('Elige un comprobante.');
    if (contenido.length > MAX_BYTES_COMPROBANTE)
      throw new PayloadTooLargeException('El comprobante debe pesar como máximo 5 MiB.');
    const tipo = await this.tipo(contenido);
    if (tipo === 'application/pdf') {
      if (!contenido.subarray(-1024).includes(Buffer.from('%%EOF')))
        throw new BadRequestException('El PDF está incompleto. Elige otro archivo.');
      return { contenido, mime: 'application/pdf', nombre: 'comprobante.pdf' };
    }
    if (!tipo || !['image/jpeg', 'image/png', 'image/webp'].includes(tipo))
      throw new UnsupportedMediaTypeException('Elige un comprobante PDF, JPEG, PNG o WebP.');
    let imagen: Buffer;
    try {
      const original = sharp(contenido, {
        failOn: 'warning',
        limitInputPixels: 20_000_000,
      }).timeout({ seconds: 5 });
      const metadatos = await original.metadata();
      if ((metadatos.pages ?? 1) !== 1 || metadatos.delay || metadatos.loop !== undefined)
        throw new Error('Imagen animada.');
      imagen = await original
        .autoOrient()
        .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer();
    } catch {
      throw new BadRequestException('No se pudo leer la imagen. Elige otra imagen.');
    }
    if (imagen.length > MAX_BYTES_COMPROBANTE)
      throw new PayloadTooLargeException('El comprobante procesado excede 5 MiB.');
    return { contenido: imagen, mime: 'image/webp', nombre: 'comprobante.webp' };
  }
  protected async tipo(contenido: Buffer) {
    const { fileTypeFromBuffer } = await import('file-type');
    try {
      return (await fileTypeFromBuffer(contenido))?.mime;
    } catch {
      return undefined;
    }
  }
}
