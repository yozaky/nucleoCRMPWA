import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import {
  crearId,
  jsonObjetoSchema,
  type OperacionPush,
  type ResultadoSync,
  type ClienteEtiqueta,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioEtiquetas } from './repositorio-etiquetas.js';
import { RepositorioClienteEtiquetas } from './repositorio-cliente-etiquetas.js';
import { ColaSync, type EnvioLocal } from './cola-sync.js';
import { ErrorColaSync } from './adaptadores-cola.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { DescargasLocales } from './descargas-locales.js';
import { RevisionPendientes } from './revision-pendientes.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
async function acceso(base: BaseLocal, contexto: ContextoLocal, alcance = 'todos', editar = true) {
  await base.meta.put({ clave: 'sync:acceso', valor: 'derechos-sinteticos' });
  await base.meta.put({
    clave: 'sesion:lectura',
    valor: JSON.stringify({
      usuario: { id: contexto.usuario_id },
      empresa: { id: contexto.empresa_id },
      membresia: {
        id: contexto.membresia_id,
        rol: alcance === 'propios' ? 'vendedor' : 'dueno',
        alcance_datos: alcance,
      },
      permisos: [
        { clave: 'clientes.ver', alcance },
        ...(editar ? [{ clave: 'clientes.editar', alcance }] : []),
      ],
      capacidades: ['crm'],
      modo: 'escritura',
      verificada_en: new Date().toISOString(),
      captura_hasta: new Date(Date.now() + 3600_000).toISOString(),
      epoca: contexto.epoca,
      huella: 'derechos-sinteticos',
    }),
  });
}
async function preparar() {
  const base = new BaseLocal('prueba-etiquetas-locales', {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  await acceso(base, contexto);
  const etiquetas = new RepositorioEtiquetas(base, contexto);
  const padre = await new RepositorioClientes(base, contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const etiqueta = await etiquetas.crear({ nombre: ' Etiqueta sintética ', color: null });
  return {
    base,
    contexto,
    padre,
    etiqueta,
    etiquetas,
    asociaciones: new RepositorioClienteEtiquetas(base, contexto),
    cola: new ColaSync(base, contexto),
  };
}
async function envio(cola: ColaSync) {
  const paquete = await cola.preparar();
  if (!paquete) throw new Error('Falta el envío.');
  return paquete;
}
function resultado(
  op: OperacionPush,
  entrada: unknown,
  estado: 'ok' | 'conflicto' = 'ok',
): ResultadoSync {
  const datos = jsonObjetoSchema.parse(entrada);
  const ref = {
    op_id: op.op_id,
    entidad: op.entidad,
    entidad_id: op.entidad_id,
    version: Number(datos['version']),
    datos,
  };
  return estado === 'conflicto' ? { ...ref, estado, code: 'VERSION_CONFLICT' } : { ...ref, estado };
}
function primera(paquete: EnvioLocal) {
  const op = paquete.operaciones[0];
  if (!op) throw new Error('Falta la operación.');
  return op;
}
async function confirmarPadres(p: Awaited<ReturnType<typeof preparar>>) {
  const paquete = await envio(p.cola);
  expect(paquete.operaciones.map((op) => op.entidad)).toEqual(['cliente', 'etiqueta']);
  await p.cola.confirmar(paquete, {
    resultados: paquete.operaciones.map((op) =>
      resultado(op, op.entidad === 'cliente' ? p.padre.datos : p.etiqueta.datos),
    ),
  });
}
async function descargar(
  p: Awaited<ReturnType<typeof preparar>>,
  datos: ClienteEtiqueta,
  marca = '2026-10-19T12:00:00.000001Z',
) {
  await p.base.meta.put({ clave: 'sync:cursor', valor: 'previo' });
  const descargas = new DescargasLocales(p.base, p.contexto);
  await descargas.aplicar(await descargas.iniciar('pull'), {
    cambios: [
      {
        entidad: 'cliente_etiqueta',
        id: datos.id,
        version: datos.version,
        accion: 'upsert',
        datos,
        marca,
      },
    ],
    siguiente_cursor: null,
    cursor: 'nuevo',
  });
}

it('normaliza catálogo y guarda ediciones/bajas encadenadas con la versión oficial', async () => {
  const p = await preparar();
  expect(p.etiqueta.datos.nombre).toBe('Etiqueta sintética');
  const paquete = await envio(p.cola);
  await p.etiquetas.editar(
    p.etiqueta.id,
    { version: 1, nombre: 'Cambio sintético', color: null },
    1,
  );
  await p.cola.confirmar(paquete, {
    resultados: paquete.operaciones.map((op) =>
      resultado(op, op.entidad === 'cliente' ? p.padre.datos : { ...p.etiqueta.datos, version: 7 }),
    ),
  });
  const edicion = await envio(p.cola);
  expect(primera(edicion)).toMatchObject({
    tipo: 'etiqueta.actualizar',
    base_version: 7,
    datos: { nombre: 'Cambio sintético', color: null },
  });
  await p.cola.confirmar(edicion, {
    resultados: [
      resultado(primera(edicion), {
        ...p.etiqueta.datos,
        nombre: 'Cambio sintético',
        color: null,
        version: 8,
      }),
    ],
  });
  const fila = await p.etiquetas.obtener(p.etiqueta.id);
  if (!fila) throw new Error('Falta la etiqueta.');
  await p.etiquetas.borrar(fila.id, fila.revision_local);
  const baja = await envio(p.cola);
  expect(primera(baja)).toMatchObject({ tipo: 'etiqueta.eliminar', base_version: 8, datos: {} });
  await p.cola.confirmar(baja, {
    resultados: [
      resultado(primera(baja), {
        ...fila.datos,
        version: 9,
        eliminado_en: new Date().toISOString(),
      }),
    ],
  });
  expect(await p.etiquetas.obtener(fila.id)).toBeUndefined();
});

it('vendedor propio asigna catálogo existente pero no lo administra; sin editar no escribe', async () => {
  const p = await preparar();
  await confirmarPadres(p);
  await acceso(p.base, p.contexto, 'propios');
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  expect(fila.datos.cliente_id).toBe(p.padre.id);
  await expect(p.etiquetas.crear({ nombre: 'No guardar' })).rejects.toThrow(ErrorEscrituraLocal);
  await expect(p.etiquetas.editar(p.etiqueta.id, { version: 1, color: null }, 2)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  await acceso(p.base, p.contexto, 'todos', false);
  await expect(p.asociaciones.borrar(fila.id, 1)).rejects.toThrow(ErrorEscrituraLocal);
});

it('asignaciones repetidas y concurrentes usan una sola fila y esperan a los dos padres', async () => {
  const p = await preparar();
  const [a, b] = await Promise.all([
    p.asociaciones.asignar(p.padre.id, p.etiqueta.id),
    p.asociaciones.asignar(p.padre.id, p.etiqueta.id),
  ]);
  expect(a).toEqual(b);
  expect(await p.base.outbox.count()).toBe(3);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  expect(paquete.operaciones).toHaveLength(1);
  expect(primera(paquete)).toMatchObject({
    tipo: 'cliente_etiqueta.asignar',
    base_version: null,
    datos: { cliente_id: p.padre.id, etiqueta_id: p.etiqueta.id },
  });
  expect(primera(paquete)).not.toHaveProperty('referencias');
  await p.cola.confirmar(paquete, { resultados: [resultado(primera(paquete), a.datos)] });
  expect((await p.asociaciones.asignar(p.padre.id, p.etiqueta.id)).id).toBe(a.id);
  expect(await p.base.outbox.count()).toBe(0);
});

it('adopta UUID oficial y reescribe solo bajas nunca enviadas, conservando op_id y el sobre original', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  const op = primera(paquete);
  const original = JSON.stringify(paquete.operaciones);
  await p.asociaciones.borrar(fila.id, 1);
  const pendiente = (await p.base.outbox.toArray())[1];
  const oficial = { ...fila.datos, id: crearId(), version: 4 };
  await p.cola.confirmar(paquete, { resultados: [resultado(op, oficial)] });
  expect(JSON.stringify(paquete.operaciones)).toBe(original);
  expect(
    await p.base.entidad('cliente_etiqueta').get([p.contexto.empresa_id, fila.id]),
  ).toBeUndefined();
  const baja = await envio(p.cola);
  expect(primera(baja)).toMatchObject({
    entidad_id: oficial.id,
    base_version: 4,
    op_id: pendiente?.op_id,
    datos: {},
  });
  await p.cola.confirmar(baja, {
    resultados: [
      resultado(primera(baja), { ...oficial, version: 5, eliminado_en: new Date().toISOString() }),
    ],
  });
  const tombstone = await p.base.remotos.get([
    p.contexto.empresa_id,
    'cliente_etiqueta',
    oficial.id,
  ]);
  expect(tombstone?.asociacion).toMatchObject({
    id: oficial.id,
    cliente_id: p.padre.id,
    etiqueta_id: p.etiqueta.id,
  });
  expect(tombstone?.datos).toBeNull();
  await expect(p.asociaciones.reactivar(oficial.id, 4, null)).rejects.toThrow(ErrorEscrituraLocal);
  const activa = await p.asociaciones.reactivar(oficial.id, 5, null);
  expect(activa.datos.creado_en).toBe(oficial.creado_en);
  const reactivacion = await envio(p.cola);
  expect(primera(reactivacion)).toMatchObject({
    entidad_id: oficial.id,
    tipo: 'cliente_etiqueta.reactivar',
    base_version: 5,
    datos: {},
  });
  await p.cola.confirmar(reactivacion, {
    resultados: [resultado(primera(reactivacion), { ...oficial, version: 6 })],
  });
  expect((await p.asociaciones.obtener(oficial.id))?.datos.eliminado_en).toBeNull();
  expect(await p.base.outbox.count()).toBe(0);
});

it('un reintento antes de conocer el UUID oficial envía exactamente el mismo sobre', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const a = await envio(p.cola);
  await p.cola.interrumpir(a);
  const b = await envio(p.cola);
  expect(b.operaciones).toEqual(a.operaciones);
  await p.cola.confirmar(b, {
    resultados: [resultado(primera(b), { ...fila.datos, id: crearId() })],
  });
  expect(await p.cola.confirmar(a, { resultados: [resultado(primera(a), fila.datos)] })).toBe(
    false,
  );
});

it('concilia una copia oficial llegada por pull y sus cambios pendientes sin duplicar el par', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  const oficial = { ...fila.datos, id: crearId(), version: 7 };
  await descargar(p, oficial);
  const recibida = await p.asociaciones.obtener(oficial.id);
  if (!recibida) throw new Error('Falta la copia.');
  await p.asociaciones.borrar(oficial.id, recibida.revision_local);
  await p.cola.confirmar(paquete, { resultados: [resultado(primera(paquete), oficial)] });
  expect(await p.base.entidad('cliente_etiqueta').count()).toBe(1);
  const baja = await envio(p.cola);
  expect(primera(baja)).toMatchObject({ entidad_id: oficial.id, base_version: 7 });
  expect(
    (await p.base.remotos.get([p.contexto.empresa_id, 'cliente_etiqueta', oficial.id]))?.marca,
  ).toBe('2026-10-19T12:00:00.000001Z');
});

it('un conflicto conserva el sobre propuesto, referencia canónica y dependientes bloqueados', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  const op = primera(paquete);
  await p.asociaciones.borrar(fila.id, 1);
  const oficial = {
    ...fila.datos,
    id: crearId(),
    version: 2,
    eliminado_en: new Date().toISOString(),
  };
  await p.cola.confirmar(paquete, { resultados: [resultado(op, oficial, 'conflicto')] });
  const cola = await p.base.outbox.toArray();
  expect(cola[0]).toMatchObject({
    entidad_id: fila.id,
    registro_id: oficial.id,
    estado: 'error',
    datos: op.datos,
  });
  expect(cola[1]).toMatchObject({ entidad_id: oficial.id, depende_de: op.op_id });
  expect(await p.cola.preparar()).toBeNull();
  expect(await p.asociaciones.obtener(oficial.id)).toBeUndefined();
  await expect(p.asociaciones.asignar(p.padre.id, p.etiqueta.id)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
});

for (const campo of ['empresa_id', 'cliente_id', 'etiqueta_id'])
  it(`rechaza una respuesta canónica con ${campo} ajeno sin modificar ninguna tabla`, async () => {
    const p = await preparar();
    const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
    await confirmarPadres(p);
    const paquete = await envio(p.cola);
    const antes = await p.base.outbox.toArray();
    await expect(
      p.cola.confirmar(paquete, {
        resultados: [
          resultado(primera(paquete), { ...fila.datos, id: crearId(), [campo]: crearId() }),
        ],
      }),
    ).rejects.toThrow(ErrorColaSync);
    expect(await p.base.outbox.toArray()).toEqual(antes);
    expect(await p.asociaciones.obtener(fila.id)).toEqual(fila);
  });

it('no cambia identidad ni dependencias de otra operación que ya tuvo un intento', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  await p.asociaciones.borrar(fila.id, 1);
  const hija = (await p.base.outbox.toArray())[1];
  if (!hija) throw new Error('Falta la dependiente.');
  await p.base.outbox.put({ ...hija, intentos: 1 });
  const antes = await p.base.outbox.toArray();
  await expect(
    p.cola.confirmar(paquete, {
      resultados: [resultado(primera(paquete), { ...fila.datos, id: crearId() })],
    }),
  ).rejects.toThrow(ErrorColaSync);
  expect(await p.base.outbox.toArray()).toEqual(antes);
  expect(await p.asociaciones.obtener(fila.id)).toBeUndefined();
});

