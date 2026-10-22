import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, clienteSchema, type Cliente, type ResultadoSync } from 'shared';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import { ColaSync, MAX_BYTES_LOTE_SYNC, type EnvioLocal } from './cola-sync.js';
import { ErrorColaSync } from './adaptadores-cola.js';
import { DescargasLocales } from './descargas-locales.js';
import { RepositorioClientes } from './repositorio-clientes.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  const base = new BaseLocal('prueba-cola', opciones);
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  const repo = new RepositorioClientes(base, contexto);
  const cola = new ColaSync(base, contexto);
  const fila = await repo.crear({ tipo: 'persona', nombre: 'Cliente sintético', ciclo: 'cliente' });
  const datos = clienteSchema.parse(fila.datos);
  return { base, contexto, opciones, repo, cola, fila, datos };
}
async function envio(cola: ColaSync) {
  const resultado = await cola.preparar();
  if (!resultado) throw new Error('La prueba necesita un envío.');
  return resultado;
}
function ok(
  paquete: EnvioLocal,
  datos: Cliente,
  estado: 'ok' | 'duplicada' | 'conflicto' = 'ok',
): ResultadoSync {
  const op = paquete.operaciones.find((fila) => fila.entidad_id === datos.id);
  if (!op) throw new Error('Falta la operación en el envío.');
  const referencia = {
    op_id: op.op_id,
    entidad: op.entidad,
    entidad_id: op.entidad_id,
    version: datos.version,
    datos,
  };
  return estado === 'conflicto'
    ? { ...referencia, estado, code: 'VERSION_CONFLICT' }
    : { ...referencia, estado };
}
function rechazada(paquete: EnvioLocal): ResultadoSync {
  const op = paquete.operaciones[0];
  if (!op) throw new Error('Falta la operación en el envío.');
  return {
    op_id: op.op_id,
    entidad: op.entidad,
    entidad_id: op.entidad_id,
    estado: 'rechazada',
    code: 'LIMITE_DEL_PLAN',
    detail: 'El negocio alcanzó el límite de clientes.',
    limite: 'clientes',
    usado: 30,
    maximo: 30,
  };
}

it('prepara un sobre sin metadatos privados y confirma alta, copia oficial y cola en una transacción', async () => {
  const { base, contexto, repo, cola, datos } = await preparar();
  const paquete = await envio(cola);
  const op = paquete.operaciones[0];
  expect(op).not.toHaveProperty('empresa_id');
  expect(op).not.toHaveProperty('revision_local');
  expect(op).not.toHaveProperty('intentos');
  expect((await base.outbox.toArray())[0]).toMatchObject({ estado: 'sincronizando', intentos: 1 });
  const servidor = { ...datos, saldo_cache: '1234.50' };
  expect(await cola.confirmar(paquete, { resultados: [ok(paquete, servidor)] })).toBe(true);
  expect(await base.outbox.count()).toBe(0);
  expect(await base.meta.get('sync:envio')).toBeUndefined();
  expect(await repo.obtener(datos.id)).toMatchObject({
    estado_sync: 'sincronizado',
    version_servidor: 1,
    datos: servidor,
  });
  expect((await base.remotos.get([contexto.empresa_id, 'cliente', datos.id]))?.datos).toEqual(
    servidor,
  );
  expect(await cola.confirmar(paquete, { resultados: [ok(paquete, servidor)] })).toBe(false);
});
it('acota los lotes por bytes UTF-8 y recupera un comprobante anterior demasiado grande', async () => {
  const p = await preparar(),
    primera = (await p.base.outbox.toArray())[0]!;
  const { orden, ...sinOrden } = primera;
  void orden;
  await p.base.outbox.clear();
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const op_id = crearId();
    ids.push(op_id);
    await p.base.outbox.add({
      ...sinOrden,
      op_id,
      entidad_id: crearId(),
      estado: 'sincronizando',
      datos: { texto: 'é'.repeat(45000) },
    });
  }
  await p.base.meta.put({
    clave: 'sync:envio',
    valor: JSON.stringify({ id: crearId(), operaciones: ids }),
  });
  const a = await envio(p.cola);
  expect(a.operaciones).toHaveLength(2);
  expect(
    new TextEncoder().encode(JSON.stringify({ operaciones: a.operaciones })).byteLength,
  ).toBeLessThanOrEqual(MAX_BYTES_LOTE_SYNC);
  expect((await p.base.outbox.where('op_id').equals(ids[2]!).first())?.estado).toBe('pendiente');
  expect((await envio(p.cola)).operaciones).toEqual(a.operaciones);
});
it('conserva un cambio heredado excesivo para revisión y permite enviar los demás', async () => {
  const p = await preparar(),
    primera = (await p.base.outbox.toArray())[0]!;
  await p.base.outbox.put({ ...primera, datos: { texto: 'x'.repeat(MAX_BYTES_LOTE_SYNC) } });
  await p.repo.crear({ tipo: 'persona', nombre: 'Otro cliente sintético', ciclo: 'cliente' });
  const a = await envio(p.cola);
  expect(a.operaciones).toHaveLength(1);
  expect(a.operaciones[0]?.op_id).not.toBe(primera.op_id);
  expect(await p.base.outbox.get(primera.orden!)).toMatchObject({
    estado: 'error',
    incidencia: { code: 'VALIDACION' },
  });
});

