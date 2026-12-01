import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { version } from '../package.json';

interface VersionBuild {
  readonly version: string;
  readonly revision: string;
  readonly construido_en: string;
}

let cache: VersionBuild | null = null;

/** La revisión escrita por scripts/version-api.mjs al compilar; fallback seguro en pruebas. */
export function versionBuild(): VersionBuild {
  if (cache) return cache;
  try {
    const archivo = join(__dirname, 'version-build.json');
    const datos = JSON.parse(readFileSync(archivo, 'utf8')) as Omit<VersionBuild, 'version'>;
    cache = {
      version,
      revision: String(datos.revision ?? 'sin-revision').slice(0, 40),
      construido_en: String(datos.construido_en ?? ''),
    };
  } catch {
    cache = { version, revision: 'sin-revision', construido_en: '' };
  }
  return cache;
}