it('una baja descargada conserva referencia para reactivar explícitamente, sin revivir con una asignación', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  await p.cola.confirmar(paquete, { resultados: [resultado(primera(paquete), fila.datos)] });
  await descargar(p, fila.datos);
  const descargas = new DescargasLocales(p.base, p.contexto);
  await descargas.aplicar(await descargas.iniciar('pull'), {
    cambios: [
      {
        entidad: 'cliente_etiqueta',
        accion: 'delete',
        id: fila.id,
        version: 2,
        datos: null,
        marca: '2026-10-19T12:00:00.000002Z',
      },
    ],
    siguiente_cursor: null,
    cursor: 'baja',
  });
  await expect(p.asociaciones.asignar(p.padre.id, p.etiqueta.id)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  await p.asociaciones.reactivar(fila.id, 2, null);
  const reactivar = await envio(p.cola);
  await p.cola.confirmar(reactivar, {
    resultados: [resultado(primera(reactivar), { ...fila.datos, version: 3 })],
  });
  expect(await p.asociaciones.obtener(fila.id)).toBeUndefined();
  await descargar(p, { ...fila.datos, version: 3 }, '2026-10-19T12:00:00.000003Z');
  expect((await p.asociaciones.obtener(fila.id))?.version_servidor).toBe(3);
});