it('no envía dependencias juntas y libera solo la hija inmediata con la versión confirmada', async () => {
  const { base, repo, cola, fila, datos } = await preparar();
  await repo.editar(fila.id, { version: 1, nombre: 'Nombre posterior' }, 1);
  await repo.borrar(fila.id, 2);
  const originales = await base.outbox.toArray();
  const alta = await envio(cola);
  expect(alta.operaciones).toHaveLength(1);
  await cola.confirmar(alta, { resultados: [ok(alta, { ...datos, version: 7 })] });
  const despues = await base.outbox.toArray();
  expect(despues[0]).toMatchObject({
    op_id: originales[1]?.op_id,
    depende_de: null,
    base_version: 7,
    intentos: 0,
  });
  expect(despues[1]?.depende_de).toBe(originales[1]?.op_id);
  expect(despues[0]?.datos).toEqual(originales[1]?.datos);
  const edicion = await envio(cola);
  expect(edicion.operaciones[0]?.base_version).toBe(7);
  expect(edicion.operaciones[0]?.tipo).toBe('cliente.actualizar');
  expect(await repo.obtener(fila.id)).toBeUndefined();
  await cola.confirmar(edicion, {
    resultados: [ok(edicion, { ...datos, version: 8, nombre: 'Nombre posterior' })],
  });
  const borrado = await envio(cola);
  expect(borrado.operaciones[0]?.base_version).toBe(8);
  expect(borrado.operaciones[0]?.tipo).toBe('cliente.eliminar');
});

it('confirmar una revisión vieja preserva otra edición hecha mientras esperaba la red y recalcula solo datos oficiales', async () => {
  const { base, repo, cola, fila, datos } = await preparar();
  const paquete = await envio(cola);
  await repo.editar(
    fila.id,
    { version: 1, nombre: 'Captura posterior', telefono: '55 1234 5678' },
    1,
  );
  const pendiente = (await base.outbox.toArray())[1];
  await cola.confirmar(paquete, {
    resultados: [ok(paquete, { ...datos, version: 4, saldo_cache: '-0.01' })],
  });
  const visible = await repo.obtener(fila.id);
  expect(visible).toMatchObject({
    estado_sync: 'pendiente',
    version_servidor: 4,
    datos: {
      nombre: 'Captura posterior',
      telefono: '+525512345678',
      version: 4,
      saldo_cache: '-0.01',
    },
  });
  expect(visible?.revision_local).toBeGreaterThan(2);
  const [restante] = await base.outbox.toArray();
  expect(restante?.datos).toEqual(pendiente?.datos);
  expect(restante?.op_id).toBe(pendiente?.op_id);
  expect(restante?.base_version).toBe(4);
});

