import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import {
  crearId,
  almacenSchema,
  productoRespuestaSchema,
  existenciaSchema,
  unidadMedidaSchema,
} from 'shared';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { ExistenciasLocales, type ConsultaExistencias } from './existencias-locales.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
const bases: BaseLocal[] = [],
  originales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
  Object.assign(Dexie.dependencies, originales);
});
const consulta: ConsultaExistencias = {
  almacen_id: null,
  busqueda: '',
  orden: 'nombre-asc',
  despues: null,
};
async function preparar(cantidad = 123) {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('existencias-' + crearId(), opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno(),
    s = acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  const { perfil, suscripcion } = structuredClone(s),
    datos = new DatosSesion(base),
    ambito = await datos.preparar(perfil, suscripcion);
  const comun = {
    empresa_id: perfil.empresa.id,
    creado_en: '2026-10-25T18:00:00Z',
    actualizado_en: '2026-10-25T18:00:00Z',
    eliminado_en: null,
    creado_por: perfil.membresia.id,
    actualizado_por: perfil.membresia.id,
    version: 1,
  };
  const almacen = almacenSchema.parse({
      ...comun,
      id: crearId(),
      nombre: 'Almacén sintético',
      es_principal: true,
      activo: true,
    }),
    unidad = unidadMedidaSchema.parse({
      id: crearId(),
      clave_sat: 'H87',
      nombre: 'Pieza',
      abreviatura: 'Pza',
    });
  const sobre = {
    empresa_id: perfil.empresa.id,
    revision_local: 1,
    version_servidor: 1,
    estado_sync: 'sincronizado' as const,
    eliminado_en: null,
  };
  await base.entidad('almacen').put({ ...sobre, id: almacen.id, datos: almacen });
  await base.entidad('unidad_medida').put({ ...sobre, id: unidad.id, datos: unidad });
  const productos = Array.from({ length: cantidad }, (_, i) =>
    productoRespuestaSchema.parse({
      ...comun,
      id: crearId(),
      tipo: 'producto',
      sku: 'SINT-' + i,
      codigo_barras: '000' + i,
      nombre: 'Artículo ' + i,
      descripcion: null,
      categoria_id: null,
      unidad_id: unidad.id,
      impuesto_id: crearId(),
      precio_venta: '10.01',
      precio_incluye_iva: false,
      costo: '2.01',
      controla_inventario: true,
      stock_minimo: '1.000',
      clave_prod_serv_sat: null,
      imagen_archivo_id: null,
      activo: true,
    }),
  );
  await base.entidad('producto').bulkPut(productos.map((p) => ({ ...sobre, id: p.id, datos: p })));
  for (const [i, c] of ['0.001', '-0.001', '1.000'].entries()) {
    const p = productos[i];
    if (!p) continue;
    const e = existenciaSchema.parse({
      ...comun,
      id: crearId(),
      almacen_id: almacen.id,
      producto_id: p.id,
      cantidad: c,
    });
    await base.entidad('existencia').put({ ...sobre, id: e.id, datos: e });
  }
  await base.meta.bulkPut([
    { clave: 'sync:cursor', valor: 'cursor-sintetico' },
    {
      clave: 'sync:entidades',
      valor: JSON.stringify(['producto', 'almacen', 'existencia', 'unidad_medida']),
    },
  ]);
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    ambito,
    almacen,
    unidad,
    productos,
    comun,
    sobre,
    lista: new ExistenciasLocales(datos, acceso),
  };
}
it('pagina 123 productos en ambos órdenes, con ceros comprobados y sin costos', async () => {
  const p = await preparar();
  for (const orden of ['nombre-asc', 'nombre-desc', 'cantidad-asc', 'cantidad-desc'] as const) {
    const a = await p.lista.listar({ ...consulta, orden }),
      b = await p.lista.listar({ ...consulta, orden, despues: a.siguiente }),
      c = await p.lista.listar({ ...consulta, orden, despues: b.siguiente });
    expect([a.filas.length, b.filas.length, c.filas.length]).toEqual([50, 50, 23]);
    expect(new Set([...a.filas, ...b.filas, ...c.filas].map((f) => f.producto_id)).size).toBe(123);
    expect(a.total).toBe(123);
    expect(c.siguiente).toBeNull();
    expect(JSON.stringify(a)).not.toContain('costo');
  }
  const a = await p.lista.listar(consulta);
  expect(a.listo).toBe(true);
  expect(a.incompleta).toBe(false);
  expect(a.filas[0]?.cantidad).toBe('0.001');
  expect(a.filas[0]?.unidad).toBe('Pza');
  expect(a.filas[3]?.cantidad).toBe('0.000');
  expect(await p.base.outbox.count()).toBe(0);
});
it('filtra alertas antes de paginar y conserva aviso por cantidades desconocidas', async () => {
  const p = await preparar();
  const a = await p.lista.listar({ ...consulta, solo_alertas: true }),
    b = await p.lista.listar({ ...consulta, solo_alertas: true, despues: a.siguiente });
  expect(a.total).toBe(122);
  expect(a.filas).toHaveLength(50);
  expect(b.filas).toHaveLength(50);
  expect([...a.filas, ...b.filas].some((f) => f.cantidad === '1.000')).toBe(false);
  const r = p.productos[1];
  if (!r) throw new Error('Falta producto.');
  await p.base
    .entidad('producto')
    .put({ ...p.sobre, id: r.id, datos: { ...r, stock_minimo: null } });
  expect(
    (await p.lista.listar({ ...consulta, solo_alertas: true, busqueda: 'SINT-1' })).filas.some(
      (f) => f.negativa,
    ),
  ).toBe(true);
  await p.base.meta.put({ clave: 'sync:descarga', valor: 'descarga sintética' });
  const incompleta = await p.lista.listar({ ...consulta, solo_alertas: true });
  expect(incompleta.total).toBe(2);
  expect(incompleta.incompleta).toBe(true);
});
it('no fabrica ceros antes del bootstrap ni al interrumpir una descarga', async () => {
  const p = await preparar(5);
  await p.base.meta.delete('sync:cursor');
  expect((await p.lista.listar(consulta)).filas).toEqual([]);
  expect((await p.lista.listar(consulta)).listo).toBe(false);
  await p.base.meta.put({ clave: 'sync:cursor', valor: 'cursor-sintetico' });
  await p.base.meta.put({ clave: 'sync:descarga', valor: 'descarga-en-curso' });
  const a = await p.lista.listar(consulta);
  expect(a.actualizando).toBe(true);
  expect(a.incompleta).toBe(true);
  expect(a.filas[0]?.cantidad).toBe('0.001');
  expect(a.filas[3]?.cantidad).toBeNull();
});
it('un producto todavía local o un retiro conocido no se interpreta como cero', async () => {
  const p = await preparar(5),
    ultimo = p.productos.at(-1);
  if (!ultimo) throw new Error('Falta producto.');
  await p.base.entidad('producto').put({
    ...p.sobre,
    id: ultimo.id,
    datos: ultimo,
    version_servidor: null,
    estado_sync: 'pendiente',
  });
  expect(
    (await p.lista.listar({ ...consulta, busqueda: ultimo.sku ?? '' })).filas[0]?.cantidad,
  ).toBeNull();
  await p.base.remotos.put({
    empresa_id: p.perfil.empresa.id,
    entidad: 'existencia',
    id: crearId(),
    accion: 'delete',
    datos: null,
    version: 2,
  });
  expect((await p.lista.listar(consulta)).filas[3]?.cantidad).toBeNull();
});
it('distingue bajo mínimo, negativo e igualdad y busca fuera de la primera página', async () => {
  const p = await preparar(),
    a = await p.lista.listar(consulta);
  expect(a.filas[0]?.bajo_minimo).toBe(true);
  expect(a.filas[1]?.negativa).toBe(true);
  expect(a.filas[2]?.bajo_minimo).toBe(false);
  const ultimo = p.productos.at(-1);
  if (!ultimo) throw new Error('Falta producto.');
  await p.base
    .entidad('producto')
    .put({ ...p.sobre, id: ultimo.id, datos: { ...ultimo, nombre: 'Café sintético' } });
  expect(
    (await p.lista.listar({ ...consulta, busqueda: 'cafe SINT-122' })).filas[0]?.producto_id,
  ).toBe(ultimo.id);
});
it('valida almacén y cursor y no mezcla sus cantidades', async () => {
  const p = await preparar(4),
    otro = almacenSchema.parse({
      ...p.almacen,
      id: crearId(),
      nombre: 'Otro almacén',
      es_principal: false,
    });
  await p.base.entidad('almacen').put({ ...p.sobre, id: otro.id, datos: otro });
  const a = await p.lista.listar(consulta),
    b = await p.lista.listar({ ...consulta, almacen_id: otro.id });
  expect(b.filas.every((f) => f.cantidad === '0.000')).toBe(true);
  await expect(p.lista.listar({ ...consulta, almacen_id: crearId() })).rejects.toThrow('almacén');
  await expect(
    p.lista.listar({ ...consulta, almacen_id: otro.id, despues: a.filas[0] ?? null }),
  ).rejects.toThrow('cursor');
});
it('recupera por identificador un producto fuera de la primera página', async () => {
  const p = await preparar(),
    producto = p.productos.at(-1);
  if (!producto) throw new Error('Falta producto.');
  const d = await p.lista.listar({ ...consulta, producto_id: producto.id });
  expect(d.total).toBe(1);
  expect(d.filas[0]?.producto_id).toBe(producto.id);
});
it.each(['producto', 'existencia'] as const)(
  'una copia de %s de otra empresa impide publicar la página',
  async (entidad) => {
    const p = await preparar(1);
    if (entidad === 'producto') {
      const r = p.productos[0];
      if (!r) throw new Error('Falta producto.');
      await p.base
        .entidad('producto')
        .put({ ...p.sobre, id: r.id, datos: { ...r, empresa_id: crearId() } });
    } else {
      const r = await p.base.entidad('existencia').toCollection().first();
      if (!r) throw new Error('Falta existencia.');
      await p.base
        .entidad('existencia')
        .put({ ...r, datos: { ...r.datos, empresa_id: crearId() } });
    }
    await expect(p.lista.listar(consulta)).rejects.toThrow('comprobar');
  },
);
it('rechaza duplicados y metadatos de descarga inválidos', async () => {
  const p = await preparar(1),
    r = await p.base.entidad('existencia').toCollection().first();
  if (!r) throw new Error('Falta existencia.');
  const id = crearId();
  await p.base.entidad('existencia').put({ ...r, id, datos: { ...r.datos, id } });
  await expect(p.lista.listar(consulta)).rejects.toThrow('dos copias');
  await p.base.entidad('existencia').delete([r.empresa_id, id]);
  await p.base.meta.put({
    clave: 'sync:entidades',
    valor: JSON.stringify(['producto', 'almacen', 'existencia', 'unidad_medida', 'inventada']),
  });
  await expect(p.lista.listar(consulta)).rejects.toThrow('descarga');
});
it('la consulta funciona con lectura local y se retira al perder capacidad o contexto', async () => {
  const p = await preparar(4);
  p.acceso.confirmarLocal({
    usuario: { id: p.perfil.usuario.id },
    empresa: { id: p.perfil.empresa.id },
    membresia: p.perfil.membresia,
    permisos: p.perfil.permisos,
    capacidades: p.suscripcion.capacidades,
    modo: 'lectura',
    verificada_en: '2026-10-25T18:00:00Z',
  });
  expect((await p.lista.listar(consulta)).total).toBe(4);
  p.acceso.confirmar(p.perfil, {
    ...p.suscripcion,
    capacidades: p.suscripcion.capacidades.filter((c) => c !== 'inventario'),
  });
  await expect(p.lista.listar(consulta)).rejects.toThrow('acceso');
  p.acceso.confirmar(p.perfil, p.suscripcion);
  await p.datos.limpiar();
  await expect(p.lista.listar(consulta)).rejects.toThrow('acceso');
});
it('liveQuery reacciona a existencias descargadas sin crear operaciones', async () => {
  const p = await preparar(1),
    recibir = vi.fn(),
    error = vi.fn(),
    retirar = p.lista.observar(consulta, recibir, error);
  try {
    await vi.waitFor(() => expect(recibir).toHaveBeenCalled());
    const r = await p.base.entidad('existencia').toCollection().first();
    if (!r) throw new Error('Falta existencia.');
    await p.base
      .entidad('existencia')
      .put({ ...r, version_servidor: 2, datos: { ...r.datos, version: 2, cantidad: '2.001' } });
    await vi.waitFor(() => expect(recibir.mock.lastCall?.[0].filas[0]?.cantidad).toBe('2.001'));
    expect(await p.base.outbox.count()).toBe(0);
    expect(error).not.toHaveBeenCalled();
  } finally {
    retirar();
  }
});
