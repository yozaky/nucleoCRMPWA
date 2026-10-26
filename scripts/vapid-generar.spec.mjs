import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { createECDH } from 'node:crypto';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { crearArchivoVapid } from './vapid-generar.mjs';
test('generador conserva un par VAPID válido y no sobrescribe un archivo privado', async () => {
  const tmp = path.join(RAIZ_REPOSITORIO, 'tmp');
  await mkdir(tmp, { recursive: true });
  const base = await mkdtemp(path.join(tmp, 'vapid-prueba-'));
  try {
    await crearArchivoVapid(base);
    const archivo = path.join(base, 'tmp', 'vapid.env'),
      contenido = await readFile(archivo, 'utf8');
    const campos = Object.fromEntries(
      contenido
        .trim()
        .split('\n')
        .map((l) => l.split('=')),
    );
    const clave = createECDH('prime256v1');
    clave.setPrivateKey(Buffer.from(campos.VAPID_PRIVATE_KEY ?? '', 'base64url'));
    assert.equal(clave.getPublicKey('base64url'), campos.VAPID_PUBLIC_KEY);
    await assert.rejects(crearArchivoVapid(base), { code: 'EEXIST' });
    assert.equal(await readFile(archivo, 'utf8'), contenido);
  } finally {
    const relativo = path.relative(tmp, path.resolve(base));
    assert.ok(relativo && !relativo.startsWith('..') && !path.isAbsolute(relativo));
    await rm(base, { recursive: true, force: true });
  }
});
