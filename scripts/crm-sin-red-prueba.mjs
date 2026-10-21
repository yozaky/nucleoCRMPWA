import { expect } from '@playwright/test';
/** @param {import('@playwright/test').Page} pagina */
export async function esperarColaCrm(pagina) {
  await expect
    .poll(
      () =>
        pagina.evaluate(
          () =>
            new Promise((resolve) => {
              const a = globalThis.indexedDB.open('nu-datos');
              a.onerror = () => resolve(false);
              a.onsuccess = () => {
                const b = a.result;
                const t = b.transaction('outbox');
                const c = t.objectStore('outbox').count();
                t.oncomplete = () => {
                  b.close();
                  resolve(c.result === 0);
                };
                t.onabort = () => {
                  b.close();
                  resolve(false);
                };
              };
            }),
        ),
      { timeout: 30000 },
    )
    .toBe(true);
}
