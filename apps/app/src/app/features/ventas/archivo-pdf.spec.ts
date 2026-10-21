import { expect, it } from 'vitest';
import { validarPdf, nombrePdf } from './archivo-pdf.js';
it('rechaza JSON disfrazado, PDF truncado, archivos vacíos y más de ocho MB', async () => {
  for (const b of [
    new Blob(['{}'], { type: 'application/json' }),
    new Blob(['%PDF-1.7 incompleto'], { type: 'application/pdf' }),
    new Blob([], { type: 'application/pdf' }),
    new Blob([new Uint8Array(8 * 1024 * 1024 + 1)], { type: 'application/pdf' }),
  ])
    await expect(validarPdf(b)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
});
it('admite un PDF completo y sanea el nombre de descarga', async () => {
  const b = new Blob(['%PDF-1.7\ncontenido\n%%EOF\n'], { type: 'application/pdf' });
  await expect(validarPdf(b)).resolves.toBe(b);
  expect(nombrePdf('../COT-42\r\n')).toBe('___COT-42.pdf');
});
