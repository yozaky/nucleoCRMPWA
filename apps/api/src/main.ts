import { ConfigService } from '@nestjs/config';
import { crearApi } from './bootstrap.js';
import type { EntornoApi } from './config/entorno.js';

async function iniciar() {
  const app = await crearApi();
  try {
    const entorno = app.get(ConfigService<EntornoApi, true>);
    await app.listen(entorno.get('PORT', { infer: true }), entorno.get('HOST', { infer: true }));
  } catch {
    await app.close();
    throw new Error('No se pudo abrir el puerto de la API.');
  }
}

void iniciar().catch((error: unknown) => {
  const detalle = error instanceof Error ? error.message : String(error);
  process.stderr.write(`No se pudo iniciar la API: ${detalle}\n`);
  process.exitCode = 1;
});
