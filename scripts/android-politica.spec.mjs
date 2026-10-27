import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
const base = new URL('../apps/app/android/app/src/main/', import.meta.url);
/** @param {string} xml */
function excluyePrivados(xml) {
  for (const dominio of [
    'root',
    'file',
    'database',
    'sharedpref',
    'external',
    'device_root',
    'device_file',
    'device_database',
    'device_sharedpref',
  ])
    assert.match(xml, new RegExp(`<exclude\\s+domain="${dominio}"\\s+path="\\."\\s*/>`));
  assert.doesNotMatch(xml, /<include\b/);
}
test('la política fuente excluye datos privados de nube y transferencia, incluido el almacén seguro', async () => {
  const manifest = await readFile(new URL('AndroidManifest.xml', base), 'utf8');
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  const legado = await readFile(new URL('res/xml/backup_rules.xml', base), 'utf8');
  excluyePrivados(legado);
  const moderno = await readFile(new URL('res/xml/data_extraction_rules.xml', base), 'utf8');
  for (const modo of ['cloud-backup', 'device-transfer']) {
    const contenido = moderno.match(new RegExp(`<${modo}>([\\s\\S]*?)</${modo}>`))?.[1];
    assert.ok(contenido);
    excluyePrivados(contenido);
    assert.throws(() =>
      excluyePrivados(contenido.replace(/<exclude domain="sharedpref"[^>]+\/>/, '')),
    );
  }
});
test('FileProvider solo comparte el directorio de PDF y no se declaran permisos invasivos', async () => {
  const rutas = await readFile(new URL('res/xml/file_paths.xml', base), 'utf8');
  assert.match(rutas, /<cache-path name="pdf_nucleo" path="nucleo-pdf\/"\s*\/>/);
  assert.equal((rutas.match(/<[^/!?][\w-]+-path\b/g) ?? []).length, 1);
  const manifest = await readFile(new URL('AndroidManifest.xml', base), 'utf8');
  assert.doesNotMatch(
    manifest,
    /android.permission.(?:CAMERA|READ_CONTACTS|WRITE_CONTACTS|ACCESS_FINE_LOCATION|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE)/,
  );
  assert.match(manifest, /android:exported="false"[\s\S]*?android:grantUriPermissions="true"/);
});
