import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const app = path.join(raiz, 'apps/app');
const req = createRequire(path.join(app, 'package.json'));
const cli = req.resolve('@capacitor/cli/bin/capacitor');

/** @param {string[]} argumentos */
export function accionAndroid(argumentos) {
  if (argumentos.length !== 1 || !['sync', 'debug'].includes(argumentos[0] ?? ''))
    throw new Error('Usa pnpm android:sync o pnpm android:debug.');
  return argumentos[0];
}

/** @param {NodeJS.ProcessEnv} entorno */
export function entornoAndroid(entorno = process.env) {
  const copia = { ...entorno };
  const jbr = entorno['LOCALAPPDATA']
    ? path.join(entorno['LOCALAPPDATA'], 'Programs/Android Studio/jbr')
    : '';
  const java = entorno['NUCLEO_JAVA_HOME'] || (jbr && existsSync(jbr) ? jbr : entorno['JAVA_HOME']);
  if (java) {
    copia['JAVA_HOME'] = java;
    copia['PATH'] = `${path.join(java, 'bin')}${path.delimiter}${entorno['PATH'] ?? ''}`;
  }
  const sdk =
    entorno['ANDROID_HOME'] ||
    entorno['ANDROID_SDK_ROOT'] ||
    (entorno['LOCALAPPDATA'] ? path.join(entorno['LOCALAPPDATA'], 'Android/Sdk') : '');
  if (sdk) copia['ANDROID_HOME'] = sdk;
  return copia;
}

/** @typedef {{ argumentos: string[], cwd: string, nombre: string }} PasoAndroid */
/** @param {PasoAndroid} paso */
export async function ejecutarPaso(paso) {
  const codigo = await new Promise((resolve, reject) => {
    const hijo = spawn(process.execPath, paso.argumentos, { cwd: paso.cwd, stdio: 'inherit' });
    hijo.once('error', reject);
    hijo.once('exit', resolve);
  });
  if (codigo !== 0) throw new Error(`Falló ${paso.nombre}. Revisa el diagnóstico anterior.`);
}

/** @param {string[]} argumentos @param {(paso: PasoAndroid) => Promise<void>} ejecutar */
export async function prepararAndroid(argumentos, ejecutar = ejecutarPaso) {
  const accion = accionAndroid(argumentos);
  await ejecutar({ argumentos: [cli, 'sync', 'android'], cwd: app, nombre: 'cap sync android' });
  if (accion !== 'debug') return;
  const android = path.join(app, 'android');
  const entorno = entornoAndroid();
  const java = entorno['JAVA_HOME']
    ? path.join(entorno['JAVA_HOME'], 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
    : 'java';
  const codigo = await new Promise((resolve, reject) => {
    const hijo = spawn(
      java,
      [
        '-classpath',
        'gradle/wrapper/gradle-wrapper.jar',
        'org.gradle.wrapper.GradleWrapperMain',
        '--no-daemon',
        'assembleDebug',
      ],
      {
        cwd: android,
        env: entorno,
        stdio: 'inherit',
      },
    );
    hijo.once('error', reject);
    hijo.once('exit', resolve);
  });
  if (codigo !== 0)
    throw new Error(
      'No se pudo ensamblar debug. Revisa el SDK y NUCLEO_JAVA_HOME en apps/app/ANDROID.md.',
    );
  console.log('APK debug en apps/app/android/app/build/outputs/apk/debug/app-debug.apk.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepararAndroid(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : 'No se pudo preparar Android.');
    process.exitCode = 1;
  });
}
