import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { TRAZO_N } from './generar-iconos.mjs';
import { recursosMarcaAndroid, paletaAndroid, svgMarcaAndroid } from './android-marca.mjs';
test('los recursos nativos coinciden con los tokens vigentes y el mismo monograma de la PWA', async () => {
  const tokens = await readFile(
    new URL('../apps/app/src/theme/tokens.css', import.meta.url),
    'utf8',
  );
  const recursos = recursosMarcaAndroid(tokens);
  for (const [nombre, contenido] of Object.entries(recursos)) {
    assert.equal(
      await readFile(
        new URL('../apps/app/android/app/src/main/res/' + nombre, import.meta.url),
        'utf8',
      ),
      contenido,
    );
    assert.equal(contenido.includes('gradient'), false);
  }
  assert.ok(recursos['drawable/nu_aviso.xml']?.includes(TRAZO_N));
  assert.ok(recursos['drawable/nu_aviso.xml']?.includes('#FFFFFFFF'));
  assert.ok(recursos['mipmap-anydpi-v26/nu_icono.xml']?.includes('<adaptive-icon'));
  assert.ok(recursos['mipmap-anydpi-v33/nu_icono.xml']?.includes('<monochrome'));
  for (const oscuro of [false, true]) {
    const p = paletaAndroid(tokens, oscuro),
      svg = svgMarcaAndroid(tokens, oscuro);
    assert.ok(svg.includes(p.primary) && svg.includes(p.bg) && svg.includes(TRAZO_N));
  }
});
test('no genera una paleta inventada si faltan los tokens de marca', () => {
  assert.throws(() => recursosMarcaAndroid(':root {}'), /Falta/);
});
