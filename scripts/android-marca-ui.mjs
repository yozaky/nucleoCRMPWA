import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { paletaAndroid, svgMarcaAndroid } from './android-marca.mjs';
import { grupoMonogramaSvg } from './generar-iconos.mjs';
const raiz = fileURLToPath(new URL('../', import.meta.url));
const tokens = await readFile(path.join(raiz, 'apps/app/src/theme/tokens.css'), 'utf8');
const destino = path.join(raiz, 'docs/capturas/T8.3p2');
await mkdir(destino, { recursive: true });
const navegador = await chromium.launch({ headless: true, channel: 'msedge' });
try {
  for (const oscuro of [false, true]) {
    const p = paletaAndroid(tokens, oscuro),
      svg = svgMarcaAndroid(tokens, oscuro);
    const inicio = svg.replace(' transform="translate(4.48 4.48) scale(.72)"', '');
    for (const [width, height] of [
      [375, 812],
      [768, 1024],
      [1280, 800],
    ]) {
      assert.ok(width && height);
      const contexto = await navegador.newContext({
        viewport: { width, height },
        reducedMotion: 'reduce',
      });
      const pagina = await contexto.newPage();
      try {
        await pagina.setContent(`<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><title>Recursos Android de Núcleo</title><style>
          * { box-sizing:border-box } body { margin:0; font:16px/1.45 system-ui,sans-serif; background:${p.bg}; color:${p.primary} }
          main { max-width:760px; padding:24px } h1 { font-size:24px; margin:0 0 16px; font-weight:600 } h2 {font-size:18px; margin:16px 0 8px; font-weight:600}
          p {margin:0 0 16px} svg {display:block;width:96px;height:96px} .inicio {height:160px; border:1px solid currentColor; display:flex;align-items:center;justify-content:center}
          .aviso {background:#1c1b19; padding:8px;width:40px} .aviso svg {width:24px;height:24px} code {font-size:14px}
          @media(max-width:575px){main{padding:16px}}
        </style></head><body><main><h1>Recursos Android de Núcleo</h1>
          <p>Previsualización de recursos vectoriales. No es una captura de Android en ejecución.</p>
          <p>Fondo <code>${p.bg}</code>. Marca <code>${p.primary}</code>.</p>
          <h2>Icono de aplicación</h2><div role="img" aria-label="Monograma N, con espacio para la máscara del sistema">${svg}</div>
          <h2>Arranque</h2><div class="inicio" role="img" aria-label="Arranque con monograma N sobre fondo liso">${inicio}</div>
          <h2>Aviso del sistema</h2><div class="aviso" role="img" aria-label="Monograma N blanco sin fondo para notificaciones"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${grupoMonogramaSvg('#ffffff')}</svg></div>
        </main></body></html>`);
        const analisis = await new AxeBuilder({ page: pagina }).analyze();
        assert.deepEqual(
          analisis.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => v.id),
          [],
        );
        assert.equal(
          await pagina.evaluate(
            () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
          ),
          false,
        );
        await pagina.screenshot({
          path: path.join(destino, `${oscuro ? 'oscuro' : 'claro'}-${width}x${height}.png`),
          animations: 'disabled',
        });
      } finally {
        await contexto.close();
      }
    }
  }
  console.log(
    'Seis previsualizaciones de marca nativa generadas, sin desbordamiento ni incidencias graves de axe.',
  );
} finally {
  await navegador.close();
}