it('conserva una copia oficial más nueva recibida por pull antes de confirmar una respuesta vieja', async () => {
  const { base, contexto, cola, repo, datos } = await preparar();
  const paquete = await envio(cola);
  const nueva = { ...datos, version: 9, nombre: 'Servidor más reciente' };
  await base.remotos.put({
    empresa_id: contexto.empresa_id,
    entidad: 'cliente',
    id: datos.id,
    version: 9,
    accion: 'upsert',
    datos: nueva,
  });
  await cola.confirmar(paquete, { resultados: [ok(paquete, { ...datos, version: 3 })] });
  expect((await repo.obtener(datos.id))?.datos).toEqual(nueva);
  expect(await base.outbox.count()).toBe(0);
});

it('una marca de borrado más nueva no se revierte por una confirmación atrasada', async () => {
  const { base, contexto, cola, repo, datos } = await preparar();
  const paquete = await envio(cola);
  await base.remotos.put({
    empresa_id: contexto.empresa_id,
    entidad: 'cliente',
    id: datos.id,
    version: 2,
    accion: 'delete',
    datos: null,
  });
  await cola.confirmar(paquete, { resultados: [ok(paquete, datos)] });
  expect(await repo.obtener(datos.id)).toBeUndefined();
  expect((await base.remotos.toArray())[0]).toMatchObject({
    accion: 'delete',
    datos: null,
    version: 2,
  });
});

it('un conflicto conserva la operación y bloquea sus hijas, mientras la pantalla muestra la copia del servidor', async () => {
  const { base, cola, repo, fila, datos } = await preparar();
  await repo.editar(fila.id, { version: 1, nombre: 'Hija sintética' }, 1);
  const paquete = await envio(cola);
  await cola.confirmar(paquete, {
    resultados: [ok(paquete, { ...datos, version: 2, nombre: 'Valor del servidor' }, 'conflicto')],
  });
  const operaciones = await base.outbox.toArray();
  expect(operaciones).toHaveLength(2);
  expect(operaciones[0]).toMatchObject({
    estado: 'error',
    incidencia: { tipo: 'conflicto', code: 'VERSION_CONFLICT' },
  });
  expect(operaciones[1]?.depende_de).toBe(operaciones[0]?.op_id);
  expect((await repo.obtener(fila.id))?.datos.nombre).toBe('Valor del servidor');
  expect(await cola.preparar()).toBeNull();
});

it('un rechazo de cupo conserva los datos originales y los detalles necesarios para revisión', async () => {
  const { base, cola, repo, fila } = await preparar();
  const original = (await base.outbox.toArray())[0];
  const paquete = await envio(cola);
  await cola.confirmar(paquete, { resultados: [rechazada(paquete)] });
  const [pendiente] = await base.outbox.toArray();
  expect(pendiente?.datos).toEqual(original?.datos);
  expect(pendiente?.op_id).toBe(original?.op_id);
  expect(pendiente).toMatchObject({
    estado: 'error',
    incidencia: {
      tipo: 'rechazo',
      code: 'LIMITE_DEL_PLAN',
      usado: 30,
      maximo: 30,
      limite: 'clientes',
    },
  });
  expect((await repo.obtener(fila.id))?.estado_sync).toBe('pendiente');
  expect(await cola.preparar()).toBeNull();
});

it('duplicada confirma igual que ok sin crear otra operación ni conservar una reserva', async () => {
  const { base, cola, datos } = await preparar();
  const paquete = await envio(cola);
  await cola.confirmar(paquete, { resultados: [ok(paquete, datos, 'duplicada')] });
  expect(await base.outbox.count()).toBe(0);
  expect(await base.remotos.count()).toBe(1);
});

