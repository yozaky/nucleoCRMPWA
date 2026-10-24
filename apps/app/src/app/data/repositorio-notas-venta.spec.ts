import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, almacenSchema } from 'shared';
import { ColaSync } from './cola-sync.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioNotasVenta } from './repositorio-notas-venta.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  const base = new BaseLocal('notas-venta-' + crearId(), opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno(),
    s = acceso.sesion()!;
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(s.perfil, s.suscripcion);
  const cliente = await new RepositorioClientes(base, ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const entrada = {
    cliente_id: cliente.id,
    condicion_pago: 'contado',
    fecha_emision: '2026-10-21',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.500',
        precio_unitario: '10.01',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  };
  return {
    base,
    opciones,
    acceso,
    datos,
    ambito,
    cliente,
    entrada,
    repo: new RepositorioNotasVenta(base, ambito.contexto),
  };
}
it('guarda captura, folio local y operación completos en una transacción', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  expect(fila.datos.folio).toBe('Borrador local');
  expect(fila.datos.total).toBe('17.42');
  expect(fila.estado_sync).toBe('pendiente');
  expect(fila.version_servidor).toBeNull();
  const op = await p.base.outbox.filter((o) => o.entidad === 'nota_venta').first();
  expect(op?.entidad_id).toBe(fila.id);
  expect(op?.referencias).toEqual([{ entidad: 'cliente', id: p.cliente.id }]);
  expect(op?.base_version).toBeNull();
  expect(op?.vista_nota_venta?.cliente_nombre).toBe('Cliente sintético');
  expect(
    (await p.base.entidad('nota_venta').get([p.ambito.contexto.empresa_id, fila.id]))?.datos,
  ).toEqual(fila.datos);
});
it('un fallo de la cola revierte también la captura y no toca al cliente', async () => {
  const p = await preparar();
  vi.spyOn(p.base.outbox, 'add').mockImplementation(() => {
    throw new Error('Fallo sintético de escritura.');
  });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow('Fallo sintético');
  expect(await p.base.entidad('nota_venta').count()).toBe(0);
  expect(await p.base.entidad('cliente').count()).toBe(1);
});
it('rechaza cliente bloqueado, retirado o de otra empresa', async () => {
  const p = await preparar();
  await expect(p.repo.crear({ ...p.entrada, cliente_id: crearId() })).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  await p.base
    .entidad('cliente')
    .put({ ...p.cliente, datos: { ...p.cliente.datos, bloqueado_en: new Date().toISOString() } });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow(ErrorEscrituraLocal);
  expect(await p.base.entidad('nota_venta').count()).toBe(0);
});
it('permisos, capacidad y modo de consulta persistidos bloquean altas sin red', async () => {
  for (const caso of ['permiso', 'capacidad', 'lectura']) {
    const p = await preparar();
    const s = p.acceso.sesion()!;
    await p.datos.preparar(
      {
        ...s.perfil,
        permisos:
          caso === 'permiso'
            ? s.perfil.permisos.filter((p) => p.clave !== 'ventas.emitir')
            : s.perfil.permisos,
      },
      {
        ...s.suscripcion,
        capacidades:
          caso === 'capacidad'
            ? s.suscripcion.capacidades.filter((c) => c !== 'ventas')
            : s.suscripcion.capacidades,
        modo: caso === 'lectura' ? 'lectura' : 'escritura',
      },
    );
    await p.base.entidad('cliente').put(p.cliente);
    await expect(p.repo.crear(p.entrada)).rejects.toThrow();
    expect(await p.base.entidad('nota_venta').count()).toBe(0);
  }
});
it('una sesión sustituida no puede escribir en la base anterior', async () => {
  const p = await preparar();
  await p.base.limpiar(p.ambito.contexto);
  await p.base.iniciar({ ...p.ambito.contexto, usuario_id: crearId() });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow();
  expect(await p.base.entidad('nota_venta').count()).toBe(0);
});
it('no acepta identidad, folio ni totales elegidos dentro de la captura', async () => {
  const p = await preparar();
  for (const campos of [{ empresa_id: crearId() }, { folio: 'NV-000001' }, { total: '0.01' }])
    await expect(p.repo.crear({ ...p.entrada, ...campos })).rejects.toThrow();
  expect(await p.base.entidad('nota_venta').count()).toBe(0);
});

it('la captura y su operación sobreviven al cierre y reapertura de IndexedDB', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  const nombre = p.base.name;
  p.base.close();
  bases.splice(bases.indexOf(p.base), 1);
  const nueva = new BaseLocal(nombre, p.opciones);
  bases.push(nueva);
  await nueva.iniciar(p.ambito.contexto);
  expect(
    (await nueva.entidad('nota_venta').get([p.ambito.contexto.empresa_id, fila.id]))?.datos,
  ).toEqual(fila.datos);
  expect(
    await nueva.outbox
      .filter((o) => o.entidad === 'nota_venta' && o.entidad_id === fila.id)
      .count(),
  ).toBe(1);
});
it('el vendedor solo usa su cliente y no asigna la nota a otra persona', async () => {
  const p = await preparar();
  const s = p.acceso.sesion()!;
  await p.datos.preparar(
    {
      ...s.perfil,
      membresia: { ...s.perfil.membresia, rol: 'vendedor', alcance_datos: 'propios' },
      permisos: s.perfil.permisos.map((x) => ({ ...x, alcance: 'propios' })),
    },
    s.suscripcion,
  );
  await p.base
    .entidad('cliente')
    .put({ ...p.cliente, datos: { ...p.cliente.datos, responsable_id: crearId() } });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow(ErrorEscrituraLocal);
  await p.base.entidad('cliente').put(p.cliente);
  await expect(p.repo.crear({ ...p.entrada, vendedor_id: crearId() })).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  expect((await p.repo.crear(p.entrada)).datos.vendedor_id).toBe(p.ambito.contexto.membresia_id);
});

