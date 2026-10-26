import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import path from 'node:path';
import { RAIZ_REPOSITORIO } from './db-local.mjs';

/** Sirve el build con la CSP de Caddy y reenvía el API real en el mismo origen.
 * @param {string} origenApi
 * @param {{ puerto?: number, directorio?: () => string, cortarRespuestaApi?: (ruta: string, codigo: number, datosSync?: unknown) => boolean | Promise<boolean> }} [opciones]
 */
export async function servirAppPrueba(origenApi, opciones = {}) {
  const api = new URL(origenApi);
  assert.equal(api.hostname, '127.0.0.1');
  assert.equal(api.protocol, 'http:');
  const caddy = await readFile(path.join(RAIZ_REPOSITORIO, 'infra/Caddyfile'), 'utf8');
  const csp = caddy.match(/header Content-Security-Policy "([^"]+)"/)?.[1];
  assert.ok(csp, 'Falta la CSP de la aplicación.');
  const tipos = new Map([
    ['.html', 'text/html; charset=utf-8'],
    ['.js', 'text/javascript; charset=utf-8'],
    ['.mjs', 'text/javascript; charset=utf-8'],
    ['.css', 'text/css; charset=utf-8'],
    ['.woff2', 'font/woff2'],
    ['.webmanifest', 'application/manifest+json'],
    ['.png', 'image/png'],
    ['.svg', 'image/svg+xml'],
  ]);
  const servidor = createServer(async (peticion, respuesta) => {
    if (peticion.url?.startsWith('/api/v1/')) {
      /** @type {Buffer[]} */ const partesSync = [];
      // Solo observar el lote sintético; nunca capturar auth, cookies ni cabeceras.
      if (
        opciones.cortarRespuestaApi &&
        peticion.method === 'POST' &&
        peticion.url === '/api/v1/sync/push'
      )
        peticion.on('data', (parte) =>
          partesSync.push(Buffer.isBuffer(parte) ? parte : Buffer.from(parte)),
        );
      const proxy = request(
        {
          hostname: api.hostname,
          port: api.port,
          method: peticion.method,
          path: peticion.url,
          headers: peticion.headers,
        },
        (salida) => {
          let datosSync;
          if (partesSync.length) datosSync = JSON.parse(Buffer.concat(partesSync).toString('utf8'));
          void Promise.resolve(
            opciones.cortarRespuestaApi?.(peticion.url ?? '', salida.statusCode ?? 502, datosSync),
          )
            .then((cortar) => {
              if (cortar) {
                // La API ya confirmó; simula perder únicamente la respuesta hacia la PWA.
                salida.once('end', () => respuesta.destroy());
                salida.resume();
                return;
              }
              respuesta.writeHead(salida.statusCode ?? 502, salida.headers);
              salida.pipe(respuesta);
            })
            .catch(() => {
              salida.destroy();
              respuesta.destroy();
            });
        },
      );
      proxy.on('error', () => {
        if (!respuesta.headersSent) respuesta.writeHead(502);
        respuesta.end();
      });
      peticion.on('aborted', () => proxy.destroy());
      peticion.pipe(proxy);
      return;
    }
    try {
      const www = path.resolve(
        opciones.directorio?.() ?? path.join(RAIZ_REPOSITORIO, 'apps/app/www'),
      );
      const relativaBuild = path.relative(RAIZ_REPOSITORIO, www);
      if (!relativaBuild || relativaBuild.startsWith('..') || path.isAbsolute(relativaBuild))
        throw new Error('El build debe quedar dentro del repositorio.');
      const ruta = decodeURIComponent(new URL(peticion.url ?? '/', 'http://localhost').pathname);
      let archivo = path.resolve(www, `.${ruta}`);
      const relativa = path.relative(www, archivo);
      if (relativa.startsWith('..') || path.isAbsolute(relativa)) {
        respuesta.writeHead(400).end();
        return;
      }
      if (!path.extname(archivo) || (await stat(archivo)).isDirectory())
        archivo = path.join(www, 'index.html');
      const contenido = await readFile(archivo);
      respuesta.writeHead(200, {
        'Content-Type': tipos.get(path.extname(archivo)) ?? 'application/octet-stream',
        'Content-Security-Policy': csp,
        'Cache-Control': 'no-store',
      });
      respuesta.end(contenido);
    } catch {
      respuesta.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(opciones.puerto ?? 0, '127.0.0.1', () => resolve(undefined));
  });
  const direccion = servidor.address();
  assert.ok(direccion && typeof direccion !== 'string');
  return {
    origen: `http://127.0.0.1:${direccion.port}`,
    cerrar: () =>
      new Promise((resolve, reject) => {
        servidor.close((error) => (error ? reject(error) : resolve(undefined)));
        servidor.closeAllConnections();
      }),
  };
}
