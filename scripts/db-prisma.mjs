import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cargarEntornoLocal,
  ErrorConfiguracionLocal,
  RAIZ_REPOSITORIO,
  validarUrlLocal,
} from './db-local.mjs';

const carpetaApi = path.join(RAIZ_REPOSITORIO, 'apps', 'api');
const requireApi = createRequire(path.join(carpetaApi, 'package.json'));
const cli = requireApi.resolve('prisma/build/index.js');

/**
 * Lista cerrada: no admite reset, db push, URLs arbitrarias ni bases sombra.
 * @param {string[]} argumentos
 * @returns {{ comando: 'generate' | 'validate' | 'format' | 'migrate', base: 'nucleo_dev' | 'nucleo_test' }}
 */
export function opcionesPrisma(argumentos) {
  const [comando = 'generate', selector, ...sobrantes] = argumentos;
  if (
    !['generate', 'validate', 'format', 'migrate'].includes(comando) ||
    (selector !== undefined && !['--test', '--dev'].includes(selector)) ||
    sobrantes.length > 0 ||
    (comando !== 'migrate' && selector !== undefined)
  )
    throw new ErrorConfiguracionLocal('Usa generate, validate, format o migrate [--dev|--test].');
  return {
    comando: /** @type {'generate' | 'validate' | 'format' | 'migrate'} */ (comando),
    base: selector === '--test' ? 'nucleo_test' : 'nucleo_dev',
  };
}

/**
 * @param {string[]} argumentos
 * @returns {Promise<void>}
 */
export async function ejecutarPrisma(argumentos) {
  const opciones = opcionesPrisma(argumentos);
  let conexion = '';
  if (opciones.comando === 'migrate') {
    const valores = await cargarEntornoLocal();
    const url = validarUrlLocal(valores.DATABASE_MIGRATION_URL, 'nucleo_migrator', 'nucleo_dev');
    url.pathname = `/${opciones.base}`;
    conexion = url.href;
  }
  const parametros = opciones.comando === 'migrate' ? ['migrate', 'deploy'] : [opciones.comando];
  const codigo = await new Promise((resolver, rechazar) => {
    // No hereda secretos administrativos ni de la aplicación hacia Prisma CLI.
    const entorno = Object.fromEntries(
      Object.entries(process.env).filter(([nombre]) => !/^DATABASE_/i.test(nombre)),
    );
    const proceso = spawn(process.execPath, [cli, ...parametros], {
      cwd: carpetaApi,
      env: {
        ...entorno,
        DATABASE_MIGRATION_URL: conexion,
        CHECKPOINT_DISABLE: '1',
        PRISMA_HIDE_UPDATE_MESSAGE: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Nunca imprimir la salida del CLI: puede contener la conexión en un error.
    proceso.stdout.resume();
    proceso.stderr.resume();
    proceso.once('error', rechazar);
    proceso.once('exit', resolver);
  });
  if (codigo !== 0)
    throw new ErrorConfiguracionLocal(
      'Prisma no terminó correctamente. Revisa el esquema, la migración y PostgreSQL; no se muestran conexiones.',
    );
  console.log(`Prisma ${opciones.comando}: correcto${conexion ? ` en ${opciones.base}` : ''}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await ejecutarPrisma(process.argv.slice(2));
  } catch (error) {
    console.error(
      error instanceof ErrorConfiguracionLocal ? error.message : 'No se pudo ejecutar Prisma.',
    );
    process.exitCode = 1;
  }
}
