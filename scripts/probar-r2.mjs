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
const CLAVES = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];
const EMPRESA_PRUEBA = '00000000-0000-7000-8000-000000000000';

/** Genera un identificador con el formato uuidv7 (igual que crearId del paquete shared). */
function crearIdPrueba() {
  const bytes = randomBytes(16);
  const milisegundos = BigInt(Date.now());
  bytes[0] = Number((milisegundos / 2n ** 40n) & 0xffn);
  bytes[1] = Number((milisegundos / 2n ** 32n) & 0xffn);
  bytes[2] = Number((milisegundos / 2n ** 24n) & 0xffn);
  bytes[3] = Number((milisegundos / 2n ** 16n) & 0xffn);
  bytes[4] = Number((milisegundos / 2n ** 8n) & 0xffn);
  bytes[5] = Number(milisegundos & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hexadecimal = bytes.toString('hex');
  return [
    hexadecimal.slice(0, 8),
    hexadecimal.slice(8, 12),
    hexadecimal.slice(12, 16),
    hexadecimal.slice(16, 20),
    hexadecimal.slice(20),
  ].join('-');
}

async function cargarVariables() {
  let archivo = {};
  try {
    archivo = parseEnv(await readFile(path.join(RAIZ, '.env'), 'utf8'));
  } catch {
    // Sin .env local se usan solo las variables del proceso (por ejemplo en CI o Render).
  }
  const valores = {};
  for (const clave of CLAVES) {
    valores[clave] = process.env[clave] || archivo[clave] || '';
  }
  return valores;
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
  const contenido = Buffer.from('objeto de prueba sintetico de Nucleo');
  console.log(`Cubo: ${valores.R2_BUCKET}`);

  try {
    await cliente.send(
      new PutObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave, Body: contenido }),
    );
    console.log(`Subida correcta: ${clave}`);

    const respuesta = await cliente.send(
      new GetObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave }),
    );
    const leido = Buffer.from(await respuesta.Body.transformToByteArray());
    if (!leido.equals(contenido)) throw new Error('los bytes leidos no coinciden con los subidos');
    console.log('Lectura correcta: los bytes coinciden');

    await cliente.send(new DeleteObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave }));
    try {
      await cliente.send(new GetObjectCommand({ Bucket: valores.R2_BUCKET, Key: clave }));
      throw new Error('el objeto de prueba sigue existiendo tras eliminarlo');
    } catch (error) {
      const estado = error?.$metadata?.httpStatusCode;
      if (estado !== 404) throw error;
      console.log('Eliminacion correcta: el objeto de prueba ya no existe');
    }
    console.log('R2 esta listo: la API puede usarlo con estas credenciales.');
  } catch (error) {
    console.error(
      'Fallo la verificacion de R2. Causa probable: credenciales, nombre del cubo o red.',
    );
    console.error(`Detalle tecnico: ${error?.name ?? 'Error'}: ${error?.message ?? String(error)}`);
    process.exitCode = 1;
  } finally {
    await cliente.destroy?.();
  }
}

await main();
