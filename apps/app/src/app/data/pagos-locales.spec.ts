import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { DescargasLocales } from './descargas-locales.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { pagoPrueba } from './pago-prueba.js';
import { PagosLocales } from './pagos-locales.js';
import { RepositorioPagos } from './repositorio-pagos.js';
const bases: BaseLocal[] = [],
  dependencias = { ...Dexie.dependencies };
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
  Object.assign(Dexie.dependencies, dependencias);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('pagos-locales-' + crearId(), opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno(),
    s = acceso.sesion()!,
    datos = new DatosSesion(base),
    ambito = await datos.preparar(s.perfil, s.suscripcion);
  const cliente = await new RepositorioClientes(base, ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Papelería sintética',
    ciclo: 'cliente',
  });
  const descargas = new DescargasLocales(base, ambito.contexto),
    pago = pagoPrueba(ambito.contexto, cliente.id);
  await descargas.adoptarPago(pago);
  return {
    base,
    acceso,
    datos,
    ambito,
    cliente,
    pago,
    descargas,
    lector: new PagosLocales(datos, acceso),
  };
}
it('consulta y filtra recibos con nombre autorizado sin HTTP', async () => {
  const p = await preparar();
  expect((await p.lector.cargar(p.pago.id))?.pago.cliente_nombre).toBe('Papelería sintética');
  expect((await p.lector.listar({ q: 'papeleria' })).filas).toHaveLength(1);
  expect((await p.lector.listar({ estado: 'cancelado' })).filas).toEqual([]);
  expect((await p.lector.listar({ fecha_desde: '2026-10-25' })).filas).toEqual([]);
  expect((await p.lector.listar({ cliente_id: crearId() })).filas).toEqual([]);
});
it('consulta una captura propia pendiente sin confundirla con un recibo aplicado', async () => {
  const p = await preparar(),
    f = await new RepositorioPagos(p.base, p.ambito.contexto).registrar({
      cliente_id: p.cliente.id,
      monto: '0.01',
      fecha_pago: '2026-10-26',
      metodo_clave: 'efectivo',
      aplicaciones: [],
    });
  expect(await p.lector.cargar(f.id)).toMatchObject({
    pendiente: true,
    revisar: false,
    pago: { folio_recibo: 'Recibo local' },
  });
  expect((await p.lector.listar({ estado: 'aplicado' })).filas.map((p) => p.id)).not.toContain(
    f.id,
  );
  const op = await p.base.outbox.filter((o) => o.entidad === 'pago').first();
  await p.base.outbox.put({
    ...op!,
    estado: 'error',
    incidencia: { tipo: 'rechazo', code: 'SIN_PERMISO', detail: 'Acceso retirado' },
  });
  expect(await p.lector.cargar(f.id)).toMatchObject({ pendiente: true, revisar: true });
  await p.base.outbox.delete(op!.orden!);
  expect(await p.lector.cargar(f.id)).toBeNull();
});
it('pagina cincuenta y dos recibos sin repeticiones ni pérdidas', async () => {
  const p = await preparar();
  for (let n = 0; n < 51; n++)
    await p.descargas.adoptarPago({
      ...p.pago,
      id: crearId(),
      folio_recibo: 'REC-' + String(n + 2).padStart(6, '0'),
    });
  const a = await p.lector.listar(),
    b = await p.lector.listar({ cursor: a.siguiente_cursor! });
  expect(a.filas).toHaveLength(50);
  expect(b.filas).toHaveLength(2);
  expect(new Set([...a.filas, ...b.filas].map((v) => v.id)).size).toBe(52);
});
it('el retiro del recibo y el bloqueo del cliente dejan de exponer datos', async () => {
  const p = await preparar();
  await p.base
    .entidad('cliente')
    .put({ ...p.cliente, datos: { ...p.cliente.datos, bloqueado_en: new Date().toISOString() } });
  expect(await p.lector.cargar(p.pago.id)).toBeNull();
  await p.base.entidad('cliente').put(p.cliente);
  await p.base.remotos.put({
    empresa_id: p.ambito.contexto.empresa_id,
    entidad: 'pago',
    id: p.pago.id,
    version: 1,
    accion: 'delete',
    datos: null,
  });
  expect((await p.lector.listar()).filas).toEqual([]);
  await p.descargas.adoptarPago(p.pago);
  expect(await p.lector.cargar(p.pago.id)).toBeNull();
});
it('solo muestra los recibos propios y clientes del alcance vigente', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  const perfil = {
    ...s.perfil,
    permisos: s.perfil.permisos.map((v) =>
      ['cobranza.ver', 'clientes.ver'].includes(v.clave)
        ? { ...v, alcance: 'propios' as const }
        : v,
    ),
  };
  p.acceso.confirmar(perfil, s.suscripcion);
  await p.datos.preparar(perfil, s.suscripcion);
  await p.base.entidad('cliente').put(p.cliente);
  await p.descargas.adoptarPago(p.pago);
  const lector = new PagosLocales(p.datos, p.acceso);
  expect((await lector.listar()).filas).toHaveLength(1);
  await p.descargas.adoptarPago({ ...p.pago, id: crearId(), creado_por: null });
  expect((await lector.listar()).filas).toHaveLength(1);
  await p.base
    .entidad('cliente')
    .put({ ...p.cliente, datos: { ...p.cliente.datos, responsable_id: null } });
  expect((await lector.listar()).filas).toEqual([]);
});
it('cambiar identidad invalida el lector y rechaza copias de otra empresa', async () => {
  const p = await preparar();
  await expect(p.descargas.adoptarPago({ ...p.pago, empresa_id: crearId() })).rejects.toThrow();
  p.acceso.limpiar();
  await expect(p.lector.cargar(p.pago.id)).rejects.toThrow();
});
it('la observación propaga una cancelación oficial sin adelantar el cursor', async () => {
  const p = await preparar();
  let estado = '';
  const errores: unknown[] = [];
  const cerrar = p.lector.observar(
    p.pago.id,
    (d) => (estado = d?.pago.estado ?? ''),
    (e) => errores.push(e),
  );
  try {
    await vi.waitFor(() => expect(estado).toBe('aplicado'));
    await p.descargas.adoptarPago({
      ...p.pago,
      version: 2,
      estado: 'cancelado',
      sin_aplicar: '0.00',
      cancelado_en: new Date().toISOString(),
      motivo_cancelacion: 'Cancelación sintética',
    });
    await vi.waitFor(() => expect(estado).toBe('cancelado'));
    expect(errores).toEqual([]);
    expect(await p.base.meta.get('sync:cursor')).toBeUndefined();
  } finally {
    cerrar();
  }
});
it('los derechos locales restaurados permiten consultar y el modo exportación lo impide', async () => {
  const p = await preparar(),
    lectura = await p.datos.restaurarLectura();
  expect(lectura).not.toBeNull();
  p.acceso.confirmarLocal(lectura!);
  const local = new PagosLocales(p.datos, p.acceso);
  expect((await local.listar()).filas).toHaveLength(1);
  p.acceso.confirmarLocal({ ...lectura!, modo: 'exportacion' });
  await expect(local.listar()).rejects.toThrow();
});
