import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Generator } from '@angular/service-worker/config';

/** @typedef {{ outputs: Record<string, { entryPoint?: string, imports: Array<{ path: string, kind: string, external?: boolean }> }> }} Estadisticas */
const app = fileURLToPath(new URL('../', import.meta.url));
const www = path.join(app, 'www');

/** Recorre solo importaciones estáticas del arranque y del acceso público.
 * @param {Estadisticas} estadisticas
 */
export function archivosEstructura(estadisticas) {
  const entradas = [
    'src/main.ts',
    'src/app/features/acceso/acceso.routes.ts',
    'src/app/features/acceso/login.page.ts',
  ];
  const archivos = new Set();
  /** @param {string} nombre */
  function visitar(nombre) {
    if (archivos.has(nombre)) return;
    const salida = estadisticas.outputs[nombre];
    if (!salida || !nombre.endsWith('.js') || path.basename(nombre) !== nombre)
      throw new Error('Las estadísticas contienen una dependencia de estructura no admitida.');
    archivos.add(nombre);
    for (const referencia of salida.imports) {
      if (!referencia.external && referencia.kind !== 'dynamic-import') visitar(referencia.path);
    }
  }
  for (const entrada of entradas) {
    const nombre = Object.keys(estadisticas.outputs).find(
      (archivo) => estadisticas.outputs[archivo]?.entryPoint?.replaceAll('\\', '/') === entrada,
    );
    if (!nombre) throw new Error(`Falta la entrada de estructura ${entrada}.`);
    visitar(nombre);
  }
  return [...archivos].sort().map((archivo) => `/${archivo}`);
}

/** @param {string} archivo */
function dentroDeBuild(archivo) {
  const destino = path.resolve(www, `.${archivo}`);
  const relativa = path.relative(www, destino);
  if (relativa.startsWith('..') || path.isAbsolute(relativa))
    throw new Error('El archivo debe quedar dentro del build.');
  return destino;
}

/** @type {import('@angular/service-worker/config').Filesystem} */
const fsAngular = {
  async list(directorio) {
    const archivos = await readdir(dentroDeBuild(directorio), {
      recursive: true,
      withFileTypes: true,
    });
    return archivos
      .filter((archivo) => archivo.isFile())
      .map(
        (archivo) =>
          `/${path.relative(www, path.join(archivo.parentPath, archivo.name)).split(path.sep).join('/')}`,
      );
  },
  read: (archivo) => readFile(dentroDeBuild(archivo), 'utf8'),
  hash: async (archivo) =>
    createHash('sha1')
      .update(await readFile(dentroDeBuild(archivo)))
      .digest('hex'),
  write: (archivo, contenido) => writeFile(dentroDeBuild(archivo), contenido),
};

export async function configurarPwa() {
  /** @type {Estadisticas} */
  const estadisticas = JSON.parse(await readFile(path.join(www, 'stats.json'), 'utf8'));
  /** @type {import('@angular/service-worker/config').Config} */
  const config = JSON.parse(await readFile(path.join(app, 'ngsw-config.json'), 'utf8'));
  const grupo = config.assetGroups?.find((grupo) => grupo.name === 'estructura');
  if (!grupo?.resources.files) throw new Error('Falta el grupo de estructura de la PWA.');
  grupo.resources.files.push(...archivosEstructura(estadisticas));
  const manifiesto = await new Generator(fsAngular, '/').process(config);
  await fsAngular.write('/ngsw.json', JSON.stringify(manifiesto, null, 2));
  // Las estadísticas describen rutas internas de compilación y no son un recurso público.
  await unlink(path.join(www, 'stats.json'));
  console.log('PWA preparada: estructura de acceso precargada; módulos de negocio diferidos.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await configurarPwa();
