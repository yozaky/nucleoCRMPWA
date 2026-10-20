import { expect, it } from 'vitest';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { camposImportacion, sugerirMapeo } from './mapeo-importacion.js';
it('sugiere nombres canónicos o etiquetas con acentos sin asignar dos veces un destino', () => {
  const r = sugerirMapeo(
    ['Nombre', 'NOMBRE', 'Precio de venta', 'Código de barras', 'No mapeada'],
    ['nombre', 'precio_venta', 'codigo_barras'],
  );
  expect(r).toEqual({
    Nombre: 'nombre',
    NOMBRE: '',
    'Precio de venta': 'precio_venta',
    'Código de barras': 'codigo_barras',
    'No mapeada': '',
  });
});
it('oculta campos fiscales y costo sin derechos aun al sugerir columnas del archivo', () => {
  const a = crearAccesoDiseno();
  const s = a.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  a.confirmar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((p) => p.clave !== 'costos.ver') },
    { ...s.suscripcion, capacidades: s.suscripcion.capacidades.filter((c) => c !== 'datos_cfdi') },
  );
  expect(camposImportacion('clientes', a)).not.toContain('rfc');
  const campos = camposImportacion('productos', a);
  expect(campos).not.toContain('costo');
  expect(campos).not.toContain('clave_prod_serv_sat');
  expect(sugerirMapeo(['Costo', 'Nombre'], campos)).toEqual({ Costo: '', Nombre: 'nombre' });
});
