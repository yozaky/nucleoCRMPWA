// Deja la revisión del build en apps/api/dist/version-build.json para que la
// salud y el arranque de la API la muestren. Orden de resolución:
//   1. NU_REVISION (ARG/ENV del despliegue, p. ej. Dokploy)
//   2. REVISION.txt en la raíz (escrito por el comando pre-despliegue)
//   3. git rev-parse en este clon (builds locales)
//   4. 'sin-revision'
// Ejecutar después de compilar: pnpm --filter api build ya lo hace al final.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distApi = path.join(raiz, 'apps', 'api', 'dist');
mkdirSync(distApi, { recursive: true });

let revision;
try {
  const archivo = path.join(raiz, 'REVISION.txt');
  if (process.env.NU_REVISION) revision = process.env.NU_REVISION;
  else if (existsSync(archivo))
    revision = readFileSync(archivo, 'utf8').trim().slice(0, 40) || undefined;
  else
    revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: raiz })
      .toString()
      .trim();
} catch {
  revision = undefined;
}
revision ??= 'sin-revision';

const version = {
  revision: revision.slice(0, 40),
  construido_en: new Date().toISOString(),
};
writeFileSync(path.join(distApi, 'version-build.json'), JSON.stringify(version, null, 1), 'utf8');
console.log(`Build de la API: revisión ${version.revision} (${version.construido_en}).`);