it('prepara hasta cincuenta registros independientes en orden, sin adelantar una operación bloqueada', async () => {
  const { base, cola, repo, fila } = await preparar();
  await repo.editar(fila.id, { version: 1, nombre: 'Dependiente' }, 1);
  for (let n = 0; n < 51; n++)
    await repo.crear({ tipo: 'persona', nombre: `Cliente sintético ${n}`, ciclo: 'cliente' });
  const paquete = await envio(cola);
  expect(paquete.operaciones).toHaveLength(50);
  expect(new Set(paquete.operaciones.map((op) => op.entidad_id)).size).toBe(50);
  const filas = await base.outbox.toArray();
  expect(paquete.operaciones.map((op) => op.op_id)).toEqual(
    filas
      .filter((op) => op.depende_de === null)
      .slice(0, 50)
      .map((op) => op.op_id),
  );
});

it('un fallo de red conserva op_id, datos y base_version al reintentar hasta revisión tras cuatro intentos', async () => {
  const { base, cola } = await preparar();
  const primera = await envio(cola);
  await cola.interrumpir(primera);
  for (let n = 2; n <= 4; n++) {
    const repetida = await envio(cola);
    expect(repetida.operaciones).toEqual(primera.operaciones);
    expect(repetida.id).not.toBe(primera.id);
    await cola.interrumpir(repetida);
  }
  expect((await base.outbox.toArray())[0]).toMatchObject({
    estado: 'error',
    intentos: 4,
    incidencia: { tipo: 'transitorio' },
  });
  expect(await cola.preparar()).toBeNull();
});

it.each(['sesion', 'version', 'limite'] as const)(
  '%s interrumpe sin crear un rechazo definitivo ni agotar intentos',
  async (motivo) => {
    const { base, cola } = await preparar();
    const paquete = await envio(cola);
    await cola.interrumpir(paquete, motivo);
    const [op] = await base.outbox.toArray();
    expect(op).toMatchObject({ estado: 'pendiente', intentos: 0 });
    expect(op?.incidencia).toBeUndefined();
    expect((await envio(cola)).operaciones).toEqual(paquete.operaciones);
  },
);

it('reanuda un envío tras reabrir manteniendo op_id y cuerpo aunque ya exista otra edición local', async () => {
  const { base, contexto, opciones, cola, repo, fila } = await preparar();
  const paquete = await envio(cola);
  await repo.editar(fila.id, { version: 1, nombre: 'Después del envío' }, 1);
  base.close();
  const otra = new BaseLocal(base.name, opciones);
  bases.push(otra);
  const reanudada = new ColaSync(otra, await otra.iniciar(contexto));
  expect(await envio(reanudada)).toEqual(paquete);
  expect((await otra.outbox.toArray())[0]?.intentos).toBe(2);
});

it('dos conexiones confirman una sola vez el mismo envío', async () => {
  const { base, contexto, opciones, cola, datos } = await preparar();
  const otra = new BaseLocal(base.name, opciones);
  bases.push(otra);
  const segunda = new ColaSync(otra, await otra.iniciar(contexto));
  const paquete = await envio(cola);
  const resultados = await Promise.all([
    cola.confirmar(paquete, { resultados: [ok(paquete, datos)] }),
    segunda.confirmar(paquete, { resultados: [ok(paquete, datos)] }),
  ]);
  expect(resultados.sort()).toEqual([false, true]);
  expect(await base.outbox.count()).toBe(0);
});

it('rechaza un resultado de otro op_id, entidad, registro, empresa o versión y conserva el lote íntegro', async () => {
  const { base, cola, datos } = await preparar();
  const paquete = await envio(cola);
  const valido = ok(paquete, datos);
  for (const invalido of [
    { ...valido, op_id: crearId() },
    { ...valido, entidad: 'producto' },
    { ...valido, entidad_id: crearId() },
    { ...valido, datos: { ...datos, empresa_id: crearId() } },
    { ...valido, datos: { ...datos, version: 7 } },
    { ...valido, datos: { ...datos, versiones_campos: {} } },
  ]) {
    await expect(cola.confirmar(paquete, { resultados: [invalido] })).rejects.toThrow();
    expect(await base.outbox.count()).toBe(1);
    expect(await base.remotos.count()).toBe(0);
    expect(await base.meta.get('sync:envio')).toBeTruthy();
  }
});

