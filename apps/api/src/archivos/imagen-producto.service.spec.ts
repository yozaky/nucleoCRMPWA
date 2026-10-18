import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import sharp from 'sharp';
import { ProcesadorImagenProducto } from './imagen-producto.service.js';

class ProcesadorControlado extends ProcesadorImagenProducto {
  readonly detector = jest
    .fn<(contenido: Buffer) => Promise<string | undefined>>()
    .mockResolvedValue('image/png');

  protected override detectarTipo(contenido: Buffer): Promise<string | undefined> {
    return this.detector(contenido);
  }
}

async function comprobarRechazo(operacion: Promise<unknown>, estado: number): Promise<void> {
  const error: unknown = await operacion.then(
    () => undefined,
    (rechazo: unknown) => rechazo,
  );
  expect(error).toBeInstanceOf(HttpException);
  if (!(error instanceof HttpException)) throw new Error('Se esperaba un error HTTP.');
  expect(error.getStatus()).toBe(estado);
  expect(error).not.toHaveProperty('cause');
  expect(JSON.stringify(error.getResponse())).not.toContain('metadato-sintetico-privado');
}

function crearRuido(ancho: number, alto: number): Buffer {
  const pixeles = Buffer.alloc(ancho * alto * 3);
  let estado = 1729;
  for (let posicion = 0; posicion < pixeles.length; posicion++) {
    estado ^= estado << 13;
    estado ^= estado >>> 17;
    estado ^= estado << 5;
    pixeles[posicion] = estado & 255;
  }
  return pixeles;
}

