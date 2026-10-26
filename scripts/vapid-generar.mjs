import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { generateVAPIDKeys } = requireApi('web-push');
/** @param {string} base */
export async function crearArchivoVapid(base = RAIZ_REPOSITORIO) {
  const claves = generateVAPIDKeys();
  await mkdir(path.join(base, 'tmp'), { recursive: true });
  await writeFile(
    path.join(base, 'tmp', 'vapid.env'),
    `VAPID_PUBLIC_KEY=${claves.publicKey}\nVAPID_PRIVATE_KEY=${claves.privateKey}\nVAPID_SUBJECT=mailto:contacto@ejemplo.mx\n`,
    { flag: 'wx', mode: 0o600 },
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if (process.argv.length > 2) throw new Error();
    await crearArchivoVapid();
    process.stdout.write(
      'Claves creadas en tmp/vapid.env, ignorado por Git. Configura el contacto y conserva las claves fuera del repositorio.\n',
    );
  } catch {
    process.stderr.write(
      'No se crearon claves. Ejecuta sin argumentos y conserva o respalda tmp/vapid.env si ya existe.\n',
    );
    process.exitCode = 1;
  }
}
