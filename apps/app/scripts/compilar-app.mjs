import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { metadatosBuild } from '../../../scripts/revision-build.mjs';

const app = fileURLToPath(new URL('../', import.meta.url));
const { revision, construido_en } = metadatosBuild();

execFileSync(
  process.execPath,
  [
    path.join(app, 'node_modules', '@angular', 'cli', 'bin', 'ng.js'),
    'build',
    'app',
    '--stats-json',
    ...process.argv.slice(2),
    '--define',
    `NU_APP_REVISION=${JSON.stringify(revision)}`,
    `NU_APP_CONSTRUIDO_EN=${JSON.stringify(construido_en)}`,
  ],
  { cwd: app, stdio: 'inherit' },
);
