import { origen } from './auth-fixture.mjs';
export const pdfSintetico = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);
/** @param {string} token @param {string} cliente_id @param {Buffer} contenido @param {string} nombre @param {string} mime */
export function subirComprobante(
  token,
  cliente_id,
  contenido = pdfSintetico,
  nombre = 'sintetico.pdf',
  mime = 'application/pdf',
) {
  const body = new FormData();
  body.set('cliente_id', cliente_id);
  body.set('comprobante', new Blob([new Uint8Array(contenido)], { type: mime }), nombre);
  return fetch(origen.replace(/\/auth$/, '') + '/pagos/comprobantes', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body,
  });
}
