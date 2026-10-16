import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const tsc = require.resolve('typescript/bin/tsc');
const carpetaApi = fileURLToPath(new URL('../apps/api/', import.meta.url));
/** @type {Set<import('node:child_process').ChildProcess>} */
const procesos = new Set();
let cerrando = false;

/** @param {string[]} argumentos */
function ejecutar(argumentos) {
  const proceso = spawn(process.execPath, argumentos, { cwd: carpetaApi, stdio: 'inherit' });
  procesos.add(proceso);
  proceso.once('exit', () => procesos.delete(proceso));
  proceso.once('error', () => cerrar(1));
  return proceso;
}

/** @param {number} codigo */
function cerrar(codigo) {
  if (cerrando) return;
  cerrando = true;
  for (const proceso of procesos) proceso.kill('SIGINT');
  process.exitCode = codigo;
}

process.once('SIGINT', () => cerrar(0));
process.once('SIGTERM', () => cerrar(0));

const compilacion = ejecutar([tsc, '-p', 'tsconfig.build.json']);
compilacion.once('exit', (codigo) => {
  if (cerrando) return;
  if (codigo !== 0) return cerrar(codigo ?? 1);
  const observador = ejecutar([
    tsc,
    '-p',
    'tsconfig.build.json',
    '--watch',
    '--preserveWatchOutput',
  ]);
  const servidor = ejecutar(['--watch', 'dist/main.js']);
  for (const proceso of [observador, servidor])
    proceso.once('exit', (resultado) => cerrar(resultado ?? 1));
});
