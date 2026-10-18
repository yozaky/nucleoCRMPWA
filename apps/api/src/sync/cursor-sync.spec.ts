import { ConfigService } from '@nestjs/config';
import { crearId } from 'shared';
import { validarEntorno, type EntornoApi } from '../config/entorno.js';
import { CursoresSync, contextoSync, type CursorSync } from './cursor-sync.js';

const entorno = () =>
  new ConfigService<EntornoApi, true>(validarEntorno({ JWT_ACCESS_SECRET: 'ab'.repeat(32) }));
const datos = (): CursorSync => ({
  v: 1,
  tipo: 'pull',
  contexto: contextoSync({ empresa: crearId() }),
  desde: '2026-10-17T00:00:00.123456Z',
  hasta: '2026-10-17T00:05:00.654321Z',
  posicion: { lector: 2, marca: '2026-10-17T00:03:00.123456Z', id: crearId(), leidos: 50 },
});

it('conserva microsegundos y rechaza la alteración del cuerpo o de la firma', () => {
  const servicio = new CursoresSync(entorno());
  const original = datos();
  const cursor = servicio.crear(original);
  expect(servicio.leer(cursor, original.contexto)).toEqual(original);
  const [cuerpo, firma] = cursor.split('.');
  expect(() => servicio.leer(`${cuerpo}a.${firma}`, original.contexto)).toThrow();
  expect(() => servicio.leer(`${cuerpo}.${firma?.slice(0, -1)}!`, original.contexto)).toThrow();
  expect(() => servicio.leer(cursor, contextoSync({ empresa: crearId() }))).toThrow();
});

it('rechaza firmas de otra llave y una representación base64 no canónica', () => {
  const configuracion = entorno();
  const servicio = new CursoresSync(configuracion);
  const original = datos();
  const cursor = servicio.crear(original);
  const [cuerpo, firma] = cursor.split('.');
  if (!firma) throw new Error('La prueba necesita una firma.');
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const ultimo = alfabeto.indexOf(firma.at(-1) ?? '');
  const alterada = firma.slice(0, -1) + alfabeto[ultimo + 1];
  // Los bits de relleno pueden producir el mismo Buffer: exigir codificación canónica.
  expect(Buffer.from(alterada, 'base64url')).toEqual(Buffer.from(firma, 'base64url'));
  expect(() => servicio.leer(`${cuerpo}.${alterada}`, original.contexto)).toThrow();
  configuracion.set('JWT_ACCESS_SECRET', 'cd'.repeat(32));
  expect(() => servicio.leer(cursor, original.contexto)).toThrow();
});

it.each(['', 'sin-firma', 'a.b.c', 'x'.repeat(2049)])(
  'rechaza cursores malformados sin reflejarlos',
  (cursor) => {
    const servicio = new CursoresSync(entorno());
    try {
      servicio.leer(cursor, contextoSync({}));
      throw new Error('El cursor inválido fue admitido.');
    } catch (error) {
      expect(error).toMatchObject({
        detalleConfiable: expect.stringContaining('descarga completa'),
      });
    }
  },
);
