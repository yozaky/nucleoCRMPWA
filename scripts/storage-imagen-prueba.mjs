import assert from 'node:assert/strict';
import { beforeEach, afterEach } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { proveedoresPrueba } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/archivos/storage.service.js')} */ const {
  StorageService,
} = requireApi('./dist/archivos/storage.service.js');
/** @type {typeof import('../apps/api/src/archivos/disco-storage.service.js')} */ const {
  DiscoStorageService,
} = requireApi('./dist/archivos/disco-storage.service.js');
/** @type {typeof import('../apps/api/node_modules/@nestjs/config/index.js')} */ const {
  ConfigService,
} = requireApi('@nestjs/config');
/** @type {typeof import('../apps/api/src/config/entorno.js')} */ const { validarEntorno } =
  requireApi('./dist/config/entorno.js');
/** @type {InstanceType<typeof DiscoStorageService>} */ let storage;
let directorio = '';
/** @type {InstanceType<typeof StorageService>} */
const proxyStorage = {
  guardar: (empresa, bytes) => storage.guardar(empresa, bytes),
  leer: (empresa, clave) => storage.leer(empresa, clave),
  eliminar: (empresa, clave) => storage.eliminar(empresa, clave),
  candidatosParaLimpieza: (fecha) => storage.candidatosParaLimpieza(fecha),
};
proveedoresPrueba.set(StorageService, proxyStorage);
beforeEach(async () => {
  const base = path.join(RAIZ_REPOSITORIO, 'tmp');
  await fs.mkdir(base, { recursive: true });
  directorio = await fs.mkdtemp(path.join(base, 'imagen-ui-'));
  storage = new DiscoStorageService(new ConfigService(validarEntorno({ STORAGE_DIR: directorio })));
});
afterEach(async () => {
  const relativa = path.relative(path.join(RAIZ_REPOSITORIO, 'tmp'), directorio);
  assert.ok(relativa && !relativa.startsWith('..') && !path.isAbsolute(relativa));
  await fs.rm(directorio, { recursive: true, force: true });
});
