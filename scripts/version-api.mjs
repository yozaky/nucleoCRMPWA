import { writeFileSync } from 'node:fs';
import { metadatosBuild } from './revision-build.mjs';

const build = metadatosBuild();
writeFileSync(
  new URL('../apps/api/dist/version-build.json', import.meta.url),
  JSON.stringify(build),
  'utf8',
);
console.log(`Compilación de la API: revisión ${build.revision} (${build.construido_en}).`);
