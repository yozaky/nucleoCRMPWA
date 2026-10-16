import { crearWorker } from './bootstrap.js';

void crearWorker().catch(() => {
  process.stderr.write('No se pudo iniciar el worker. Revisa la configuración.\n');
  process.exitCode = 1;
});
