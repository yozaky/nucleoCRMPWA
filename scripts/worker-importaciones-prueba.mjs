import { createRequire } from 'node:module';
import path from 'node:path';
import { app } from './auth-fixture.mjs';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const requireApi = createRequire(path.join(RAIZ_REPOSITORIO, 'apps/api/package.json'));
/** @type {typeof import('../apps/api/src/jobs/cola-jobs.service.js')} */ const {
  ColaJobsService,
} = requireApi('./dist/jobs/cola-jobs.service.js');
/** @type {typeof import('../apps/api/src/importaciones/importaciones.worker.js')} */ const {
  ImportacionesWorker,
} = requireApi('./dist/importaciones/importaciones.worker.js');
/** @type {typeof import('../apps/api/src/importaciones/validar-importacion.service.js')} */ const {
  ValidarImportacionService,
} = requireApi('./dist/importaciones/validar-importacion.service.js');
/** Consume la cola real con los mismos servicios del worker, sin abrir otro puerto. */
export async function iniciarWorkerImportaciones() {
  await new ImportacionesWorker(
    app.get(ColaJobsService),
    app.get(ValidarImportacionService),
  ).onModuleInit();
}
