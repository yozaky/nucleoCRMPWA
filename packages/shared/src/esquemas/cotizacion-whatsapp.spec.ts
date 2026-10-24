import { expect, it } from 'vitest';
import { cotizacionWhatsappSchema } from './cotizaciones.js';
it('solo permite enlace propio y texto en el estado disponible', () => {
  const enlace = {
    estado: 'disponible',
    enlace_whatsapp: 'https://wa.me/525500000001?text=Cotizacion',
    texto: 'Cotización sintética.',
  };
  expect(cotizacionWhatsappSchema.safeParse(enlace).success).toBe(true);
  expect(
    cotizacionWhatsappSchema.safeParse({ ...enlace, enlace_whatsapp: 'https://ejemplo.invalid/' })
      .success,
  ).toBe(false);
  expect(
    cotizacionWhatsappSchema.safeParse({ ...enlace, correo: 'privado@ejemplo.invalid' }).success,
  ).toBe(false);
});
it.each(['sin_consentimiento', 'sin_numero', 'numero_invalido'])(
  'el estado %s no entrega teléfono ni enlace',
  (estado) => {
    expect(cotizacionWhatsappSchema.safeParse({ estado }).success).toBe(true);
    expect(
      cotizacionWhatsappSchema.safeParse({ estado, enlace_whatsapp: 'https://wa.me/525500000001' })
        .success,
    ).toBe(false);
  },
);
