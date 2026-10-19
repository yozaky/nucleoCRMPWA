import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { fromBufferPromise } from 'yauzl';

/** Comprueba tamaños declarados y reales antes de permitir que ExcelJS cargue el ZIP. */
export async function comprobarXlsx(contenido: Buffer): Promise<void> {
  const zip = await fromBufferPromise(contenido, {
    strictFileNames: true,
    validateEntrySizes: true,
  });
  const nombres = new Set<string>();
  let total = 0;
  try {
    for await (const entrada of zip.eachEntry()) {
      const nombre = entrada.fileName;
      if (
        nombres.size >= 256 ||
        entrada.uncompressedSize > 8 * 1024 * 1024 ||
        total + entrada.uncompressedSize > 25 * 1024 * 1024
      )
        throw new PayloadTooLargeException('El contenido de Excel excede el tamaño permitido.');
      if (
        nombres.has(nombre) ||
        entrada.isEncrypted() ||
        /(?:vbaProject|embeddings|externalLinks)/i.test(nombre)
      )
        throw new BadRequestException('Elige un archivo xlsx sin macros ni contenido externo.');
      nombres.add(nombre);
      const stream = await zip.openReadStreamPromise(entrada);
      let tamano = 0;
      let cola = '';
      try {
        for await (const parte of stream) {
          const bloque: unknown = parte;
          if (!Buffer.isBuffer(bloque))
            throw new BadRequestException('El archivo xlsx no es válido.');
          tamano += bloque.length;
          total += bloque.length;
          if (tamano > 8 * 1024 * 1024 || total > 25 * 1024 * 1024)
            throw new PayloadTooLargeException('El contenido de Excel excede el tamaño permitido.');
          if (nombre.endsWith('.xml') || nombre.endsWith('.rels')) {
            const texto = cola + bloque.toString('utf8');
            if (/<!DOCTYPE|<!ENTITY/i.test(texto))
              throw new BadRequestException('El archivo contiene definiciones XML no admitidas.');
            cola = texto.slice(-20);
          }
        }
      } finally {
        stream.destroy();
      }
    }
    if (!nombres.has('[Content_Types].xml') || !nombres.has('xl/workbook.xml'))
      throw new BadRequestException('Elige un libro xlsx válido.');
  } finally {
    zip.close();
  }
}
