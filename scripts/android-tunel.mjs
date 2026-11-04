import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
const DESTINO_LOCAL = 'http://127.0.0.1:3000';
const ESPERA_TUNEL_MS = 30_000;

/** @param {string[]} argumentos */
export function opcionTunel(argumentos) {
  if (argumentos.length === 0) return 'ejecutar';
  if (argumentos.length === 1 && argumentos[0] === '--help') return 'ayuda';
  throw new Error('Usa pnpm android:debug:tunel sin argumentos.');
}

/** @param {string} texto */
export function extraerOrigenTunel(texto) {
  const coincidencia = texto.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i);
  if (!coincidencia) return null;
  try {
    const url = new URL(coincidencia[0]);
    return url.protocol === 'https:' && /^[a-z0-9-]+\.trycloudflare\.com$/i.test(url.hostname)
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

/** @param {NodeJS.ProcessEnv} entorno @param {NodeJS.Platform} plataforma */
export function comandoPnpm(entorno = process.env, plataforma = process.platform) {
  if (entorno.npm_execpath && /\.(?:[cm]?js)$/i.test(entorno.npm_execpath))
    return { comando: process.execPath, argumentos: [entorno.npm_execpath, 'android:debug'] };
  if (plataforma === 'win32')
    return {
      comando: entorno.ComSpec || 'cmd.exe',
      argumentos: ['/d', '/s', '/c', 'pnpm android:debug'],
    };
  return {
    comando: 'pnpm',
    argumentos: ['android:debug'],
  };
}

/**
 * @param {{
 *   spawnProceso?: (comando: string, argumentos: string[], opciones: import('node:child_process').SpawnOptions) => import('node:child_process').ChildProcess,
 *   escribirSalida?: (contenido: string | Buffer) => boolean,
 *   escribirError?: (contenido: string | Buffer) => boolean,
 *   esperaMs?: number,
 * }} opciones
 */
export function iniciarTunel(opciones = {}) {
  const spawnProceso = opciones.spawnProceso ?? spawn;
  const escribirSalida =
    opciones.escribirSalida ?? ((contenido) => process.stdout.write(contenido));
  const escribirError = opciones.escribirError ?? ((contenido) => process.stderr.write(contenido));
  const esperaMs = opciones.esperaMs ?? ESPERA_TUNEL_MS;
  let proceso;
  try {
    proceso = spawnProceso('cloudflared', ['tunnel', '--url', DESTINO_LOCAL], {
      cwd: RAIZ,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch {
    return Promise.reject(
      new Error(
        'No se pudo iniciar cloudflared. Instálalo con "winget install --id Cloudflare.cloudflared" y abre una terminal nueva.',
      ),
    );
  }
  /** @type {Promise<{ origen: string, proceso: import('node:child_process').ChildProcess }>} */
  const resultado = new Promise((resolver, rechazar) => {
    let resuelto = false;
    let salida = '';
    const terminar = (/** @type {unknown} */ error) => {
      if (resuelto) return;
      resuelto = true;
      clearTimeout(timer);
      rechazar(error);
    };
    const recibir = (
      /** @type {string | Buffer} */ contenido,
      /** @type {(contenido: string | Buffer) => boolean} */ escribir,
    ) => {
      escribir(contenido);
      salida = (salida + contenido.toString()).slice(-2048);
      const origen = extraerOrigenTunel(salida);
      if (!origen || resuelto) return;
      resuelto = true;
      clearTimeout(timer);
      resolver({ origen, proceso });
    };
    const timer = setTimeout(() => {
      proceso.kill();
      terminar(new Error('cloudflared no publicó una URL HTTPS temporal en 30 segundos.'));
    }, esperaMs);
    proceso.stdout?.on('data', (contenido) => recibir(contenido, escribirSalida));
    proceso.stderr?.on('data', (contenido) => recibir(contenido, escribirError));
    proceso.once('error', (/** @type {NodeJS.ErrnoException} */ error) => {
      const faltaComando = error.code === 'ENOENT';
      terminar(
        new Error(
          faltaComando
            ? 'No se encontró cloudflared. Instálalo con "winget install --id Cloudflare.cloudflared" y abre una terminal nueva.'
            : 'No se pudo iniciar cloudflared. Revisa su instalación e inténtalo de nuevo.',
        ),
      );
    });
    proceso.once('exit', (codigo) => {
      if (!resuelto)
        terminar(
          new Error(
            `cloudflared terminó antes de publicar una URL temporal${codigo === null ? '' : ` (código ${codigo})`}.`,
          ),
        );
    });
  });
  return resultado;
}

/**
 * @param {string} origen
 * @param {(comando: string, argumentos: string[], opciones: import('node:child_process').SpawnOptions) => import('node:child_process').ChildProcess} spawnProceso
 * @returns {Promise<void>}
 */
export function compilarAndroid(origen, spawnProceso = spawn) {
  const pnpm = comandoPnpm();
  /** @type {Promise<void>} */
  const resultado = new Promise((resolver, rechazar) => {
    const proceso = spawnProceso(pnpm.comando, pnpm.argumentos, {
      cwd: RAIZ,
      env: { ...process.env, NUCLEO_API_ORIGIN: origen },
      stdio: 'inherit',
      windowsHide: true,
    });
    proceso.once('error', () => rechazar(new Error('No se pudo ejecutar pnpm android:debug.')));
    proceso.once('exit', (codigo) => {
      if (codigo === 0) resolver();
      else rechazar(new Error('No se pudo generar el APK debug. Revisa el diagnóstico anterior.'));
    });
  });
  return resultado;
}

/** @param {import('node:child_process').ChildProcess} proceso @returns {Promise<void>} */
export function mantenerTunel(proceso) {
  if (proceso.exitCode !== null && proceso.exitCode !== undefined)
    return Promise.reject(new Error(`cloudflared terminó con código ${proceso.exitCode}.`));
  /** @type {Promise<void>} */
  const resultado = new Promise((resolver, rechazar) => {
    const cerrar = () => proceso.kill();
    const limpiar = () => {
      process.removeListener('SIGINT', cerrar);
      process.removeListener('SIGTERM', cerrar);
    };
    process.once('SIGINT', cerrar);
    process.once('SIGTERM', cerrar);
    proceso.once('exit', (codigo) => {
      limpiar();
      if (codigo === 0 || codigo === null) resolver();
      else rechazar(new Error(`cloudflared terminó con código ${codigo}.`));
    });
    console.log('Túnel activo. Prueba la app y detén este comando con Ctrl+C al terminar.');
  });
  return resultado;
}

export async function ejecutarTunelAndroid() {
  const { origen, proceso } = await iniciarTunel();
  console.log(`Túnel temporal detectado: ${origen}`);
  try {
    await compilarAndroid(origen);
    console.log('APK debug preparado con el origen temporal.');
    await mantenerTunel(proceso);
  } finally {
    if (!proceso.killed) proceso.kill();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (opcionTunel(process.argv.slice(2)) === 'ayuda')
      console.log(
        'Uso: pnpm android:debug:tunel. Inicia un túnel HTTPS temporal y compila Android.',
      );
    else
      ejecutarTunelAndroid().catch((error) => {
        console.error(
          error instanceof Error ? error.message : 'No se pudo preparar Android con túnel.',
        );
        process.exitCode = 1;
      });
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : 'No se pudo preparar Android con túnel.',
    );
    process.exitCode = 1;
  }
}