describe('ProcesadorImagenProducto', () => {
  let procesador: ProcesadorControlado;

  beforeEach(() => {
    // El detector ESM se verifica con el servicio compilado en imagen-producto.integration.mjs.
    procesador = new ProcesadorControlado();
  });

  it.each(['jpeg', 'png', 'webp'] as const)(
    'regenera %s estático como dos WebP con dimensiones y peso limitados',
    async (formato) => {
      procesador.detector.mockResolvedValue(`image/${formato}`);
      const entrada = await sharp({
        create: { width: 2400, height: 1200, channels: 3, background: '#1b4965' },
      })
        .toFormat(formato)
        .toBuffer();
      const salida = await procesador.procesar(entrada);
      expect(salida.mime).toBe('image/webp');
      expect(salida.imagen.length).toBeLessThanOrEqual(150 * 1024);
      expect(salida.miniatura.length).toBeLessThanOrEqual(30 * 1024);
      expect(await sharp(salida.imagen).metadata()).toMatchObject({
        format: 'webp',
        width: 1024,
        height: 512,
        space: 'srgb',
      });
      expect(await sharp(salida.miniatura).metadata()).toMatchObject({
        format: 'webp',
        width: 200,
        height: 100,
      });
    },
  );

  it('orienta los píxeles y elimina EXIF, XMP y perfiles antes de devolverlos', async () => {
    procesador.detector.mockResolvedValue('image/jpeg');
    const pixeles = Buffer.alloc(40 * 20 * 3);
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 40; x++) pixeles[(y * 40 + x) * 3 + (x < 20 ? 0 : 2)] = 255;
    }
    const entrada = await sharp(pixeles, { raw: { width: 40, height: 20, channels: 3 } })
      .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
      .withExif({ IFD0: { Artist: 'metadato-sintetico-privado' } })
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">metadato-sintetico-privado</x:xmpmeta>')
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(entrada).metadata()).orientation).toBe(6);
    const salida = await procesador.procesar(entrada);
    for (const imagen of [salida.imagen, salida.miniatura]) {
      const metadatos = await sharp(imagen).metadata();
      expect(metadatos).toMatchObject({ width: 20, height: 40, space: 'srgb' });
      expect(metadatos.exif).toBeUndefined();
      expect(metadatos.xmp).toBeUndefined();
      expect(metadatos.icc).toBeUndefined();
      expect(metadatos.orientation).toBeUndefined();
      expect(imagen.includes(Buffer.from('metadato-sintetico-privado'))).toBe(false);
      const { data, info } = await sharp(imagen).raw().toBuffer({ resolveWithObject: true });
      const arriba = (5 * info.width + 5) * info.channels;
      const abajo = (35 * info.width + 5) * info.channels;
      expect(data[arriba]).toBeGreaterThan(200);
      expect(data[arriba + 2]).toBeLessThan(60);
      expect(data[abajo]).toBeLessThan(60);
      expect(data[abajo + 2]).toBeGreaterThan(200);
    }
  });

  it('conserva transparencia y no amplía imágenes pequeñas', async () => {
    const pixeles = Buffer.alloc(40 * 30 * 4);
    for (let posicion = 0; posicion < pixeles.length; posicion += 4) {
      pixeles[posicion] = 40;
      pixeles[posicion + 1] = 100;
      pixeles[posicion + 2] = 180;
      pixeles[posicion + 3] = posicion === 0 ? 0 : 128;
    }
    const entrada = await sharp(pixeles, { raw: { width: 40, height: 30, channels: 4 } })
      .png()
      .toBuffer();
    const salida = await procesador.procesar(entrada);
    for (const imagen of [salida.imagen, salida.miniatura]) {
      expect(await sharp(imagen).metadata()).toMatchObject({
        width: 40,
        height: 30,
        hasAlpha: true,
      });
      const data = await sharp(imagen).raw().toBuffer();
      expect(data[3]).toBe(0);
      expect(data.at(-1)).toBe(128);
    }
  });

  it('convierte un JPEG CMYK a sRGB', async () => {
    procesador.detector.mockResolvedValue('image/jpeg');
    const entrada = await sharp({
      create: { width: 20, height: 10, channels: 3, background: '#1b4965' },
    })
      .toColourspace('cmyk')
      .jpeg()
      .toBuffer();
    expect((await sharp(entrada).metadata()).space).toBe('cmyk');
    const salida = await procesador.procesar(entrada);
    for (const imagen of [salida.imagen, salida.miniatura])
      expect(await sharp(imagen).metadata()).toMatchObject({ space: 'srgb', channels: 3 });
  });

  it('reduce calidad y tamaño de contenido complejo hasta cumplir el peso final', async () => {
    const entrada = await sharp(crearRuido(1024, 1024), {
      raw: { width: 1024, height: 1024, channels: 3 },
    })
      .png()
      .toBuffer();
    const salida = await procesador.procesar(entrada);
    expect(salida.imagen.length).toBeLessThanOrEqual(150 * 1024);
    expect(salida.miniatura.length).toBeLessThanOrEqual(30 * 1024);
    expect((await sharp(salida.imagen).metadata()).width).toBeLessThan(1024);
    expect((await sharp(salida.miniatura).metadata()).width).toBeLessThanOrEqual(200);
  });

  it('rechaza más de 5 MiB antes de consultar el tipo o decodificar', async () => {
    await comprobarRechazo(procesador.procesar(Buffer.alloc(5 * 1024 * 1024 + 1)), 413);
    expect(procesador.detector).not.toHaveBeenCalled();
  });

  it('admite exactamente 5 MiB si contiene una imagen válida', async () => {
    const png = await sharp({
      create: { width: 1, height: 1, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    const entrada = Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024 - png.length)]);
    expect((await procesador.procesar(entrada)).mime).toBe('image/webp');
  });

  it.each([
    'image/svg+xml',
    'image/gif',
    'image/avif',
    'image/apng',
    'application/x-msdownload',
    undefined,
  ])('rechaza el tipo real %s', async (mime) => {
    procesador.detector.mockResolvedValue(mime);
    await comprobarRechazo(procesador.procesar(Buffer.from('metadato-sintetico-privado')), 415);
  });

  it('rechaza una entrada vacía sin consultar el detector', async () => {
    await comprobarRechazo(procesador.procesar(Buffer.alloc(0)), 415);
    expect(procesador.detector).not.toHaveBeenCalled();
  });

  it('no confunde un MIME permitido con píxeles válidos', async () => {
    await comprobarRechazo(procesador.procesar(Buffer.from('metadato-sintetico-privado')), 400);
  });

  it('rechaza contenido truncado aunque conserve cabeceras y dimensiones', async () => {
    const entrada = await sharp(crearRuido(200, 200), {
      raw: { width: 200, height: 200, channels: 3 },
    })
      .png()
      .toBuffer();
    await comprobarRechazo(procesador.procesar(entrada.subarray(0, entrada.length - 40)), 400);
  });

  it('rechaza formatos que contradicen el resultado del detector', async () => {
    const entrada = await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
    })
      .jpeg()
      .toBuffer();
    await comprobarRechazo(procesador.procesar(entrada), 400);
  });

  it('rechaza WebP animado sin aplanarlo al primer cuadro', async () => {
    procesador.detector.mockResolvedValue('image/webp');
    const pixeles = Buffer.concat([Buffer.alloc(4 * 4 * 3, 0), Buffer.alloc(4 * 4 * 3, 255)]);
    const entrada = await sharp(pixeles, {
      raw: { width: 4, height: 8, channels: 3, pageHeight: 4 },
    })
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    expect((await sharp(entrada).metadata()).pages).toBe(2);
    await comprobarRechazo(procesador.procesar(entrada), 415);
  });

  it('rechaza APNG incluso si el detector lo identifica como PNG', async () => {
    const png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    const control = Buffer.alloc(20);
    control.writeUInt32BE(8, 0);
    control.write('acTL', 4, 'ascii');
    control.writeUInt32BE(2, 8);
    const entrada = Buffer.concat([png.subarray(0, 33), control, png.subarray(33)]);
    await comprobarRechazo(procesador.procesar(entrada), 415);
  });

  it('impide decodificar imágenes que exceden veinte millones de píxeles', async () => {
    const entrada = await sharp({
      create: { width: 4500, height: 4500, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    await comprobarRechazo(procesador.procesar(entrada), 400);
  });

  it('oculta errores internos del detector y no adjunta sus causas', async () => {
    procesador.detector.mockRejectedValue(new Error('metadato-sintetico-privado'));
    await comprobarRechazo(procesador.procesar(Buffer.from('imagen-sintetica')), 400);
  });

  it('detiene el procesamiento al agotar el tiempo disponible', async () => {
    jest.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValue(6_000);
    const entrada = await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    await comprobarRechazo(procesador.procesar(entrada), 400);
  });
});
