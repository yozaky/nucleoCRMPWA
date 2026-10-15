import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const RAIZ_REPOSITORIO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUTA_ENTORNO = path.join(RAIZ_REPOSITORIO, '.env');
export const BASES_PERMITIDAS = /** @type {const} */ (['nucleo_dev', 'nucleo_test']);

/** @typedef {'postgres' | 'nucleo_migrator' | 'nucleo_app'} RolLocal */
/** @typedef {'postgres' | 'nucleo_dev' | 'nucleo_test'} BaseLocal */

export class ErrorConfiguracionLocal extends Error {}

/**
 * Valida antes de conectar; los mensajes no contienen valores de configuración.
 * @param {string | undefined} valor
 * @param {RolLocal} rol
 * @param {BaseLocal} base
 * @returns {URL}
 */
export function validarUrlLocal(valor, rol, base) {
  if (
    !['postgres', 'nucleo_migrator', 'nucleo_app'].includes(rol) ||
    !['postgres', 'nucleo_dev', 'nucleo_test'].includes(base)
  ) {
    throw new ErrorConfiguracionLocal('El rol o la base solicitados no están permitidos.');
  }
  try {
    if (!valor) throw new Error();
    const url = new URL(valor);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      (url.port !== '' && url.port !== '5432') ||
      url.search !== '' ||
      url.hash !== '' ||
      decodeURIComponent(url.username) !== rol ||
      decodeURIComponent(url.pathname) !== `/${base}` ||
      decodeURIComponent(url.password).length === 0
    )
      throw new Error();
    url.port = '5432';
    return url;
  } catch {
    throw new ErrorConfiguracionLocal(
      'La conexión debe usar PostgreSQL local en el puerto 5432, el rol y la base esperados, contraseña y ninguna opción adicional.',
    );
  }
}

/** @returns {Promise<string>} */
export async function leerArchivoEntorno() {
  try {
    return await readFile(RUTA_ENTORNO, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return '';
    throw new ErrorConfiguracionLocal('No se pudo leer el archivo .env local.');
  }
}

/**
 * Conserva las credenciales del archivo local; CI puede proporcionarlas por entorno.
 * @returns {Promise<Record<string, string>>}
 */
export async function cargarEntornoLocal() {
  /** @type {Record<string, string>} */
  const valores = {};
  for (const [nombre, valor] of Object.entries(parseEnv(await leerArchivoEntorno()))) {
    if (valor !== undefined) valores[nombre] = valor;
  }
  for (const nombre of ['DATABASE_ADMIN_URL', 'DATABASE_MIGRATION_URL', 'DATABASE_URL']) {
    const valorProceso = process.env[nombre];
    if (!valores[nombre] && valorProceso) valores[nombre] = valorProceso;
  }
  return valores;
}