it('no asigna ni reactiva etiquetas retiradas pero permite quitar un vínculo conocido', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  await p.cola.confirmar(paquete, { resultados: [resultado(primera(paquete), fila.datos)] });
  const etiqueta = await p.etiquetas.obtener(p.etiqueta.id);
  if (!etiqueta) throw new Error('Falta etiqueta.');
  await p.etiquetas.borrar(etiqueta.id, etiqueta.revision_local);
  await expect(p.asociaciones.asignar(p.padre.id, etiqueta.id)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
  const actual = await p.asociaciones.obtener(fila.id);
  if (!actual) throw new Error('Falta vínculo.');
  await p.asociaciones.borrar(fila.id, actual.revision_local);
  await expect(p.asociaciones.reactivar(fila.id, 1, actual.revision_local + 1)).rejects.toThrow(
    ErrorEscrituraLocal,
  );
});

it('un fallo de almacenamiento revierte la adopción de UUID, copia y operaciones dependientes', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  const antes = await p.base.outbox.toArray();
  const put = p.base.remotos.put.bind(p.base.remotos);
  const fallo = vi
    .spyOn(p.base.remotos, 'put')
    .mockRejectedValueOnce(new Error('Fallo sintético.'));
  await expect(
    p.cola.confirmar(paquete, {
      resultados: [resultado(primera(paquete), { ...fila.datos, id: crearId() })],
    }),
  ).rejects.toThrow('Fallo sintético');
  fallo.mockImplementation(put);
  expect(await p.base.outbox.toArray()).toEqual(antes);
  expect(await p.asociaciones.obtener(fila.id)).toEqual(fila);
});

