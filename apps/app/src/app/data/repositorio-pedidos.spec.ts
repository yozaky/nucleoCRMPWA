import { RevisionPendientes } from './revision-pendientes.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, pedidoCopiaSyncSchema } from 'shared';
import { ColaSync } from './cola-sync.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioPedidos } from './repositorio-pedidos.js';
import { RepositorioDirecciones } from './repositorio-direcciones.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  const base = new BaseLocal('pedidos-' + crearId(), opciones);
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
    fecha_pedido: '2026-10-21',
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
    repo: new RepositorioPedidos(base, ambito.contexto),
  };
}
it('guarda captura, folio local y operación completos en una transacción', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  expect(fila.datos.folio).toBe('Borrador local');
  expect(fila.datos.total).toBe('17.42');
  expect(fila.estado_sync).toBe('pendiente');
  expect(fila.version_servidor).toBeNull();
  const op = await p.base.outbox.filter((o) => o.entidad === 'pedido').first();
  expect(op?.entidad_id).toBe(fila.id);
  expect(op?.referencias).toEqual([{ entidad: 'cliente', id: p.cliente.id }]);
  expect(op?.base_version).toBeNull();
  expect(op?.vista_pedido?.cliente_nombre).toBe('Cliente sintético');
  expect(
    (await p.base.entidad('pedido').get([p.ambito.contexto.empresa_id, fila.id]))?.datos,
  ).toEqual(fila.datos);
});
it('un fallo de la cola revierte también la captura y no toca al cliente', async () => {
  const p = await preparar();
  vi.spyOn(p.base.outbox, 'add').mockImplementation(() => {
    throw new Error('Fallo sintético de escritura.');
  });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow('Fallo sintético');
  expect(await p.base.entidad('pedido').count()).toBe(0);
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
  expect(await p.base.entidad('pedido').count()).toBe(0);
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
            ? s.perfil.permisos.filter((p) => p.clave !== 'ventas.cotizar')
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
    expect(await p.base.entidad('pedido').count()).toBe(0);
  }
});
it('una sesión sustituida no puede escribir en la base anterior', async () => {
  const p = await preparar();
  await p.base.limpiar(p.ambito.contexto);
  await p.base.iniciar({ ...p.ambito.contexto, usuario_id: crearId() });
  await expect(p.repo.crear(p.entrada)).rejects.toThrow();
  expect(await p.base.entidad('pedido').count()).toBe(0);
});
it('no acepta identidad, folio ni totales elegidos dentro de la captura', async () => {
  const p = await preparar();
  for (const campos of [{ empresa_id: crearId() }, { folio: 'PED-000001' }, { total: '0.01' }])
    await expect(p.repo.crear({ ...p.entrada, ...campos })).rejects.toThrow();
  expect(await p.base.entidad('pedido').count()).toBe(0);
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
    (await nueva.entidad('pedido').get([p.ambito.contexto.empresa_id, fila.id]))?.datos,
  ).toEqual(fila.datos);
  expect(
    await nueva.outbox.filter((o) => o.entidad === 'pedido' && o.entidad_id === fila.id).count(),
  ).toBe(1);
});
it('el vendedor solo usa su cliente y no asigna el pedido a otra persona', async () => {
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
it('una dirección que no está disponible no puede entrar en la cola', async () => {
  const p = await preparar();
  await expect(p.repo.crear({ ...p.entrada, direccion_entrega_id: crearId() })).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  expect(await p.base.entidad('pedido').count()).toBe(0);
});

it('espera la confirmación del cliente y de su dirección antes de enviar el pedido', async () => {
  const p = await preparar();
  const direccion = await new RepositorioDirecciones(p.base, p.ambito.contexto).crear(
    p.cliente.id,
    {
      tipo: 'entrega',
      calle: 'Calle sintética',
    },
  );
  const fila = await p.repo.crear({ ...p.entrada, direccion_entrega_id: direccion.id });
  const op = await p.base.outbox.filter((o) => o.entidad === 'pedido').first();
  expect(op?.referencias).toEqual([
    { entidad: 'cliente', id: p.cliente.id },
    { entidad: 'direccion', id: direccion.id },
  ]);
  const cola = new ColaSync(p.base, p.ambito.contexto);
  for (const [entidad, datos] of [
    ['cliente', p.cliente.datos],
    ['direccion', direccion.datos],
  ] as const) {
    const envio = await cola.preparar();
    expect(envio?.operaciones).toHaveLength(1);
    const actual = envio?.operaciones[0];
    expect(actual?.entidad).toBe(entidad);
    if (!envio || !actual) throw new Error('Falta la operación de referencia.');
    await cola.confirmar(envio, {
      resultados: [
        {
          op_id: actual.op_id,
          entidad,
          entidad_id: datos.id,
          version: 1,
          estado: 'ok',
          datos,
        },
      ],
    });
  }
  const envio = await cola.preparar();
  expect(envio?.operaciones[0]?.entidad_id).toBe(fila.id);
  expect(envio?.operaciones[0]?.datos).toMatchObject({
    captura: { direccion_entrega_id: direccion.id },
  });
  expect(envio?.operaciones[0]).not.toHaveProperty('vista_pedido');
});

it('rechaza dirección de otro cliente y una retirada aunque conserve su copia local', async () => {
  const p = await preparar();
  const otra = await new RepositorioClientes(p.base, p.ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Otro cliente sintético',
    ciclo: 'cliente',
  });
  const direccion = await new RepositorioDirecciones(p.base, p.ambito.contexto).crear(otra.id, {
    tipo: 'entrega',
    calle: 'Calle sintética',
  });
  await expect(p.repo.crear({ ...p.entrada, direccion_entrega_id: direccion.id })).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  await p.base.remotos.put({
    empresa_id: p.ambito.contexto.empresa_id,
    entidad: 'direccion',
    id: direccion.id,
    version: 2,
    accion: 'delete',
    datos: null,
  });
  await expect(
    p.repo.crear({ ...p.entrada, cliente_id: otra.id, direccion_entrega_id: direccion.id }),
  ).rejects.toThrow(ErrorEscrituraLocal);
  expect(await p.base.entidad('pedido').count()).toBe(0);
});
it('editar encadena capturas completas sin modificar la operación anterior', async () => {
  const p = await preparar();
  const inicial = await p.repo.crear(p.entrada);
  const op1 = await p.base.outbox.filter((o) => o.entidad === 'pedido').first();
  const editada = await p.repo.editar(
    inicial.id,
    { ...p.entrada, notas: 'Captura guardada sin red.' },
    inicial.revision_local,
  );
  expect(editada.revision_local).toBe(2);
  expect(editada.datos.notas).toBe('Captura guardada sin red.');
  const operaciones = await p.base.outbox.filter((o) => o.entidad === 'pedido').sortBy('orden');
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
  expect(await p.base.outbox.filter((o) => o.entidad === 'pedido').count()).toBe(2);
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
        entidad: 'pedido',
        entidad_id: inicial.id,
        estado: 'ok',
        version: 1,
        datos: { ...inicial.datos, folio: 'PED-000001' },
      },
    ],
  });
  const actual = await p.base.entidad('pedido').get([p.ambito.contexto.empresa_id, inicial.id]);
  const copia = pedidoCopiaSyncSchema.parse(actual?.datos);
  expect(copia.folio).toBe('PED-000001');
  expect(copia.notas).toBe('Conservar esta edición.');
  expect(actual?.estado_sync).toBe('pendiente');
  const siguiente = await cola.preparar();
  expect(siguiente?.operaciones[0]?.tipo).toBe('pedido.actualizar');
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
  expect(await p.base.entidad('pedido').get([p.ambito.contexto.empresa_id, inicial.id])).toEqual(
    inicial,
  );
});
it('un documento confirmado y una cola por revisar bloquean nuevas ediciones', async () => {
  const p = await preparar();
  const inicial = await p.repo.crear(p.entrada);
  await p.base
    .entidad('pedido')
    .put({ ...inicial, datos: { ...inicial.datos, estado: 'confirmado' } });
  await expect(p.repo.editar(inicial.id, p.entrada, inicial.revision_local)).rejects.toThrow();
  await p.base.entidad('pedido').put(inicial);
  await p.base.outbox.filter((o) => o.entidad === 'pedido').modify({ estado: 'error' });
  await expect(p.repo.editar(inicial.id, p.entrada, inicial.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
});

it('editar revalida también la dirección conservada al omitir un opcional', async () => {
  const p = await preparar();
  const direccion = await new RepositorioDirecciones(p.base, p.ambito.contexto).crear(
    p.cliente.id,
    { tipo: 'entrega', calle: 'Calle sintética' },
  );
  const fila = await p.repo.crear({ ...p.entrada, direccion_entrega_id: direccion.id });
  const otra = await new RepositorioClientes(p.base, p.ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Otro cliente sintético',
    ciclo: 'cliente',
  });
  await expect(
    p.repo.editar(fila.id, { ...p.entrada, cliente_id: otra.id }, fila.revision_local),
  ).rejects.toThrow(ErrorEscrituraLocal);
  await p.base.remotos.put({
    empresa_id: p.ambito.contexto.empresa_id,
    entidad: 'direccion',
    id: direccion.id,
    version: 2,
    accion: 'delete',
    datos: null,
  });
  await expect(p.repo.editar(fila.id, p.entrada, fila.revision_local)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  const actual = await p.repo.editar(
    fila.id,
    { ...p.entrada, direccion_entrega_id: null },
    fila.revision_local,
  );
  expect(actual.datos.direccion_entrega_id).toBeNull();
});

it('reintentar un pedido conserva su identidad y revalida derechos y estado', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  const op = (await p.base.outbox.filter((o) => o.entidad === 'pedido').toArray())[0]!;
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
  const revision = new RevisionPendientes(p.base, p.ambito.contexto);
  expect((await revision.listar()).filas[0]).toMatchObject({
    titulo: 'Crear pedido',
    reintentable: true,
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(true);
  expect(await p.base.outbox.get(op.orden!)).toMatchObject({
    op_id: op.op_id,
    datos: op.datos,
    estado: 'pendiente',
  });
  await p.base.outbox.put(fallida);
  await p.base.entidad('pedido').put({ ...f, datos: { ...f.datos, estado: 'confirmado' } });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(false);
  await p.base.entidad('pedido').put(f);
  const guardada = leerSesionGuardada((await p.base.meta.get('sesion:lectura'))?.valor)!;
  await p.base.meta.put({
    clave: 'sesion:lectura',
    valor: JSON.stringify({
      ...guardada.lectura,
      epoca: guardada.epoca,
      huella: guardada.huella,
      modo: 'lectura',
    }),
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(false);
});

it.each(['conflicto', 'autor', 'cliente', 'direccion', 'retiro', 'alcance', 'captura'] as const)(
  'el reintento conserva el pedido y bloquea %s',
  async (caso) => {
    const p = await preparar();
    const direccion = await new RepositorioDirecciones(p.base, p.ambito.contexto).crear(
      p.cliente.id,
      { tipo: 'entrega', calle: 'Calle sintética' },
    );
    const f = await p.repo.crear({ ...p.entrada, direccion_entrega_id: direccion.id });
    const op = (await p.base.outbox.filter((o) => o.entidad === 'pedido').first())!;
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
    if (caso === 'conflicto')
      await p.base.outbox.put({
        ...fallida,
        incidencia: { tipo: 'conflicto', code: 'VERSION_CONFLICT', detail: 'Conflicto sintético' },
      });
    if (caso === 'autor')
      await p.base.entidad('pedido').put({ ...f, datos: { ...f.datos, creado_por: crearId() } });
    if (caso === 'cliente')
      await p.base.entidad('cliente').delete([p.ambito.contexto.empresa_id, p.cliente.id]);
    if (caso === 'direccion')
      await p.base.entidad('direccion').delete([p.ambito.contexto.empresa_id, direccion.id]);
    if (caso === 'retiro')
      await p.base.remotos.put({
        empresa_id: p.ambito.contexto.empresa_id,
        entidad: 'pedido',
        id: f.id,
        version: 2,
        accion: 'delete',
        datos: null,
      });
    if (caso === 'alcance' || caso === 'captura') {
      const g = leerSesionGuardada((await p.base.meta.get('sesion:lectura'))?.valor)!;
      await p.base.meta.put({
        clave: 'sesion:lectura',
        valor: JSON.stringify({
          ...g.lectura,
          epoca: g.epoca,
          huella: g.huella,
          permisos: g.lectura.permisos.map((x) =>
            x.clave === 'ventas.ver' ? { ...x, alcance: 'propios' } : x,
          ),
        }),
      });
      if (caso === 'alcance')
        await p.base.entidad('pedido').put({ ...f, datos: { ...f.datos, vendedor_id: crearId() } });
      else
        await p.base.outbox.put({
          ...fallida,
          datos: { captura: { ...p.entrada, vendedor_id: crearId() } },
        });
    }
    const antes = await p.base.outbox.get(op.orden!);
    expect(
      await new RevisionPendientes(p.base, p.ambito.contexto).reintentar(op.orden!, op.op_id),
    ).toBe(false);
    expect(await p.base.outbox.get(op.orden!)).toEqual(antes);
  },
);
