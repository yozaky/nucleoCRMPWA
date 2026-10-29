import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ESQUEMAS_ENTIDAD } from './index.js';

const modelo = readFileSync(new URL('../../../../docs/MODELO_DATOS.md', import.meta.url), 'utf8');
const tablas = [...modelo.matchAll(/^([a-z_]+) \((E|G|EN|T)(?:;[^)]*)?\) - /gm)];
// Las credenciales internas y registros operativos privados no son entidades públicas ni datos sincronizables.
const internas = new Set([
  'auth_token',
  'acceso_membresia',
  'acceso_aviso_publico',
  'aviso_negocio',
  'conservacion_cliente',
  'entrega_aviso',
  'evento_arco',
]);
const soloAgregado = new Set([
  'movimiento_inventario',
  'bitacora_auditoria',
  'operacion_sync',
  'actividad',
  'pago_aplicacion',
]);

describe('cobertura del modelo público', () => {
  it('mantiene un contrato por cada entidad del modelo documentado', () => {
    expect(Object.keys(ESQUEMAS_ENTIDAD).sort()).toEqual(
      tablas
        .map((tabla) => tabla[1])
        .filter((tabla) => !internas.has(tabla ?? ''))
        .sort(),
    );
    for (const tabla of internas) expect(ESQUEMAS_ENTIDAD).not.toHaveProperty(tabla);
  });

  it('conserva aislamiento y concurrencia en tablas de negocio, sin borrado en libros mayores', () => {
    for (const [nombre, esquema] of Object.entries(ESQUEMAS_ENTIDAD)) {
      const tabla = tablas.find((fila) => fila[1] === nombre);
      if (tabla?.[2] !== 'E') continue;
      const campos = Object.keys(esquema.shape);
      for (const campo of [
        'empresa_id',
        'version',
        'creado_en',
        'actualizado_en',
        'creado_por',
        'actualizado_por',
      ]) {
        expect(campos, `${nombre}.${campo}`).toContain(campo);
      }
      expect(campos.includes('eliminado_en'), nombre).toBe(!soloAgregado.has(nombre));
    }
  });

  it('excluye credenciales y rutas internas en todos los contratos públicos', () => {
    const secretos = [
      'password_hash',
      'token_hash',
      'refresh_hash',
      'secreto_cifrado',
      'endpoint_o_token',
      'claves',
      'ruta_storage',
    ];
    for (const [nombre, esquema] of Object.entries(ESQUEMAS_ENTIDAD)) {
      for (const secreto of secretos)
        expect(Object.keys(esquema.shape), `${nombre}.${secreto}`).not.toContain(secreto);
    }
  });
});
