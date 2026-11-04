import { createHash } from 'node:crypto';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { leerArchivoEntorno } from './db-local.mjs';

/** @param {unknown} valor @returns {valor is Record<string, unknown>} */
function objeto(valor) {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** Solo valida estructura y destino; no verifica credenciales con Firebase.
 * @param {unknown} valor
 */
export function validarFirebaseAndroid(valor) {
  if (valor === undefined) return false;
  if (objeto(valor) && objeto(valor.project_info)) {
    const proyecto = valor.project_info;
    const numero = proyecto.project_number;
    if (
      typeof proyecto.project_id === 'string' &&
      /^[a-z][a-z0-9-]{5,29}$/.test(proyecto.project_id) &&
      typeof numero === 'string' &&
      /^\d{5,25}$/.test(numero) &&
      Array.isArray(valor.client)
    ) {
      const valido = valor.client.some((/** @type {unknown} */ cliente) => {
        if (!objeto(cliente) || !objeto(cliente.client_info)) return false;
        const info = cliente.client_info;
        return (
          objeto(info.android_client_info) &&
          info.android_client_info.package_name === 'mx.nucleo.app' &&
          typeof info.mobilesdk_app_id === 'string' &&
          new RegExp(`^1:${numero}:android:[a-f0-9]+$`, 'i').test(info.mobilesdk_app_id) &&
          Array.isArray(cliente.api_key) &&
          cliente.api_key.some(
            (/** @type {unknown} */ clave) =>
              objeto(clave) &&
              typeof clave.current_key === 'string' &&
              clave.current_key.length >= 10 &&
              clave.current_key.length <= 200,
          )
        );
      });
      if (valido) return true;
    }
  }
  throw new Error(
    'google-services.json debe contener la configuración Android de mx.nucleo.app. Revisa apps/app/ANDROID.md.',
  );
}

export async function leerFirebaseAndroid() {
  const ruta = fileURLToPath(
    new URL('../apps/app/android/app/google-services.json', import.meta.url),
  );
  let texto;
  try {
    texto = await readFile(ruta, 'utf8');
  } catch (error) {
    if (objeto(error) && error.code === 'ENOENT') return false;
    throw new Error('No se pudo leer la configuración local de Firebase.', { cause: error });
  }
  try {
    return validarFirebaseAndroid(JSON.parse(texto));
  } catch {
    throw new Error('Revisa google-services.json: debe ser JSON válido para mx.nucleo.app.');
  }
}

/** @param {unknown} valor */
export function validarOrigenAndroid(valor) {
  try {
    if (typeof valor !== 'string') throw new Error();
    const url = new URL(valor);
    if (
      url.protocol !== 'https:' ||
      valor !== url.origin ||
      url.username ||
      url.password ||
      url.origin === 'https://localhost'
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new Error(
      'Define NUCLEO_API_ORIGIN con el origen HTTPS del API, sin ruta, credenciales ni barra final.',
    );
  }
}

/** El client ID es público, pero debe ser el cliente web de Google configurado para el API. */
/** @param {unknown} valor */
export function validarGoogleClientIdAndroid(valor) {
  if (valor === undefined || valor === '') return '';
  if (
    typeof valor === 'string' &&
    /^\d{6,30}-[a-z0-9-]{6,180}\.apps\.googleusercontent\.com$/.test(valor)
  )
    return valor;
  throw new Error('GOOGLE_CLIENT_ID debe ser el client ID web de Google, sin espacios ni secreto.');
}

/**
 * El identificador es público, pero se conserva en .env junto con la configuración
 * del servidor para que no termine versionado en el artefacto fuente de la PWA.
 * Una variable explícita del proceso conserva prioridad para CI y builds firmados.
 * @param {NodeJS.ProcessEnv} entorno
 * @param {Record<string, string | undefined>} entornoLocal
 */
export function resolverGoogleClientIdAndroid(entorno, entornoLocal) {
  return validarGoogleClientIdAndroid(entorno.GOOGLE_CLIENT_ID ?? entornoLocal.GOOGLE_CLIENT_ID);
}

/** @param {string} html @param {string} origen */
export function htmlAndroid(html, origen) {
  const tema = html.match(/<script id="nu-tema-inicial">([\s\S]*?)<\/script>/)?.[1];
  if (!tema) throw new Error('Falta el script de primer pintado en el build.');
  const hash = createHash('sha256').update(tema).digest('base64');
  const politica = `default-src 'self'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; connect-src 'self' ${origen}; img-src 'self' data: blob: ${origen}; font-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'`;
  const sinScriptWebGoogle = html.replace(
    /<script\b[^>]*\bsrc=["']https:\/\/accounts\.google\.com\/gsi\/client["'][^>]*>\s*<\/script>/gi,
    '',
  );
  return sinScriptWebGoogle.replace(
    /<meta charset="utf-8"\s*\/?\s*>/i,
    `$&<meta http-equiv="Content-Security-Policy" content="${politica}">`,
  );
}

export async function configurarAndroid() {
  const origen = validarOrigenAndroid(process.env['NUCLEO_API_ORIGIN']);
  const fcm = await leerFirebaseAndroid();
  const entornoLocal = parseEnv(await leerArchivoEntorno());
  const googleClientId = resolverGoogleClientIdAndroid(process.env, entornoLocal);
  const www = fileURLToPath(new URL('../apps/app/www/', import.meta.url));
  const html = await readFile(path.join(www, 'index.html'), 'utf8');
  const resultado = htmlAndroid(html, origen);
  const config = { apiOrigin: origen, fcm, ...(googleClientId ? { googleClientId } : {}) };
  await writeFile(
    path.join(www, 'nu-config.js'),
    `globalThis.NUCLEO_CONFIG = Object.freeze(${JSON.stringify(config)});\n`,
  );
  await writeFile(path.join(www, 'index.html'), resultado);
  for (const archivo of ['ngsw.json', 'ngsw-worker.js', 'safety-worker.js', 'worker-basic.min.js'])
    await unlink(path.join(www, archivo)).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  console.log('Build Android preparado con origen HTTPS y política de contenido local.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  configurarAndroid().catch((error) => {
    console.error(error instanceof Error ? error.message : 'No se pudo configurar Android.');
    process.exitCode = 1;
  });
