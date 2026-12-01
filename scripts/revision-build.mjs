import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repositorio = new URL('../', import.meta.url);
const archivoRevision = new URL('REVISION.txt', repositorio);

function revisionGit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: fileURLToPath(repositorio),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return '';
  }
}

export function metadatosBuild() {
  const archivo = existsSync(archivoRevision) ? readFileSync(archivoRevision, 'utf8') : '';
  const revision = [process.env.NU_REVISION, archivo]
    .map((valor) => valor?.trim())
    .find((valor) => valor && /^[a-f0-9]{7,40}$/iu.test(valor));
  return {
    revision: revision ?? (revisionGit().trim() || 'sin-revision'),
    construido_en: new Date().toISOString(),
  };
}
