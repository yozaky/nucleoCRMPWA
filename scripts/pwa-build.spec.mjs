import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import sharp from 'sharp';
import { archivosEstructura, archivosIonicCrm } from '../apps/app/scripts/configurar-pwa.mjs';
import { svgIcono } from './generar-iconos.mjs';

test('CRM prepara dependencias técnicas dinámicas sin seguir otros módulos de negocio', () => {
  const estadisticas = {
    outputs: {
      'ficha.js': {
        entryPoint: 'src/app/features/crm/cliente-detalle.page.ts',
        imports: [{ path: 'comun.js', kind: 'import-statement' }],
      },
      'formulario.js': {
        entryPoint: 'src/app/features/crm/cliente-formulario.page.ts',
        imports: [{ path: 'modal.js', kind: 'dynamic-import' }],
      },
      'comun.js': {
        imports: [
          { path: 'gestos.js', kind: 'dynamic-import' },
          { path: 'inventario.js', kind: 'dynamic-import' },
          { path: 'externo', kind: 'dynamic-import', external: true },
        ],
      },
      'gestos.js': {
        entryPoint: 'node_modules/@ionic/core/components/gestos.js',
        imports: [{ path: 'comun.js', kind: 'import-statement' }],
      },
      'modal.js': { entryPoint: 'node_modules/@ionic/core/components/modal.js', imports: [] },
      'inventario.js': {
        entryPoint: 'src/app/features/inventario/inventario.routes.ts',
        imports: [{ path: 'inactivo.js', kind: 'dynamic-import' }],
      },
      'inactivo.js': { entryPoint: 'node_modules/@ionic/core/components/inactivo.js', imports: [] },
    },
  };
  assert.deepEqual(archivosIonicCrm(estadisticas), ['/gestos.js', '/modal.js']);
});
test('CRM rechaza vistas ausentes y dependencias fuera del directorio compilado', () => {
  assert.throws(() => archivosIonicCrm({ outputs: {} }), /Falta la vista .*cliente-detalle/);
  assert.throws(
    () =>
      archivosIonicCrm({
        outputs: {
          '../ficha.js': {
            entryPoint: 'src/app/features/crm/cliente-detalle.page.ts',
            imports: [],
          },
        },
      }),
    /fuera del build/,
  );
});

test('la estructura incluye dependencias estáticas y excluye módulos diferidos y ciclos', () => {
  const estadisticas = {
    outputs: {
      'main.js': {
        entryPoint: 'src/main.ts',
        imports: [
          { path: 'comun.js', kind: 'import-statement' },
          { path: 'inventario.js', kind: 'dynamic-import' },
        ],
      },
      'acceso.js': {
        entryPoint: 'src/app/features/acceso/acceso.routes.ts',
        imports: [{ path: 'registro.js', kind: 'dynamic-import' }],
      },
      'login.js': {
        entryPoint: 'src/app/features/acceso/login.page.ts',
        imports: [{ path: 'comun.js', kind: 'import-statement' }],
      },
      'base.js': { entryPoint: 'src/app/data/base-local.ts', imports: [] },
      'datos.js': {
        entryPoint: 'src/app/data/datos-sesion.ts',
        imports: [{ path: 'base.js', kind: 'import-statement' }],
      },
      'alerta.js': { entryPoint: 'src/app/core/alerta-pendientes.ts', imports: [] },
      'sync.js': { entryPoint: 'src/app/core/runtime-sync.ts', imports: [] },
      'sin-acceso.js': { entryPoint: 'src/app/shared/sin-acceso.page.ts', imports: [] },
      'comun.js': { imports: [{ path: 'main.js', kind: 'import-statement' }] },
      'inventario.js': { imports: [] },
      'registro.js': { imports: [] },
    },
  };
  assert.deepEqual(archivosEstructura(estadisticas), [
    '/acceso.js',
    '/alerta.js',
    '/base.js',
    '/comun.js',
    '/datos.js',
    '/login.js',
    '/main.js',
    '/sin-acceso.js',
    '/sync.js',
  ]);
});
test('un cambio de entrada o una ruta inesperada detiene la preparación en vez de omitir estructura', () => {
  assert.throws(() => archivosEstructura({ outputs: {} }), /Falta la entrada/);
  assert.throws(
    () =>
      archivosEstructura({ outputs: { '../main.js': { entryPoint: 'src/main.ts', imports: [] } } }),
    /no admitida/,
  );
});
test('el monograma usa los tokens y la versión maskable conserva la marca en la zona segura', async () => {
  const tokens = await readFile(
    new URL('../apps/app/src/theme/tokens.css', import.meta.url),
    'utf8',
  );
  const imagen = await sharp(Buffer.from(svgIcono(tokens, true)))
    .resize(512, 512)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(imagen.info.width, 512);
  const [r, g, b] = imagen.data;
  let puntos = 0;
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++) {
      const posicion = (y * 512 + x) * 3;
      if (
        imagen.data[posicion] === r &&
        imagen.data[posicion + 1] === g &&
        imagen.data[posicion + 2] === b
      )
        continue;
      puntos++;
      assert.ok(
        Math.hypot(x - 255.5, y - 255.5) < 512 * 0.4,
        'La marca debe quedar dentro de la zona segura maskable.',
      );
    }
  assert.ok(puntos > 1000, 'Debe existir una marca visible.');
  assert.throws(() => svgIcono('', false), /Falta el token/);
});
