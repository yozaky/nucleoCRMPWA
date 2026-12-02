import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  syncBootstrapRespuestaSchema,
  syncPullRespuestaSchema,
} from '../packages/shared/dist/index.js';

/** @typedef {{token:string, cursor?:string | undefined}} SesionPrueba */

/** @param {number[]} tiempos */
function percentil95(tiempos) {
  if (!tiempos.length) return null;
  const ordenados = [...tiempos].sort((a, b) => a - b);
  return Math.round(ordenados[Math.ceil(ordenados.length * 0.95) - 1] ?? 0);
}

/** @param {URL} origen @param {SesionPrueba} sesion @param {string} version */
async function descargar(origen, sesion, version) {
  const inicio = performance.now();
  /** @type {number[]} */
  const tiemposPagina = [];
  let paginas = 0;
  let cambios = 0;
  let cursor = sesion.cursor;
  const tipo = cursor ? 'pull' : 'bootstrap';
  const esquema = tipo === 'pull' ? syncPullRespuestaSchema : syncBootstrapRespuestaSchema;
  let estado = 'LIMITE_PAGINAS';
  try {
    for (let i = 0; i < 100; i++) {
      const url = new URL('api/v1/sync/' + tipo, origen);
      if (cursor) url.searchParams.set('cursor', cursor);
      const envio = performance.now();
      const respuesta = await fetch(url, {
        headers: { Authorization: 'Bearer ' + sesion.token, 'X-App-Version': version },
        signal: AbortSignal.timeout(45_000),
        redirect: 'error',
      });
      if (!respuesta.ok) {
        estado = 'HTTP_' + respuesta.status;
        await respuesta.body?.cancel();
        break;
      }
      const cuerpo = await respuesta.json();
      tiemposPagina.push(performance.now() - envio);
      const pagina = esquema.safeParse(cuerpo);
      if (!pagina.success || pagina.data.siguiente_cursor === cursor) {
        estado = 'RESPUESTA_INVALIDA';
        break;
      }
      paginas += 1;
      cambios += pagina.data.cambios.length;
      if (!pagina.data.siguiente_cursor) {
        estado = 'OK';
        break;
      }
      cursor = pagina.data.siguiente_cursor;
    }
  } catch (error) {
    estado = error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'RED_O_JSON';
  }
  return { estado, tiempo: performance.now() - inicio, paginas, cambios, tiemposPagina };
}

/** @param {URL} origen @param {SesionPrueba[]} sesiones @param {string} version */
export async function medirRafagaSync(origen, sesiones, version) {
  const inicio = performance.now();
  const mediciones = await Promise.all(sesiones.map((s) => descargar(origen, s, version)));
  const correctas = mediciones.filter((m) => m.estado === 'OK');
  /** @type {Record<string, number>} */
  const errores = {};
  for (const { estado } of mediciones)
    if (estado !== 'OK') errores[estado] = (errores[estado] ?? 0) + 1;
  return {
    concurrentes: sesiones.length,
    completas: correctas.length,
    errores,
    paginas: mediciones.reduce((suma, m) => suma + m.paginas, 0),
    cambios: mediciones.reduce((suma, m) => suma + m.cambios, 0),
    p95_pagina_ms: percentil95(mediciones.flatMap((m) => m.tiemposPagina)),
    p95_descarga_ms: percentil95(correctas.map((m) => m.tiempo)),
    rafaga_ms: Math.round(performance.now() - inicio),
  };
}

/** @param {unknown} registro @returns {registro is SesionPrueba} */
function esSesion(registro) {
  return (
    typeof registro === 'object' &&
    registro !== null &&
    'token' in registro &&
    typeof registro.token === 'string' &&
    /^[\w-]+\.[\w-]+\.[\w-]+$/.test(registro.token) &&
    (!('cursor' in registro) || (typeof registro.cursor === 'string' && registro.cursor.length > 0))
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      sesiones: { type: 'string' },
      concurrencia: { type: 'string', default: '1' },
      version: { type: 'string', default: '1.0.0' },
    },
  });
  if (!values.url || !values.sesiones) throw new Error('Indica --url y --sesiones.');
  const url = new URL(values.url);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('Indica solo el origen HTTPS del entorno de prueba.');
  const concurrencia = Number(values.concurrencia);
  if (!Number.isInteger(concurrencia) || concurrencia < 1 || concurrencia > 100)
    throw new Error('La concurrencia debe ser un entero de 1 a 100.');
  const datos = JSON.parse(await readFile(values.sesiones, 'utf8'));
  if (!Array.isArray(datos) || !datos.every(esSesion) || datos.length < concurrencia)
    throw new Error('El archivo debe contener una sesión de prueba por usuario concurrente.');
  const sesiones = datos.slice(0, concurrencia);
  if (new Set(sesiones.map((s) => s.token)).size !== sesiones.length)
    throw new Error('Usa sesiones distintas para representar usuarios concurrentes.');
  const medicion = await medirRafagaSync(url, sesiones, values.version);
  console.log(JSON.stringify(medicion, null, 2));
  if (medicion.completas !== concurrencia) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error(
      'No se pudo medir. Comprueba el origen, la concurrencia y el archivo privado de sesiones de prueba.',
    );
    process.exitCode = 1;
  });
}
