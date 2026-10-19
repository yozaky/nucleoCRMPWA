import { expect, it } from 'vitest';
import { PreparacionCrm } from './preparacion-crm.js';
function preparar() {
  const documento = document.implementation.createHTMLDocument();
  const base = documento.createElement('base');
  base.href = 'https://ejemplo.invalid/app/';
  documento.head.append(base);
  return { documento, recursos: new PreparacionCrm(documento) };
}
it('prepara una sola vez y espera la carga del módulo y sus dependencias', async () => {
  const { documento, recursos } = preparar();
  const a = recursos.preparar();
  const b = recursos.preparar();
  expect(a).toBe(b);
  const script = documento.querySelector('script');
  expect(script?.type).toBe('module');
  expect(script?.src).toBe('https://ejemplo.invalid/app/nu-crm-ionic.js');
  script?.dispatchEvent(new Event('load'));
  await a;
  expect(recursos.preparar()).toBe(a);
});
it('retira un intento fallido y permite preparar otra vez al reconectar', async () => {
  const { documento, recursos } = preparar();
  const a = recursos.preparar();
  const rechazo = expect(a).rejects.toThrow('No se pudieron preparar');
  documento.querySelector('script')?.dispatchEvent(new Event('error'));
  await rechazo;
  expect(documento.querySelector('script')).toBeNull();
  const b = recursos.preparar();
  expect(b).not.toBe(a);
  documento.querySelector('script')?.dispatchEvent(new Event('load'));
  await b;
});
