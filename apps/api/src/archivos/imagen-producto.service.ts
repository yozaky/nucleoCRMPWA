import {
  BadRequestException,
  HttpException,
  Injectable,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';

const MAXIMO_ENTRADA = 5 * 1024 * 1024;
const MAXIMO_PIXELES = 20_000_000;
const TIPOS_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MENSAJE_INVALIDA = 'La imagen no se pudo procesar. Elige otra imagen e intenta de nuevo.';
const MENSAJE_TIPO = 'Elige una imagen JPEG, PNG o WebP sin animación.';

interface ImagenDecodificada {
  pixeles: Buffer;
  ancho: number;
  alto: number;
  canales: 3 | 4;
}

export interface ImagenProductoProcesada {
  imagen: Buffer;
  miniatura: Buffer;
  mime: 'image/webp';
}

/** Valida el contenido y devuelve solamente imágenes regeneradas, sin metadatos originales. */
@Injectable()
export class ProcesadorImagenProducto {
  async procesar(contenido: Buffer): Promise<ImagenProductoProcesada> {
    if (contenido.length > MAXIMO_ENTRADA)
      throw new PayloadTooLargeException('La imagen debe pesar como máximo 5 MiB.');
    if (contenido.length === 0) throw new UnsupportedMediaTypeException(MENSAJE_TIPO);

    try {
      const mime = await this.detectarTipo(contenido);
      if (!mime || !TIPOS_PERMITIDOS.has(mime))
        throw new UnsupportedMediaTypeException(MENSAJE_TIPO);
      // libvips puede leer solo el primer cuadro de APNG; no se acepta como PNG estático.
      if (mime === 'image/png' && this.esPngAnimado(contenido))
        throw new UnsupportedMediaTypeException(MENSAJE_TIPO);

      const limiteTiempo = performance.now() + 5_000;
      const original = sharp(contenido, {
        failOn: 'warning',
        limitInputPixels: MAXIMO_PIXELES,
        pages: 1,
      }).timeout({ seconds: this.segundosRestantes(limiteTiempo) });
      const metadatos = await original.metadata();
      if (
        (metadatos.pages ?? 1) !== 1 ||
        metadatos.loop !== undefined ||
        metadatos.delay !== undefined
      )
        throw new UnsupportedMediaTypeException(MENSAJE_TIPO);
      const formatoEsperado = mime === 'image/jpeg' ? 'jpeg' : mime.slice('image/'.length);
      if (metadatos.format !== formatoEsperado) throw new BadRequestException(MENSAJE_INVALIDA);

      // Decodifica una sola vez. La salida raw limita cada intento posterior a 1024 x 1024.
      const { data, info } = await original
        .autoOrient()
        .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        .toColourspace('srgb')
        .raw()
        .timeout({ seconds: this.segundosRestantes(limiteTiempo) })
        .toBuffer({ resolveWithObject: true });
      if (info.channels !== 3 && info.channels !== 4)
        throw new BadRequestException(MENSAJE_INVALIDA);
      const decodificada: ImagenDecodificada = {
        pixeles: data,
        ancho: info.width,
        alto: info.height,
        canales: info.channels,
      };
      const imagen = await this.comprimir(
        decodificada,
        [
          [1024, 82],
          [1024, 65],
          [1024, 48],
          [768, 65],
          [512, 60],
          [320, 55],
        ],
        150 * 1024,
        limiteTiempo,
      );
      const miniatura = await this.comprimir(
        decodificada,
        [
          [200, 78],
          [200, 55],
          [160, 55],
          [128, 45],
        ],
        30 * 1024,
        limiteTiempo,
      );
      return { imagen, miniatura, mime: 'image/webp' };
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      // No se conserva el error de la biblioteca: puede contener datos del archivo recibido.
      throw new BadRequestException(MENSAJE_INVALIDA);
    }
  }

  protected async detectarTipo(contenido: Buffer): Promise<string | undefined> {
    // file-type es ESM; NodeNext conserva este import nativo en el build CommonJS.
    const { fileTypeFromBuffer } = await import('file-type');
    return (await fileTypeFromBuffer(contenido))?.mime;
  }

  private async comprimir(
    original: ImagenDecodificada,
    intentos: readonly (readonly [lado: number, calidad: number])[],
    maximoBytes: number,
    limiteTiempo: number,
  ): Promise<Buffer> {
    for (const [lado, calidad] of intentos) {
      const resultado = await sharp(original.pixeles, {
        raw: { width: original.ancho, height: original.alto, channels: original.canales },
        limitInputPixels: MAXIMO_PIXELES,
        failOn: 'warning',
      })
        .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: calidad, alphaQuality: 100, effort: 4 })
        .timeout({ seconds: this.segundosRestantes(limiteTiempo) })
        .toBuffer();
      if (resultado.length <= maximoBytes) return resultado;
    }
    throw new BadRequestException('No se pudo reducir la imagen. Elige una imagen más sencilla.');
  }

  private segundosRestantes(limiteTiempo: number): number {
    const segundos = Math.ceil((limiteTiempo - performance.now()) / 1_000);
    if (segundos <= 0) throw new BadRequestException(MENSAJE_INVALIDA);
    return Math.min(5, segundos);
  }

  private esPngAnimado(contenido: Buffer): boolean {
    let posicion = 8;
    while (posicion + 12 <= contenido.length) {
      const longitud = contenido.readUInt32BE(posicion);
      const siguiente = posicion + 12 + longitud;
      if (siguiente > contenido.length) throw new BadRequestException(MENSAJE_INVALIDA);
      const tipo = contenido.toString('ascii', posicion + 4, posicion + 8);
      if (tipo === 'acTL') return true;
      if (tipo === 'IEND') return false;
      posicion = siguiente;
    }
    return false;
  }
}