it('valida todo el lote antes de confirmar y revierte la cola si falla el cierre de su comprobante', async () => {
  const { base, cola, repo, datos } = await preparar();
  const otra = await repo.crear({ tipo: 'persona', nombre: 'Otra sintética', ciclo: 'cliente' });
  const paquete = await envio(cola);
  const a = ok(paquete, datos);
  const b = ok(paquete, clienteSchema.parse(otra.datos));
  await expect(cola.confirmar(paquete, { resultados: [a, { ...b, datos: {} }] })).rejects.toThrow();
  expect(await base.outbox.count()).toBe(2);
  const borrar = base.meta.delete.bind(base.meta);
  vi.spyOn(base.meta, 'delete').mockImplementation((clave) => {
    if (clave === 'sync:envio') throw new Error('Falla sintética de almacenamiento');
    return borrar(clave);
  });
  await expect(cola.confirmar(paquete, { resultados: [a, b] })).rejects.toThrow();
  expect(await base.outbox.count()).toBe(2);
  expect(await base.remotos.count()).toBe(0);
});

it('un cambio de derechos cancela el envío anterior y evita reintroducir su copia histórica', async () => {
  const { base, contexto, cola, datos, repo } = await preparar();
  const paquete = await envio(cola);
  await new DescargasLocales(base, contexto).retirarLecturas();
  expect(await cola.confirmar(paquete, { resultados: [ok(paquete, datos)] })).toBe(false);
  expect(await repo.obtener(datos.id)).toBeUndefined();
  expect(await base.remotos.count()).toBe(0);
  expect((await base.outbox.toArray())[0]?.estado).toBe('pendiente');
});

it('revocar sesión invalida envíos de la época anterior y no conserva datos ni cola', async () => {
  const { base, contexto, cola, datos } = await preparar();
  const paquete = await envio(cola);
  await base.limpiar(contexto);
  await base.iniciar(contexto);
  await expect(
    cola.confirmar(paquete, { resultados: [ok(paquete, datos)] }),
  ).rejects.toBeInstanceOf(ErrorContextoLocal);
  await expect(cola.preparar()).rejects.toBeInstanceOf(ErrorContextoLocal);
  expect(await base.outbox.count()).toBe(0);
});

it('no selecciona una operación de otra empresa aunque esté en el mismo almacén', async () => {
  const { base, cola } = await preparar();
  const [propia] = await base.outbox.toArray();
  if (!propia) throw new Error('Falta la operación.');
  const copia = { ...propia };
  delete copia.orden;
  await base.outbox.add({ ...copia, op_id: crearId(), empresa_id: crearId() });
  expect((await envio(cola)).operaciones.map((op) => op.op_id)).toEqual([propia.op_id]);
});

it('una dependencia enviada prematuramente impide confirmar y revierte el resultado de su predecesora', async () => {
  const { base, repo, cola, fila, datos } = await preparar();
  await repo.editar(fila.id, { version: 1, nombre: 'Hija' }, 1);
  const paquete = await envio(cola);
  const hija = (await base.outbox.toArray())[1];
  if (!hija) throw new Error('Falta la hija.');
  await base.outbox.put({ ...hija, intentos: 1 });
  await expect(
    cola.confirmar(paquete, { resultados: [ok(paquete, datos)] }),
  ).rejects.toBeInstanceOf(ErrorColaSync);
  expect(await base.outbox.count()).toBe(2);
  expect(await base.remotos.count()).toBe(0);
});
