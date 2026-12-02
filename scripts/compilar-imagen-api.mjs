import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repositorio = fileURLToPath(new URL('../', import.meta.url));
const imagen = 'nucleo-api:local';

console.log('[Núcleo Docker] 0 % estimado. Iniciando BuildKit.');
const resultado = spawnSync(
  'docker',
  ['buildx', 'build', '--progress=plain', '--load', '--tag', imagen, '.'],
  { cwd: repositorio, stdio: 'inherit' },
);

if (resultado.error) {
  console.error('[Núcleo Docker] No se pudo iniciar el comando docker.');
}
if (resultado.status === 0) {
  console.log(`[Núcleo Docker] 100 % completado. Imagen ${imagen} cargada en Docker.`);
} else {
  process.exitCode = resultado.status ?? 1;
}
