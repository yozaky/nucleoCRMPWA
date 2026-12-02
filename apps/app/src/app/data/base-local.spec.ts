import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { ENTIDADES_SYNC, crearId } from 'shared';
import {
  BaseLocal,
  ErrorContextoLocal,
  ESQUEMA_LOCAL_V1,
  ESQUEMA_LOCAL_V2,
  ESQUEMA_LOCAL_V3,
  solicitarPersistencia,
} from './base-local.js';
import type { MetaLocal } from './modelos-locales.js';

const abiertas: Dexie[] = [];
afterEach(async () => {
  for (const base of abiertas.splice(0)) await base.delete();
});
function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  const base = new BaseLocal('prueba-local', opciones);
  abiertas.push(base);
  const identidad = { usuario_id: crearId(), empresa_id: crearId(), membresia_id: crearId() };
  return { base, identidad, opciones };
}

it('crea las entidades de sync, la cola, los metadatos y el corte de Cobros', async () => {
  const { base, identidad } = preparar();
  await base.iniciar(identidad);
  expect(base.verno).toBe(3);
  expect(base.tables.map((tabla) => tabla.name).sort()).toEqual(
    [...ENTIDADES_SYNC, 'outbox', 'meta', 'remotos', 'cobranza'].sort(),
  );
  expect(base.entidad('cliente').schema.primKey.keyPath).toEqual(['empresa_id', 'id']);
  expect(base.outbox.schema.primKey.auto).toBe(true);
});

it('conserva contexto y metadatos tras cerrar/reabrir sin duplicarlos', async () => {
  const { base, identidad, opciones } = preparar();
  const contexto = await base.iniciar(identidad);
  await base.meta.put({ clave: 'cursor', valor: 'cursor-sintetico' });
  base.close();
  const reabierta = new BaseLocal(base.name, opciones);
  abiertas.push(reabierta);
  expect(await reabierta.iniciar(identidad)).toEqual(contexto);
  expect(await reabierta.meta.get('cursor')).toEqual({
    clave: 'cursor',
    valor: 'cursor-sintetico',
  });
});

it('rechaza otra empresa, cuenta o membresía sin borrar el contexto vigente', async () => {
  const { base, identidad } = preparar();
  const contexto = await base.iniciar(identidad);
  for (const campo of ['usuario_id', 'empresa_id', 'membresia_id'] as const) {
    await expect(base.iniciar({ ...identidad, [campo]: crearId() })).rejects.toBeInstanceOf(
      ErrorContextoLocal,
    );
  }
  await base.comprobarContexto(contexto);
});

it('limpia todas las tablas de forma atómica e invalida referencias de la sesión anterior', async () => {
  const { base, identidad } = preparar();
  const contexto = await base.iniciar(identidad);
  await base.meta.put({ clave: 'cursor', valor: 'anterior' });
  await expect(base.limpiar({ ...contexto, epoca: crearId() })).rejects.toBeInstanceOf(
    ErrorContextoLocal,
  );
  expect(await base.meta.count()).toBe(2);
  await base.limpiar(contexto);
  for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
  const siguiente = await base.iniciar(identidad);
  expect(siguiente.epoca).not.toBe(contexto.epoca);
  await expect(base.comprobarContexto(contexto)).rejects.toBeInstanceOf(ErrorContextoLocal);
});

it('permite una migración posterior sin perder datos ni reiniciar la cola', async () => {
  const { base, identidad, opciones } = preparar();
  const contexto = await base.iniciar(identidad);
  await base.meta.put({ clave: 'cursor', valor: 'conservar' });
  base.close();
  // La evolución siguiente solo existe en esta prueba.
  const futura = new Dexie(base.name, opciones);
  abiertas.push(futura);
  futura.version(1).stores(ESQUEMA_LOCAL_V1);
  futura.version(2).stores(ESQUEMA_LOCAL_V2);
  futura.version(3).stores(ESQUEMA_LOCAL_V3);
  futura
    .version(4)
    .stores({ meta: 'clave, valor' })
    .upgrade(async (tx) => {
      await tx.table<MetaLocal, string>('meta').add({ clave: 'migracion', valor: '2' });
    });
  await futura.open();
  const meta = futura.table<MetaLocal, string>('meta');
  expect((await meta.get('cursor'))?.valor).toBe('conservar');
  expect((await meta.get('contexto'))?.valor).toContain(contexto.epoca);
  expect((await meta.get('migracion'))?.valor).toBe('2');
});

it('no abre una identidad inválida ni solicita persistencia sin soporte', async () => {
  const { base, identidad } = preparar();
  await expect(base.iniciar({ ...identidad, empresa_id: 'otra' })).rejects.toThrow();
  expect(await solicitarPersistencia({ persist: async () => true })).toBe(true);
  expect(await solicitarPersistencia({ persist: async () => false })).toBe(false);
  expect(
    await solicitarPersistencia({
      persist: async () => {
        throw new Error('sin soporte');
      },
    }),
  ).toBe(false);
});
