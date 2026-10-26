import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, almacenSchema, notaVentaCopiaSyncSchema } from 'shared';
import { ColaSync } from './cola-sync.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioNotasVenta } from './repositorio-notas-venta.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { RevisionPendientes } from './revision-pendientes.js';
import { leerSesionGuardada } from './lectura-sesion.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});

it('la emisión queda detrás de la edición, congela el borrador y no modifica saldos', async () => {
  const p = await preparar(),
    inicial = await p.repo.crear(p.entrada);
  const editada = await p.repo.editar(
    inicial.id,
    { ...p.entrada, notas: 'Captura final' },
    inicial.revision_local,
  );
  const emitida = await p.repo.emitir(inicial.id, editada.revision_local);
  expect(emitida.datos).toEqual(editada.datos);
  const ops = await p.base.outbox.filter((o) => o.entidad === 'nota_venta').sortBy('orden');
  expect(ops.map((o) => o.tipo)).toEqual([
    'nota_venta.crear',
    'nota_venta.actualizar',
    'nota_venta.emitir',
  ]);
  expect(ops[2]?.depende_de).toBe(ops[1]?.op_id);
  expect(emitida.datos.saldo).toBe('0.00');
  await expect(p.repo.editar(emitida.id, p.entrada, emitida.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  await expect(p.repo.emitir(emitida.id, emitida.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
});
it('un fallo al guardar la emisión revierte la revisión local y no deja el comando', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  vi.spyOn(p.base.entidad('nota_venta'), 'put').mockImplementation(() => {
    throw Error('Fallo sintético');
  });
  await expect(p.repo.emitir(f.id, f.revision_local)).rejects.toThrow('Fallo sintético');
  expect(await p.base.outbox.filter((o) => o.tipo === 'nota_venta.emitir').count()).toBe(0);
  expect(await p.base.entidad('nota_venta').get([f.empresa_id, f.id])).toEqual(f);
});
it('reintentar emisión transitoria conserva la versión, incluso si pull ya confirmó la emisión', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.repo.emitir(f.id, f.revision_local);
  const op = (await p.base.outbox.filter((o) => o.tipo === 'nota_venta.emitir').first())!;
  const revision = new RevisionPendientes(p.base, p.ambito.contexto);
  await p.base.outbox.put({
    ...op,
    estado: 'error',
    intentos: 4,
    incidencia: { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Respuesta perdida' },
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(true);
  const actual = (await p.base.entidad('nota_venta').get([f.empresa_id, f.id]))!;
  await p.base.entidad('nota_venta').put({
    ...actual,
    datos: {
      ...f.datos,
      estado: 'emitida',
      version: 2,
      emitida_en: '2026-10-26T12:00:00Z',
      fecha_vencimiento: f.datos.fecha_emision,
      saldo: f.datos.total,
    },
  });
  await p.base.outbox.put({
    ...op,
    estado: 'error',
    intentos: 4,
    incidencia: { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Respuesta perdida' },
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(true);
  expect((await p.base.outbox.get(op.orden!))?.base_version).toBe(op.base_version);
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
it('editar encadena capturas completas sin modificar la operación anterior', async () => {
  const p = await preparar();
  const inicial = await p.repo.crear(p.entrada);
  const op1 = await p.base.outbox.filter((o) => o.entidad === 'nota_venta').first();
  const editada = await p.repo.editar(
    inicial.id,
    { ...p.entrada, notas: 'Captura guardada sin red.' },
    inicial.revision_local,
  );
  expect(editada.revision_local).toBe(2);
  expect(editada.datos.notas).toBe('Captura guardada sin red.');
  const operaciones = await p.base.outbox.filter((o) => o.entidad === 'nota_venta').sortBy('orden');
  expect(operaciones).toHaveLength(2);
  expect(operaciones[0]).toEqual(op1);
  expect(operaciones[1]?.depende_de).toBe(op1?.op_id);
  expect(operaciones[1]?.base_version).toBe(1);
});
it('dos ediciones concurrentes con una revisión local producen una sola captura nueva', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  const resultados = await Promise.allSettled(
    ['A', 'B'].map((notas) => p.repo.editar(fila.id, { ...p.entrada, notas }, fila.revision_local)),
  );
  expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(resultados.filter((r) => r.status === 'rejected')).toHaveLength(1);
  expect(await p.base.outbox.filter((o) => o.entidad === 'nota_venta').count()).toBe(2);
});
it('una confirmación atrasada reemplaza el folio y mantiene la captura posterior', async () => {
  const p = await preparar();
  const cola = new ColaSync(p.base, p.ambito.contexto);
  const primero = await cola.preparar();
  if (!primero) throw new Error('Falta la operación del cliente.');
  const cliente = primero.operaciones[0];
  if (!cliente) throw new Error('Falta el cliente.');
  await cola.confirmar(primero, {
    resultados: [
      {
        op_id: cliente.op_id,
        entidad: 'cliente',
        entidad_id: cliente.entidad_id,
        estado: 'ok',
        version: 1,
        datos: p.cliente.datos,
      },
    ],
  });
  const inicial = await p.repo.crear(p.entrada);
  const envio = await cola.preparar();
  if (!envio) throw new Error('Falta el pedido.');
  const alta = envio.operaciones[0];
  if (!alta) throw new Error('Falta el alta.');
  await p.repo.editar(
    inicial.id,
    { ...p.entrada, notas: 'Conservar esta edición.' },
    inicial.revision_local,
  );
  await cola.confirmar(envio, {
    resultados: [
      {
        op_id: alta.op_id,
        entidad: 'nota_venta',
        entidad_id: inicial.id,
        estado: 'ok',
        version: 1,
        datos: { ...inicial.datos, folio: 'NV-000001' },
      },
    ],
  });
  const actual = await p.base.entidad('nota_venta').get([p.ambito.contexto.empresa_id, inicial.id]);
  const copia = notaVentaCopiaSyncSchema.parse(actual?.datos);
  expect(copia.folio).toBe('NV-000001');
  expect(copia.notas).toBe('Conservar esta edición.');
  expect(actual?.estado_sync).toBe('pendiente');
  const siguiente = await cola.preparar();
  expect(siguiente?.operaciones[0]?.tipo).toBe('nota_venta.actualizar');
  expect(siguiente?.operaciones[0]?.base_version).toBe(1);
});
it('un fallo al encolar una edición revierte la propuesta y su revisión', async () => {
  const p = await preparar();
  const inicial = await p.repo.crear(p.entrada);
  vi.spyOn(p.base.outbox, 'add').mockImplementation(() => {
    throw new Error('Fallo sintético al editar.');
  });
  await expect(
    p.repo.editar(
      inicial.id,
      { ...p.entrada, notas: 'No debe guardarse.' },
      inicial.revision_local,
    ),
  ).rejects.toThrow('Fallo sintético');
  expect(
    await p.base.entidad('nota_venta').get([p.ambito.contexto.empresa_id, inicial.id]),
  ).toEqual(inicial);
});
it('una nota emitida y una cola por revisar bloquean nuevas ediciones', async () => {
  const p = await preparar();
  const inicial = await p.repo.crear(p.entrada);
  await p.base.entidad('nota_venta').put({
    ...inicial,
    datos: {
      ...inicial.datos,
      estado: 'emitida',
      emitida_en: new Date().toISOString(),
      fecha_vencimiento: inicial.datos.fecha_emision,
      saldo: inicial.datos.total,
    },
  });
  await expect(p.repo.editar(inicial.id, p.entrada, inicial.revision_local)).rejects.toThrow();
  await p.base.entidad('nota_venta').put(inicial);
  await p.base.outbox.filter((o) => o.entidad === 'nota_venta').modify({ estado: 'error' });
  await expect(p.repo.editar(inicial.id, p.entrada, inicial.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
});

async function origen() {
  const p = await preparar(),
    inicial = await p.repo.crear(p.entrada);
  const datos = notaVentaCopiaSyncSchema.parse({
    ...inicial.datos,
    folio: 'NV-000001',
    cotizacion_id: crearId(),
    partidas: inicial.datos.partidas.map((partida) => ({
      ...partida,
      cotizacion_partida_id: crearId(),
    })),
  });
  const fila = { ...inicial, datos, version_servidor: 1, estado_sync: 'sincronizado' as const };
  await p.base.outbox.filter((o) => o.entidad === 'nota_venta').delete();
  await p.base.entidad('nota_venta').put(fila);
  await p.base.remotos.put({
    empresa_id: p.ambito.contexto.empresa_id,
    entidad: 'nota_venta',
    id: fila.id,
    version: 1,
    accion: 'upsert',
    datos,
  });
  return { ...p, fila };
}

it('editar cabecera de una conversión conserva las partidas y referencias históricas completas', async () => {
  const p = await origen();
  const editada = await p.repo.editar(
    p.fila.id,
    { ...p.entrada, notas: 'Cabecera acordada', condicion_pago: 'credito' },
    p.fila.revision_local,
  );
  expect(editada.datos.partidas).toEqual(p.fila.datos.partidas);
  expect(editada.datos.cotizacion_id).toBe(p.fila.datos.cotizacion_id);
  expect(editada.datos.notas).toBe('Cabecera acordada');
  expect(editada.datos.saldo).toBe('0.00');
  const op = await p.base.outbox.filter((o) => o.entidad === 'nota_venta').first();
  expect(op?.base_version).toBe(1);
  expect(op?.datos).toMatchObject({
    captura: { condicion_pago: 'credito', partidas: p.entrada.partidas },
  });
});

it.each(['cliente', 'vendedor', 'partidas'] as const)(
  'no permite recapturar %s del documento de origen',
  async (caso) => {
    const p = await origen();
    const otro = await new RepositorioClientes(p.base, p.ambito.contexto).crear({
      tipo: 'persona',
      nombre: 'Otro cliente sintético',
      ciclo: 'cliente',
    });
    const entrada = {
      ...p.entrada,
      ...(caso === 'cliente'
        ? { cliente_id: otro.id }
        : caso === 'vendedor'
          ? { vendedor_id: null }
          : { partidas: [{ ...p.entrada.partidas[0]!, precio_unitario: '99.00' }] }),
    };
    await expect(p.repo.editar(p.fila.id, entrada, p.fila.revision_local)).rejects.toThrow();
    expect(
      await p.base.entidad('nota_venta').get([p.ambito.contexto.empresa_id, p.fila.id]),
    ).toEqual(p.fila);
    expect(await p.base.outbox.filter((o) => o.entidad === 'nota_venta').count()).toBe(0);
  },
);

it.each(['autor', 'retiro', 'alcance'] as const)(
  'la edición revalida %s aunque se conozca la revisión local',
  async (caso) => {
    const p = await preparar(),
      fila = await p.repo.crear(p.entrada);
    if (caso === 'autor')
      await p.base
        .entidad('nota_venta')
        .put({ ...fila, datos: { ...fila.datos, creado_por: crearId() } });
    if (caso === 'retiro')
      await p.base.remotos.put({
        empresa_id: p.ambito.contexto.empresa_id,
        entidad: 'nota_venta',
        id: fila.id,
        version: 1,
        accion: 'delete',
        datos: null,
      });
    if (caso === 'alcance') {
      const s = p.acceso.sesion()!;
      await p.datos.preparar(
        {
          ...s.perfil,
          membresia: { ...s.perfil.membresia, rol: 'vendedor', alcance_datos: 'propios' },
          permisos: s.perfil.permisos.map((permiso) => ({ ...permiso, alcance: 'propios' })),
        },
        s.suscripcion,
      );
      await p.base.entidad('cliente').put(p.cliente);
      await p.base
        .entidad('nota_venta')
        .put({ ...fila, datos: { ...fila.datos, vendedor_id: null } });
    }
    await expect(p.repo.editar(fila.id, p.entrada, fila.revision_local)).rejects.toThrow();
  },
);

it('la copia oficial emitida impide editar una proyección local anterior', async () => {
  const p = await preparar(),
    fila = await p.repo.crear(p.entrada);
  await p.base.remotos.put({
    empresa_id: p.ambito.contexto.empresa_id,
    entidad: 'nota_venta',
    id: fila.id,
    version: 2,
    accion: 'upsert',
    datos: {
      ...fila.datos,
      estado: 'emitida',
      version: 2,
      emitida_en: new Date().toISOString(),
      fecha_vencimiento: fila.datos.fecha_emision,
      saldo: fila.datos.total,
    },
  });
  await expect(p.repo.editar(fila.id, p.entrada, fila.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  expect(await p.base.outbox.filter((o) => o.entidad === 'nota_venta').count()).toBe(1);
});

it('revalida el almacén conservado al omitirlo y permite limpiarlo expresamente', async () => {
  const p = await preparar(),
    id = crearId();
  const datos = almacenSchema.parse({
    id,
    empresa_id: p.ambito.contexto.empresa_id,
    creado_en: '2026-10-24T12:00:00Z',
    actualizado_en: '2026-10-24T12:00:00Z',
    eliminado_en: null,
    creado_por: null,
    actualizado_por: null,
    version: 1,
    nombre: 'Almacén sintético',
    es_principal: true,
    activo: true,
  });
  await p.base.entidad('almacen').put({
    empresa_id: datos.empresa_id,
    id,
    datos,
    version_servidor: 1,
    revision_local: 1,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  const fila = await p.repo.crear({ ...p.entrada, almacen_id: id });
  await p.base.remotos.put({
    empresa_id: datos.empresa_id,
    entidad: 'almacen',
    id,
    version: 2,
    accion: 'delete',
    datos: null,
  });
  await expect(p.repo.editar(fila.id, p.entrada, fila.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  expect(
    (await p.repo.editar(fila.id, { ...p.entrada, almacen_id: null }, fila.revision_local)).datos
      .almacen_id,
  ).toBeNull();
});

async function fallidaNota(p: Awaited<ReturnType<typeof preparar>>, f: { id: string }) {
  const op = (await p.base.outbox
    .filter((o) => o.entidad === 'nota_venta' && o.entidad_id === f.id)
    .last())!;
  const fallida = {
    ...op,
    estado: 'error' as const,
    intentos: 4,
    incidencia: {
      tipo: 'transitorio' as const,
      code: 'SIN_CONEXION' as const,
      detail: 'Falla sintética',
    },
  };
  await p.base.outbox.put(fallida);
  return fallida;
}
it('reintenta una nota una sola vez conservando identidad, captura y dependencia', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada),
    op = await fallidaNota(p, f);
  const revision = new RevisionPendientes(p.base, p.ambito.contexto);
  expect((await revision.listar()).filas[0]).toMatchObject({
    titulo: 'Crear nota de venta',
    reintentable: true,
  });
  expect(
    await Promise.all([
      revision.reintentar(op.orden!, op.op_id),
      revision.reintentar(op.orden!, op.op_id),
    ]),
  ).toEqual([true, false]);
  const { incidencia: _incidencia, ...antes } = op;
  expect(_incidencia.tipo).toBe('transitorio');
  expect(await p.base.outbox.get(op.orden!)).toEqual({
    ...antes,
    estado: 'pendiente',
    intentos: 0,
  });
});
it.each([
  'conflicto',
  'autor',
  'cliente',
  'almacen',
  'retiro',
  'alcance',
  'captura',
  'tamano',
  'permiso',
  'capacidad',
  'lectura',
  'emision',
  'tipo',
  'version',
] as const)('bloquea el reintento de nota por %s sin alterar la propuesta', async (caso) => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada),
    op = await fallidaNota(p, f);
  if (caso === 'conflicto')
    await p.base.outbox.put({
      ...op,
      incidencia: { tipo: 'conflicto', code: 'VERSION_CONFLICT', detail: 'Conflicto sintético' },
    });
  if (caso === 'autor')
    await p.base.entidad('nota_venta').put({ ...f, datos: { ...f.datos, creado_por: crearId() } });
  if (caso === 'cliente')
    await p.base.entidad('cliente').delete([p.ambito.contexto.empresa_id, p.cliente.id]);
  if (caso === 'almacen')
    await p.base.entidad('nota_venta').put({ ...f, datos: { ...f.datos, almacen_id: crearId() } });
  if (caso === 'retiro')
    await p.base.remotos.put({
      empresa_id: p.ambito.contexto.empresa_id,
      entidad: 'nota_venta',
      id: f.id,
      version: 2,
      accion: 'delete',
      datos: null,
    });
  if (caso === 'emision')
    await p.base.entidad('nota_venta').put({
      ...f,
      datos: {
        ...f.datos,
        estado: 'emitida',
        emitida_en: '2026-10-24T12:00:00Z',
        fecha_vencimiento: f.datos.fecha_emision,
        saldo: f.datos.total,
      },
    });
  if (caso === 'tipo') await p.base.outbox.put({ ...op, tipo: 'nota_venta.emitir' });
  if (caso === 'version') await p.base.outbox.put({ ...op, base_version: 1 });
  if (caso === 'tamano')
    await p.base.outbox.put({
      ...op,
      datos: {
        captura: {
          ...p.entrada,
          partidas: Array.from({ length: 10 }, (_, orden) => ({
            ...p.entrada.partidas[0]!,
            orden,
            descripcion: 'é'.repeat(10000),
          })),
        },
      },
    });
  if (['alcance', 'captura', 'permiso', 'capacidad', 'lectura'].includes(caso)) {
    const g = leerSesionGuardada((await p.base.meta.get('sesion:lectura'))?.valor)!;
    await p.base.meta.put({
      clave: 'sesion:lectura',
      valor: JSON.stringify({
        ...g.lectura,
        epoca: g.epoca,
        huella: g.huella,
        modo: caso === 'lectura' ? 'lectura' : g.lectura.modo,
        capacidades: caso === 'capacidad' ? [] : g.lectura.capacidades,
        permisos: g.lectura.permisos
          .filter((x) => caso !== 'permiso' || x.clave !== 'ventas.emitir')
          .map((x) =>
            caso === 'alcance' || caso === 'captura' ? { ...x, alcance: 'propios' } : x,
          ),
      }),
    });
    if (caso === 'alcance')
      await p.base
        .entidad('nota_venta')
        .put({ ...f, datos: { ...f.datos, vendedor_id: crearId() } });
    if (caso === 'captura')
      await p.base.outbox.put({
        ...op,
        datos: { captura: { ...p.entrada, vendedor_id: crearId() } },
      });
  }
  const antes = await p.base.outbox.get(op.orden!);
  expect(
    await new RevisionPendientes(p.base, p.ambito.contexto).reintentar(op.orden!, op.op_id),
  ).toBe(false);
  expect(await p.base.outbox.get(op.orden!)).toEqual(antes);
});
it('revalida las partidas históricas al reintentar una conversión', async () => {
  const p = await origen();
  await p.repo.editar(
    p.fila.id,
    { ...p.entrada, notas: 'Cabecera permitida.' },
    p.fila.revision_local,
  );
  const op = await fallidaNota(p, p.fila),
    revision = new RevisionPendientes(p.base, p.ambito.contexto);
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(true);
  await p.base.outbox.put({
    ...op,
    datos: {
      captura: {
        ...p.entrada,
        partidas: p.entrada.partidas.map((partida) => ({ ...partida, precio_unitario: '99.00' })),
      },
    },
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(false);
});
