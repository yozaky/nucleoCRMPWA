import { it, expect } from 'vitest';
import { accesoDatosRespuestaSchema } from '../esquemas/acceso-datos.js';
import { plantillaDatosClientePdf } from './datos-cliente.js';
const id = '019c0e63-0000-7000-8000-000000000001';
const entrada = () =>
  accesoDatosRespuestaSchema.parse({
    formato: 1,
    generado_en: '2026-10-27T12:00:00Z',
    solicitud_id: id,
    empresa: 'Negocio sintético',
    zona_horaria: 'America/Mexico_City',
    periodo: { fecha_desde: null, fecha_hasta: null },
    cliente: {
      id,
      tipo: 'persona',
      nombre: 'Titular sintético',
      razon_social: null,
      rfc: null,
      regimen_fiscal: null,
      cp_fiscal: null,
      correo: null,
      telefono: null,
      whatsapp: null,
      dias_credito: 0,
      limite_credito: null,
      saldo: '-0.01',
      acepta_contacto: false,
      aviso_entregado_en: null,
      bloqueado_en: null,
      anonimizado_en: null,
    },
    direcciones: [],
    documentos: [],
    pagos: [],
    consentimientos: [],
    entregas: [],
    exclusiones: ['Adjuntos pendientes de revisión manual.'],
  });
it('conserva moneda exacta, alcance y salida clara sin identificadores internos', () => {
  const d = plantillaDatosClientePdf(entrada()),
    s = JSON.stringify(d);
  expect(s).toContain('-$0.01');
  expect(s).toContain('revisión manual');
  expect(s).not.toContain(id);
  expect(d.pageSize).toBe('A4');
  expect(d.defaultStyle?.color).toBe('#1C1B19');
});
it('no acepta campos fuera de la proyección autorizada', () => {
  const d = entrada();
  expect(() =>
    plantillaDatosClientePdf({
      ...d,
      cliente: { ...d.cliente, password_hash: 'No exportable' },
    } as typeof d),
  ).toThrow();
});
it('la revocación conserva fecha de registro y retiro sin imprimir un aviso técnico largo', () => {
  const d = entrada();
  d.consentimientos = [
    {
      id,
      version: 2,
      finalidad: 'comunicaciones',
      otorgado: true,
      aviso_version_id: id,
      aviso_version: 'negocio-' + id + '-3',
      medio: 'verbal',
      otorgado_en: '2026-10-23T12:00:00Z',
      revocado_en: '2026-10-25T12:00:00Z',
    },
  ];
  const s = JSON.stringify(plantillaDatosClientePdf(d));
  expect(s).toContain('Revocado');
  expect(s).toContain('Retiro:');
  expect(s).toContain('Edición 3');
  expect(s).not.toContain(id);
});
