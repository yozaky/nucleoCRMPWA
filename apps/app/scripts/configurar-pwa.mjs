import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Generator } from '@angular/service-worker/config';

/** @typedef {{ outputs: Record<string, { entryPoint?: string, imports: Array<{ path: string, kind: string, external?: boolean }> }> }} Estadisticas */
const app = fileURLToPath(new URL('../', import.meta.url));
const www = path.join(app, 'www');
const repositorio = fileURLToPath(new URL('../../../', import.meta.url));

/** Recorre solo importaciones estáticas del arranque y del acceso público.
 * @param {Estadisticas} estadisticas
 */
export function archivosEstructura(estadisticas) {
  const entradas = [
    'src/main.ts',
    'src/app/features/acceso/acceso.routes.ts',
    'src/app/features/acceso/login.page.ts',
    'src/app/data/base-local.ts',
    'src/app/data/datos-sesion.ts',
    'src/app/core/alerta-pendientes.ts',
    'src/app/core/runtime-sync.ts',
    'src/app/shared/sin-acceso.page.ts',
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

/** Solo dependencias técnicas diferidas de Ionic alcanzables desde las vistas indicadas.
 * No sigue importaciones dinámicas de otros módulos de negocio.
 * @param {Estadisticas} estadisticas
 * @param {string[]} entradas
 */
function archivosIonicVistas(estadisticas, entradas) {
  const visitados = new Set();
  const tecnicos = new Set();
  /** @param {string} nombre */
  function visitar(nombre) {
    if (visitados.has(nombre)) return;
    const salida = estadisticas.outputs[nombre];
    if (!salida || !nombre.endsWith('.js') || path.basename(nombre) !== nombre)
      throw new Error('Dependencia de Ionic fuera del build.');
    visitados.add(nombre);
    for (const referencia of salida.imports) {
      if (referencia.external) continue;
      if (referencia.kind !== 'dynamic-import') visitar(referencia.path);
      else {
        const entrada =
          estadisticas.outputs[referencia.path]?.entryPoint?.replaceAll('\\', '/') ?? '';
        if (entrada.includes('/@ionic/core/')) {
          tecnicos.add(referencia.path);
          visitar(referencia.path);
        }
      }
    }
  }
  for (const entrada of entradas) {
    const nombre = Object.keys(estadisticas.outputs).find(
      (archivo) => estadisticas.outputs[archivo]?.entryPoint?.replaceAll('\\', '/') === entrada,
    );
    if (!nombre) throw new Error(`Falta la vista ${entrada}.`);
    visitar(nombre);
  }
  return [...tecnicos].sort().map((nombre) => `/${nombre}`);
}

/** @param {Estadisticas} estadisticas */
export function archivosIonicCrm(estadisticas) {
  return archivosIonicVistas(estadisticas, [
    'src/app/features/crm/cliente-detalle.page.ts',
    'src/app/features/crm/cliente-formulario.page.ts',
  ]);
}
/** @param {Estadisticas} estadisticas */
export function archivosIonicPdf(estadisticas) {
  return archivosIonicVistas(estadisticas, ['src/app/features/ventas/pdf-vista.component.ts']);
}

/** @param {Estadisticas} estadisticas */
function archivosCobranza(estadisticas) {
  const entradas = [
    'cobranza.routes',
    'cobranza.page',
    'pagos.page',
    'pago.page',
    'pago-formulario.page',
    'estado-cuenta.page',
  ].map((nombre) => `src/app/features/cobranza/${nombre}.ts`);
  const vistas = Object.entries(estadisticas.outputs)
    .filter(([, salida]) => entradas.includes(salida.entryPoint?.replaceAll('\\', '/') ?? ''))
    .map(([archivo]) => `/${archivo}`);
  return [...vistas, ...archivosIonicVistas(estadisticas, entradas)];
}

/** Genera una versión con el mismo contrato público, también en las copias de prueba.
 * @param {string} directorio
 * @param {import('@angular/service-worker/config').Config} config
 */
export async function generarManifiestoPwa(directorio, config) {
  const base = path.resolve(directorio);
  const relativaBase = path.relative(repositorio, base);
  if (!relativaBase || relativaBase.startsWith('..') || path.isAbsolute(relativaBase))
    throw new Error('El build debe quedar dentro del repositorio.');
  /** @param {string} archivo */
  function dentroDeBuild(archivo) {
    const destino = path.resolve(base, `.${archivo}`);
    const relativa = path.relative(base, destino);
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
            `/${path.relative(base, path.join(archivo.parentPath, archivo.name)).split(path.sep).join('/')}`,
        );
    },
    read: (archivo) => readFile(dentroDeBuild(archivo), 'utf8'),
    hash: async (archivo) =>
      createHash('sha1')
        .update(await readFile(dentroDeBuild(archivo)))
        .digest('hex'),
    write: (archivo, contenido) => writeFile(dentroDeBuild(archivo), contenido),
  };
  const manifiesto = await new Generator(fsAngular, '/').process(config);
  await fsAngular.write('/ngsw.json', JSON.stringify(manifiesto, null, 2));
}

export async function configurarPwa() {
  /** @type {Estadisticas} */
  const estadisticas = JSON.parse(await readFile(path.join(www, 'stats.json'), 'utf8'));
  const modulosIonic = archivosIonicCrm(estadisticas);
  await writeFile(
    path.join(www, 'nu-pdf-ionic.js'),
    archivosIonicPdf(estadisticas)
      .map((archivo) => 'import ' + JSON.stringify('.' + archivo) + ';')
      .join('\n') + '\n',
  );
  await writeFile(
    path.join(www, 'nu-crm-ionic.js'),
    modulosIonic.map((archivo) => `import ${JSON.stringify('.' + archivo)};`).join('\n') + '\n',
  );
  await writeFile(
    path.join(www, 'nu-cobranza-offline.js'),
    archivosCobranza(estadisticas)
      .map((archivo) => `import ${JSON.stringify('.' + archivo)};`)
      .join('\n') + '\n',
  );
  /** @type {import('@angular/service-worker/config').Config} */
  const config = JSON.parse(await readFile(path.join(app, 'ngsw-config.json'), 'utf8'));
  const grupo = config.assetGroups?.find((grupo) => grupo.name === 'estructura');
  if (!grupo?.resources.files) throw new Error('Falta el grupo de estructura de la PWA.');
  grupo.resources.files.push(...archivosEstructura(estadisticas));
  await generarManifiestoPwa(www, config);
  // Las estadísticas describen rutas internas de compilación y no son un recurso público.
  await unlink(path.join(www, 'stats.json'));
  console.log('PWA preparada: estructura de acceso precargada; módulos de negocio diferidos.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await configurarPwa();
