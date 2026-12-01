import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, jsonObjetoSchema, type OperacionPush, type ResultadoSync } from 'shared';
import { BaseLocal, ErrorContextoLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioContactos } from './repositorio-contactos.js';
import { RepositorioDirecciones } from './repositorio-direcciones.js';
import { ColaSync } from './cola-sync.js';
import { ErrorColaSync } from './adaptadores-cola.js';
import { ErrorEscrituraLocal } from './repositorio-local.js';
import { DescargasLocales } from './descargas-locales.js';
import { RevisionPendientes } from './revision-pendientes.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const base of bases.splice(0)) await base.delete();
});
async function acceso(
  base: BaseLocal,
  contexto: ContextoLocal,
  opciones: { rol?: string; alcance?: string; modo?: string; crm?: boolean; editar?: boolean } = {},
) {
  await base.meta.put({ clave: 'sync:acceso', valor: 'derechos-sinteticos' });
  await base.meta.put({
    clave: 'sesion:lectura',
    valor: JSON.stringify({
      usuario: { id: contexto.usuario_id },
      empresa: { id: contexto.empresa_id },
      membresia: {
        id: contexto.membresia_id,
        rol: opciones.rol ?? 'dueno',
        alcance_datos: opciones.alcance ?? 'todos',
      },
      permisos: [
        { clave: 'clientes.ver', alcance: opciones.alcance ?? 'todos' },
        ...(opciones.editar === false
          ? []
          : [{ clave: 'clientes.editar', alcance: opciones.alcance ?? 'todos' }]),
      ],
      capacidades: opciones.crm === false ? [] : ['crm'],
      modo: opciones.modo ?? 'escritura',
      verificada_en: new Date().toISOString(),
      captura_hasta: new Date(Date.now() + 3600_000).toISOString(),
      epoca: contexto.epoca,
      huella: 'derechos-sinteticos',
    }),
  });
}
async function preparar() {
  const base = new BaseLocal('prueba-relaciones', { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const contexto = await base.iniciar({
    usuario_id: crearId(),
    empresa_id: crearId(),
    membresia_id: crearId(),
  });
  await acceso(base, contexto);
  const clientes = new RepositorioClientes(base, contexto);
  const padre = await clientes.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  return { base, contexto, padre, clientes, cola: new ColaSync(base, contexto) };
}
async function envio(cola: ColaSync) {
  const paquete = await cola.preparar();
  if (!paquete) throw new Error('Falta un envío en la prueba.');
  return paquete;
}
function resultado(
  op: OperacionPush,
  datos: unknown,
  estado: 'ok' | 'conflicto' = 'ok',
): ResultadoSync {
  const fila = jsonObjetoSchema.parse(datos);
  const referencia = {
    op_id: op.op_id,
    entidad: op.entidad,
    entidad_id: op.entidad_id,
    version: Number(fila['version']),
    datos: fila,
  };
  return estado === 'conflicto'
    ? { ...referencia, estado, code: 'VERSION_CONFLICT' }
    : { ...referencia, estado };
}
async function confirmarPadre(p: Awaited<ReturnType<typeof preparar>>) {
  const paquete = await envio(p.cola);
  const op = paquete.operaciones[0];
  if (!op) throw new Error('Falta el alta del padre.');
  expect(paquete.operaciones).toHaveLength(1);
  expect(op.entidad).toBe('cliente');
  await p.cola.confirmar(paquete, { resultados: [resultado(op, p.padre.datos)] });
}
const casos = [
  {
    entidad: 'contacto' as const,
    clase: RepositorioContactos,
    entrada: { nombre: ' Contacto sintético ', whatsapp: '55 1234 5678', es_principal: false },
    cambio: { nombre: 'Contacto cambiado', whatsapp: null },
    normal: { nombre: 'Contacto sintético', whatsapp: '+525512345678' },
  },
  {
    entidad: 'direccion' as const,
    clase: RepositorioDirecciones,
    entrada: { tipo: 'entrega', calle: ' Calle sintética ', cp: '00123', num_exterior: 'S/N' },
    cambio: { calle: 'Otra calle', cp: null },
    normal: { calle: 'Calle sintética', cp: '00123', num_exterior: 'S/N' },
  },
] as const;

for (const caso of casos) {
  it(`${caso.entidad}: guarda alta normalizada y espera confirmación del padre sin copiar su versión`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    expect(fila.datos).toMatchObject({
      ...caso.normal,
      cliente_id: p.padre.id,
      empresa_id: p.contexto.empresa_id,
      creado_por: p.contexto.membresia_id,
    });
    expect(fila.version_servidor).toBeNull();
    const original = (await p.base.outbox.toArray())[1];
    expect(original).toMatchObject({
      referencias: [{ entidad: 'cliente', id: p.padre.id }],
      base_version: null,
    });
    await confirmarPadre(p);
    const paquete = await envio(p.cola);
    const op = paquete.operaciones[0];
    if (!op) throw new Error('Falta el alta de relación.');
    expect(op.tipo).toBe(`${caso.entidad}.crear`);
    expect(op.base_version).toBeNull();
    expect(op).not.toHaveProperty('referencias');
    expect(op.datos).not.toHaveProperty('empresa_id');
    await p.cola.confirmar(paquete, { resultados: [resultado(op, fila.datos)] });
    expect((await repo.obtener(fila.id))?.estado_sync).toBe('sincronizado');
    expect(await p.base.outbox.count()).toBe(0);
  });

  it(`${caso.entidad}: encadena edición y baja durante un envío sin mutarlo ni inventar versiones`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    await confirmarPadre(p);
    const alta = await envio(p.cola);
    await repo.editar(fila.id, { ...caso.cambio, version: 1 }, fila.revision_local);
    await repo.borrar(fila.id, 2);
    const altaOp = alta.operaciones[0];
    if (!altaOp) throw new Error('Falta el alta.');
    await p.cola.confirmar(alta, {
      resultados: [resultado(altaOp, { ...fila.datos, version: 7 })],
    });
    const edicion = await envio(p.cola);
    const editarOp = edicion.operaciones[0];
    if (!editarOp) throw new Error('Falta la edición.');
    expect(editarOp).toMatchObject({
      tipo: `${caso.entidad}.actualizar`,
      base_version: 7,
      datos: caso.cambio,
    });
    expect(editarOp.datos).not.toHaveProperty('cliente_id');
    await p.cola.confirmar(edicion, {
      resultados: [resultado(editarOp, { ...fila.datos, ...caso.cambio, version: 8 })],
    });
    const baja = await envio(p.cola);
    const borrarOp = baja.operaciones[0];
    if (!borrarOp) throw new Error('Falta la baja.');
    expect(borrarOp).toMatchObject({
      tipo: `${caso.entidad}.eliminar`,
      base_version: 8,
      datos: {},
    });
    await p.cola.confirmar(baja, {
      resultados: [
        resultado(borrarOp, { ...fila.datos, version: 9, eliminado_en: new Date().toISOString() }),
      ],
    });
    expect(await repo.obtener(fila.id)).toBeUndefined();
    expect(await p.base.outbox.count()).toBe(0);
  });

  it(`${caso.entidad}: un conflicto conserva la propuesta, muestra servidor y bloquea la operación dependiente`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    await confirmarPadre(p);
    const paquete = await envio(p.cola);
    await repo.editar(fila.id, { ...caso.cambio, version: 1 }, 1);
    const op = paquete.operaciones[0];
    if (!op) throw new Error('Falta la operación.');
    await p.cola.confirmar(paquete, { resultados: [resultado(op, fila.datos, 'conflicto')] });
    const pendientes = await p.base.outbox.toArray();
    expect(pendientes[0]).toMatchObject({
      estado: 'error',
      incidencia: { tipo: 'conflicto' },
      datos: op.datos,
    });
    expect(pendientes[1]?.depende_de).toBe(op.op_id);
    expect((await repo.obtener(fila.id))?.datos).toEqual(fila.datos);
    expect(await p.cola.preparar()).toBeNull();
  });

  it(`${caso.entidad}: no adopta otra empresa, otro padre o versión inconsistente y revierte la confirmación`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    await confirmarPadre(p);
    const paquete = await envio(p.cola);
    const op = paquete.operaciones[0];
    if (!op) throw new Error('Falta la operación.');
    for (const cambios of [
      { empresa_id: crearId() },
      { cliente_id: crearId() },
      { id: crearId() },
    ]) {
      await expect(
        p.cola.confirmar(paquete, { resultados: [resultado(op, { ...fila.datos, ...cambios })] }),
      ).rejects.toThrow(ErrorColaSync);
      expect(await p.base.outbox.count()).toBe(1);
    }
    const invalido = { ...resultado(op, fila.datos), version: 2 };
    await expect(p.cola.confirmar(paquete, { resultados: [invalido] })).rejects.toThrow(
      ErrorColaSync,
    );
    expect(await repo.obtener(fila.id)).toEqual(fila);
  });

  it(`${caso.entidad}: conserva una baja heredada y su marca al confirmar una respuesta push histórica`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    await confirmarPadre(p);
    const paquete = await envio(p.cola);
    const op = paquete.operaciones[0];
    if (!op) throw new Error('Falta la operación.');
    const marca = '2026-10-19T12:00:00.000001Z';
    await p.base.remotos.put({
      empresa_id: p.contexto.empresa_id,
      entidad: caso.entidad,
      id: fila.id,
      version: 1,
      accion: 'delete',
      datos: null,
      marca,
    });
    await p.cola.confirmar(paquete, { resultados: [resultado(op, { ...fila.datos, version: 2 })] });
    expect(await repo.obtener(fila.id)).toBeUndefined();
    expect((await p.base.remotos.get([p.contexto.empresa_id, caso.entidad, fila.id]))?.marca).toBe(
      marca,
    );
    await p.base.meta.put({ clave: 'sync:cursor', valor: 'checkpoint-sintetico' });
    const descargas = new DescargasLocales(p.base, p.contexto);
    await descargas.aplicar(await descargas.iniciar('pull'), {
      cambios: [
        {
          entidad: caso.entidad,
          id: fila.id,
          version: 2,
          accion: 'upsert',
          datos: { ...fila.datos, version: 2 },
          marca: '2026-10-19T12:00:00.000002Z',
        },
      ],
      siguiente_cursor: null,
      cursor: 'final-sintetico',
    });
    expect((await repo.obtener(fila.id))?.version_servidor).toBe(2);
  });

  it(`${caso.entidad}: valida revisiones locales y cuerpos estrictos sin cambiar cola ni trasladar el padre`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    expect(() => repo.crear(p.padre.id, { ...caso.entrada, empresa_id: crearId() })).toThrow();
    expect(() =>
      repo.editar(fila.id, { ...caso.cambio, version: 1, cliente_id: crearId() }, 1),
    ).toThrow();
    await expect(repo.editar(fila.id, { ...caso.cambio, version: 2 }, 1)).rejects.toThrow(
      ErrorEscrituraLocal,
    );
    await expect(repo.borrar(fila.id, 9)).rejects.toThrow(ErrorEscrituraLocal);
    expect(await p.base.outbox.count()).toBe(2);
  });

  it(`${caso.entidad}: error del padre impide enviar hijos y un reintento transitorio conserva op_id`, async () => {
    const p = await preparar();
    const repo = new caso.clase(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, caso.entrada);
    const padreOp = (await p.base.outbox.toArray())[0];
    if (!padreOp?.orden) throw new Error('Falta el padre.');
    await p.base.outbox.put({ ...padreOp, estado: 'error' });
    expect(await p.cola.preparar()).toBeNull();
    await p.base.outbox.put({ ...padreOp, estado: 'pendiente' });
    await confirmarPadre(p);
    const paquete = await envio(p.cola);
    for (let i = 0; i < 4; i++) {
      const actual = i === 0 ? paquete : await envio(p.cola);
      await p.cola.interrumpir(actual);
    }
    const revision = new RevisionPendientes(p.base, p.contexto);
    const resumen = (await revision.listar()).filas[0];
    expect(resumen?.titulo).toBe(
      caso.entidad === 'contacto' ? 'Crear contacto' : 'Crear dirección',
    );
    expect(resumen?.reintentable).toBe(true);
    if (!resumen) throw new Error('Falta el resumen.');
    expect(await revision.reintentar(resumen.orden, resumen.op_id)).toBe(true);
    expect((await envio(p.cola)).operaciones[0]?.op_id).toBe(paquete.operaciones[0]?.op_id);
    expect((await repo.obtener(fila.id))?.estado_sync).toBe('pendiente');
  });
}

