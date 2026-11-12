/**
 * Verificación de Cloudflare R2 para el almacenamiento de la API.
 * Sube, lee, confirma y elimina un objeto de prueba con datos sintéticos.
 * Nunca imprime credenciales. Uso: pnpm r2:check (requiere .env con las variables R2_*).
 */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** @type {readonly ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']} */
const CLAVES = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];
const EMPRESA_PRUEBA = '00000000-0000-7000-8000-000000000000';

/** @typedef {{ R2_ACCOUNT_ID: string, R2_ACCESS_KEY_ID: string, R2_SECRET_ACCESS_KEY: string, R2_BUCKET: string }} VariablesR2 */

/** Genera un identificador con el formato uuidv7 (igual que crearId del paquete shared). */
function crearIdPrueba() {
  const bytes = randomBytes(16);
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const milisegundos = BigInt(Date.now());
  vista.setUint8(0, Number((milisegundos / 2n ** 40n) & 0xffn));
  vista.setUint8(1, Number((milisegundos / 2n ** 32n) & 0xffn));
  vista.setUint8(2, Number((milisegundos / 2n ** 24n) & 0xffn));
  vista.setUint8(3, Number((milisegundos / 2n ** 16n) & 0xffn));
  vista.setUint8(4, Number((milisegundos / 2n ** 8n) & 0xffn));
  vista.setUint8(5, Number(milisegundos & 0xffn));
  vista.setUint8(6, (vista.getUint8(6) & 0x0f) | 0x70);
  vista.setUint8(8, (vista.getUint8(8) & 0x3f) | 0x80);
  const hexadecimal = bytes.toString('hex');
  return [
    hexadecimal.slice(0, 8),
    hexadecimal.slice(8, 12),
    hexadecimal.slice(12, 16),
    hexadecimal.slice(16, 20),
    hexadecimal.slice(20),
  ].join('-');
}

/** @returns {Promise<VariablesR2>} */
async function cargarVariables() {
  /** @type {Record<string, string | undefined>} */
  let archivo = {};
  try {
    archivo = parseEnv(await readFile(path.join(RAIZ, '.env'), 'utf8'));
  } catch {
    // Sin .env local se usan solo las variables del proceso (por ejemplo en CI o Render).
  }
  /** @type {VariablesR2} */
  const valores = {
    R2_ACCOUNT_ID: '',
    R2_ACCESS_KEY_ID: '',
    R2_SECRET_ACCESS_KEY: '',
    R2_BUCKET: '',
  };
  for (const clave of CLAVES) {
    valores[clave] = process.env[clave] ?? archivo[clave] ?? '';
  }
  return valores;
}

/** Inspección mínima de errores desconocidos sin dejar escapar datos sensibles. */
/** @param {unknown} error */
function detalleError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

/** @param {unknown} error */
function codigoHttp(error) {
  return typeof error === 'object' && error !== null && '$metadata' in error
    ? /** @type {{ $metadata?: { httpStatusCode?: number } }} */ (error).$metadata?.httpStatusCode
    : undefined;
}

async function main() {
  const valores = await cargarVariables();
  const faltantes = CLAVES.filter((clave) => !valores[clave]);
  if (faltantes.length) {
    console.error(
      `Faltan las variables ${faltantes.join(', ')} en .env o en el entorno. ` +
        'Consigue los valores en el panel de Cloudflare (R2, Token de API).',
    );
    process.exitCode = 1;
    return;
  }
  if (!/^[0-9a-f]{32}$/.test(valores.R2_ACCOUNT_ID)) {
    console.error(
      'R2_ACCOUNT_ID debe ser el id de cuenta de Cloudflare: 32 caracteres hexadecimales.',
    );
    process.exitCode = 1;
    return;
  }

  const cliente = new S3Client({
    region: 'auto',
    endpoint: `https://${valores.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: valores.R2_ACCESS_KEY_ID,
      secretAccessKey: valores.R2_SECRET_ACCESS_KEY,
    },
  });
  const clave = `${EMPRESA_PRUEBA}/${crearIdPrueba()}`;
  const contenido = Buffer.from('objeto de prueba sintético de Núcleo');
  console.log(`Cubo: ${valores.R2_BUCKET}`);

  try {
    await cliente.send(
      new PutObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave, Body: contenido }),
    );
    console.log(`Subida correcta: ${clave}`);

    const respuesta = await cliente.send(
      new GetObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave }),
    );
    if (!respuesta.Body) throw new Error('R2 no devolvió contenido para el objeto de prueba');
    const leido = Buffer.from(await respuesta.Body.transformToByteArray());
    if (!leido.equals(contenido)) throw new Error('los bytes leídos no coinciden con los subidos');
    console.log('Lectura correcta: los bytes coinciden');

    await cliente.send(new DeleteObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave }));
    try {
      await cliente.send(new GetObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave }));
      throw new Error('el objeto de prueba sigue existiendo tras eliminarlo');
    } catch (error) {
      if (codigoHttp(error) !== 404) throw error;
      console.log('Eliminación correcta: el objeto de prueba ya no existe');
    }
    console.log('R2 está listo: la API puede usarlo con estas credenciales.');
  } catch (error) {
    console.error(
      'Falló la verificación de R2. Causa probable: credenciales, nombre del cubo o red.',
    );
    console.error(`Detalle técnico: ${detalleError(error)}`);
    process.exitCode = 1;
  } finally {
    cliente.destroy();
  }
}

await main();