it('la bandeja reintenta asociaciones con la misma op_id y no expone datos del par', async () => {
  const p = await preparar();
  await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  let op_id = '';
  for (let n = 0; n < 4; n++) {
    const paquete = await envio(p.cola);
    op_id = primera(paquete).op_id;
    await p.cola.interrumpir(paquete);
  }
  const revision = new RevisionPendientes(p.base, p.contexto);
  const pagina = await revision.listar();
  const fila = pagina.filas[0];
  if (!fila) throw new Error('Falta resumen.');
  expect(fila).toMatchObject({ titulo: 'Asignar etiqueta', reintentable: true });
  expect(JSON.stringify(pagina)).not.toContain(p.etiqueta.id);
  expect(await revision.reintentar(fila.orden, fila.op_id)).toBe(true);
  expect(primera(await envio(p.cola)).op_id).toBe(op_id);
});

it('el rechazo del alta de etiqueta bloquea la asignación sin perder la propuesta', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  const paquete = await envio(p.cola);
  await p.cola.confirmar(paquete, {
    resultados: paquete.operaciones.map((op) =>
      op.entidad === 'cliente'
        ? resultado(op, p.padre.datos)
        : {
            op_id: op.op_id,
            entidad: op.entidad,
            entidad_id: op.entidad_id,
            estado: 'rechazada',
            code: 'ESTADO_INVALIDO',
            detail: 'Nombre ya registrado.',
          },
    ),
  });
  expect(await p.cola.preparar()).toBeNull();
  expect(await p.base.outbox.count()).toBe(2);
  expect((await p.asociaciones.obtener(fila.id))?.estado_sync).toBe('pendiente');
});

it('solo una asignación puede adoptar otro UUID; una baja no cambia su identidad', async () => {
  const p = await preparar();
  const fila = await p.asociaciones.asignar(p.padre.id, p.etiqueta.id);
  await confirmarPadres(p);
  const paquete = await envio(p.cola);
  await p.cola.confirmar(paquete, { resultados: [resultado(primera(paquete), fila.datos)] });
  const actual = await p.asociaciones.obtener(fila.id);
  if (!actual) throw new Error('Falta vínculo.');
  await p.asociaciones.borrar(fila.id, actual.revision_local);
  const baja = await envio(p.cola);
  await expect(
    p.cola.confirmar(baja, {
      resultados: [
        resultado(primera(baja), {
          ...fila.datos,
          id: crearId(),
          version: 2,
          eliminado_en: new Date().toISOString(),
        }),
      ],
    }),
  ).rejects.toThrow(ErrorColaSync);
  expect(await p.base.outbox.count()).toBe(1);
});
