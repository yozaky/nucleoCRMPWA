import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('la CSP de Caddy autoriza exactamente el script inicial de tema', async () => {
  const html = await readFile(new URL('../apps/app/src/index.html', import.meta.url), 'utf8');
  const script = html.match(/<script id="nu-tema-inicial">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  const hash = createHash('sha256').update(script).digest('base64');
  const caddy = await readFile(new URL('../infra/Caddyfile', import.meta.url), 'utf8');
  const politica = caddy.match(/script-src ([^;]+);/)?.[1];
  assert.ok(politica);
  assert.ok(
    politica?.includes(`'sha256-${hash}'`),
    'Actualiza el hash de tema en infra/Caddyfile después de editar el script.',
  );
  assert.ok(!politica.includes("'unsafe-inline'"));
});