for (const restriccion of [
  'sin_sesion',
  'solo_lectura',
  'sin_crm',
  'sin_editar',
  'ajeno',
  'bloqueado',
  'baja',
  'epoca',
  'cerrada',
])
  it(`la escritura local de relaciones rechaza ${restriccion} sin efectos parciales`, async () => {
    const p = await preparar();
    const repo = new RepositorioContactos(p.base, p.contexto);
    const fila = await repo.crear(p.padre.id, casos[0].entrada);
    if (restriccion === 'sin_sesion') await p.base.meta.delete('sesion:lectura');
    if (restriccion === 'solo_lectura') await acceso(p.base, p.contexto, { modo: 'lectura' });
    if (restriccion === 'sin_crm') await acceso(p.base, p.contexto, { crm: false });
    if (restriccion === 'sin_editar') await acceso(p.base, p.contexto, { editar: false });
    if (restriccion === 'ajeno') {
      await acceso(p.base, p.contexto, { rol: 'vendedor', alcance: 'propios' });
      await p.base
        .entidad('cliente')
        .put({ ...p.padre, datos: { ...p.padre.datos, responsable_id: null } });
    }
    if (restriccion === 'bloqueado')
      await p.base
        .entidad('cliente')
        .put({ ...p.padre, datos: { ...p.padre.datos, bloqueado_en: new Date().toISOString() } });
    if (restriccion === 'baja') await p.clientes.borrar(p.padre.id, 1);
    if (restriccion === 'epoca') await acceso(p.base, { ...p.contexto, epoca: crearId() });
    if (restriccion === 'cerrada') await p.base.cerrarSesion();
    const antes = await p.base.outbox.toArray();
    for (const accion of [
      () => repo.crear(p.padre.id, casos[0].entrada),
      () => repo.editar(fila.id, { nombre: 'No guardar', version: 1 }, 1),
      () => repo.borrar(fila.id, 1),
    ])
      await expect(accion()).rejects.toThrow(
        restriccion === 'cerrada' ? ErrorContextoLocal : ErrorEscrituraLocal,
      );
    expect(await p.base.outbox.toArray()).toEqual(antes);
  });