it('caja puede capturar con la referencia mínima de cliente sin recuperar su ficha privada', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  await p.datos.preparar(
    { ...s.perfil, membresia: { ...s.perfil.membresia, rol: 'caja_almacen' } },
    s.suscripcion,
  );
  const minima = {
    id: p.cliente.id,
    nombre: 'Cliente sintético',
    telefono: null,
    saldo_cache: '0.00',
  };
  await p.base.entidad('cliente').put({ ...p.cliente, datos: minima });
  const fila = await p.repo.crear(p.entrada);
  expect(fila.datos.cliente_nombre).toBe('Cliente sintético');
  expect(fila.datos.saldo).toBe('0.00');
  expect(
    await p.base.entidad('cliente').get([p.ambito.contexto.empresa_id, p.cliente.id]),
  ).toMatchObject({ datos: minima });
});

it('una ficha mínima no concede al vendedor acceso a clientes sin responsable comprobable', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  await p.datos.preparar(
    {
      ...s.perfil,
      membresia: { ...s.perfil.membresia, rol: 'vendedor', alcance_datos: 'propios' },
      permisos: s.perfil.permisos.map((permiso) => ({ ...permiso, alcance: 'propios' })),
    },
    s.suscripcion,
  );
  await p.base.entidad('cliente').put({
    ...p.cliente,
    datos: { id: p.cliente.id, nombre: 'Cliente sintético', telefono: null, saldo_cache: '0.00' },
  });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow(ErrorEscrituraLocal);
});

it('el almacén debe estar disponible, activo y pertenecer a la misma empresa', async () => {
  const p = await preparar(),
    id = crearId();
  const entrada = { ...p.entrada, almacen_id: id };
  await expect(p.repo.crear(entrada)).rejects.toThrow(ErrorEscrituraLocal);
  const datos = almacenSchema.parse({
    id,
    empresa_id: p.ambito.contexto.empresa_id,
    creado_en: '2026-10-23T12:00:00Z',
    actualizado_en: '2026-10-23T12:00:00Z',
    eliminado_en: null,
    creado_por: null,
    actualizado_por: null,
    version: 1,
    nombre: 'Almacén sintético',
    es_principal: true,
    activo: true,
  });
  const fila = {
    empresa_id: datos.empresa_id,
    id,
    datos,
    version_servidor: 1,
    revision_local: 1,
    estado_sync: 'sincronizado' as const,
    eliminado_en: null,
  };
  for (const cambio of [{ activo: false }, { empresa_id: crearId() }]) {
    await p.base.entidad('almacen').put({ ...fila, datos: { ...datos, ...cambio } });
    await expect(p.repo.crear(entrada)).rejects.toThrow(ErrorEscrituraLocal);
  }
  await p.base.entidad('almacen').put(fila);
  expect((await p.repo.crear(entrada)).datos.almacen_id).toBe(id);
  await p.base.remotos.put({
    empresa_id: datos.empresa_id,
    entidad: 'almacen',
    id,
    version: 2,
    accion: 'delete',
    datos: null,
  });
  await expect(p.repo.crear(entrada)).rejects.toThrow(ErrorEscrituraLocal);
});

it('la nota espera al cliente pendiente y el envío no contiene metadatos locales', async () => {
  const p = await preparar(),
    fila = await p.repo.crear(p.entrada),
    cola = new ColaSync(p.base, p.ambito.contexto);
  const primero = await cola.preparar();
  expect(primero?.operaciones).toHaveLength(1);
  const cliente = primero?.operaciones[0];
  if (!primero || !cliente) throw new Error('Falta el cliente de la prueba.');
  expect(cliente.entidad).toBe('cliente');
  await cola.confirmar(primero, {
    resultados: [
      {
        op_id: cliente.op_id,
        entidad: 'cliente',
        entidad_id: p.cliente.id,
        estado: 'ok',
        version: 1,
        datos: p.cliente.datos,
      },
    ],
  });
  const envio = await cola.preparar();
  expect(envio?.operaciones[0]?.entidad_id).toBe(fila.id);
  expect(envio?.operaciones[0]?.tipo).toBe('nota_venta.crear');
  expect(envio?.operaciones[0]).not.toHaveProperty('vista_nota_venta');
  expect(envio?.operaciones[0]?.datos).toMatchObject({ captura: { cliente_id: p.cliente.id } });
});
