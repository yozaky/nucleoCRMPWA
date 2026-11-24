import { crearId, type Tarea } from 'shared';
import { expect, it } from 'vitest';
import { cargarAgenda, desplazarDias, desplazarMes, semanaDesdeLunes } from './agenda-tareas.js';

it('lee más de 50 tareas, respeta el día del negocio y conserva las pendientes de envío', async () => {
  const vence = '2028-03-01T02:00:00.000Z';
  const ejemplo: Tarea = {
    id: crearId(),
    empresa_id: crearId(),
    titulo: 'Seguimiento sintético',
    descripcion: null,
    asignada_a: null,
    cliente_id: null,
    oportunidad_id: null,
    vence_en: vence,
    recordar_en: null,
    prioridad: 'media',
    estado: 'pendiente',
    completada_en: null,
    origen_tipo: 'manual',
    origen_id: null,
    creado_en: vence,
    actualizado_en: vence,
    creado_por: null,
    actualizado_por: null,
    eliminado_en: null,
    version: 1,
  };
  const filas = Array.from({ length: 50 }, () => ({ ...ejemplo, id: crearId() }));
  const otra = { ...ejemplo, id: crearId() };
  const sinFecha = { ...ejemplo, vence_en: null };
  const cursores: (string | null)[] = [];
  const ultimo = filas[49]!.id;
  const resultado = await cargarAgenda((cursor) => {
    cursores.push(cursor);
    return Promise.resolve(
      cursor
        ? { disponible: true, filas: [otra, sinFecha], siguiente: null, pendientes: [otra.id] }
        : { disponible: true, filas, siguiente: ultimo, pendientes: [] },
    );
  }, 'America/Mexico_City');
  expect(cursores).toEqual([null, ultimo]);
  expect(resultado?.porDia.get('2028-02-29')).toHaveLength(51);
  expect(resultado?.porDia.get('2028-02-29')?.at(-1)).toEqual({ tarea: otra, sinEnviar: true });
  expect(resultado?.sinFecha).toEqual([{ tarea: sinFecha, sinEnviar: false }]);
});

it('distingue una copia no descargada de una agenda sin tareas', async () => {
  const vacia = { filas: [], siguiente: null, pendientes: [] };
  expect(
    await cargarAgenda(() => Promise.resolve({ ...vacia, disponible: false }), 'UTC'),
  ).toBeNull();
  expect(await cargarAgenda(() => Promise.resolve({ ...vacia, disponible: true }), 'UTC')).toEqual({
    zona: 'UTC',
    porDia: new Map(),
    sinFecha: [],
  });
  await expect(
    cargarAgenda(
      () => Promise.resolve({ ...vacia, disponible: true, siguiente: 'cursor repetido' }),
      'UTC',
    ),
  ).rejects.toThrow('recorrer la agenda');
});

it('maneja cambios de mes y año y conserva el día cuando cabe', () => {
  expect(desplazarMes('2028-01-31', 1)).toBe('2028-02-29');
  expect(desplazarMes('2029-03-31', -1)).toBe('2029-02-28');
  expect(desplazarMes('2026-12-24', 1)).toBe('2027-01-24');
  expect(desplazarDias('2028-02-28', 2)).toBe('2028-03-01');
  expect(desplazarDias('2027-01-01', -1)).toBe('2026-12-31');
  expect(semanaDesdeLunes('2026-11-23')).toBe(0);
  expect(semanaDesdeLunes('2026-11-29')).toBe(6);
});
