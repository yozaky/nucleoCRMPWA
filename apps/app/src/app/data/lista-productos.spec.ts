import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, productoRespuestaSchema } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { ListaProductos, type ConsultaProductos } from './lista-productos.js';
const bases: BaseLocal[] = [];
const originales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
  Object.assign(Dexie.dependencies, originales);
});
const consulta: ConsultaProductos = {
  busqueda: '',
  activo: '',
  tipo: '',
  orden: 'nombre-asc',
  despues: null,
};
async function preparar(cantidad = 123) {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal(`lista-productos-${crearId()}`, opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const s = acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  const { perfil, suscripcion } = structuredClone(s);
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(perfil, suscripcion);
  const filas = Array.from({ length: cantidad }, (_, i) => {
    const p = productoRespuestaSchema.parse({
      id: crearId(),
      empresa_id: perfil.empresa.id,
      creado_en: '2026-10-19T12:00:00Z',
      actualizado_en: '2026-10-19T12:00:00Z',
      eliminado_en: null,
      creado_por: perfil.membresia.id,
      actualizado_por: perfil.membresia.id,
      version: 1,
      tipo: i % 2 ? 'servicio' : 'producto',
      sku: `SKU-${i}`,
      codigo_barras: `000${i}`,
      nombre: `Producto ${i}`,
      descripcion: null,
      categoria_id: null,
      unidad_id: crearId(),
      impuesto_id: crearId(),
      precio_venta: i % 2 ? '0.01' : '999999999999.99',
      precio_incluye_iva: true,
      costo: '12.34',
      controla_inventario: false,
      stock_minimo: null,
      clave_prod_serv_sat: null,
      imagen_archivo_id: null,
      activo: i % 3 !== 0,
    });
    return {
      empresa_id: p.empresa_id,
      id: p.id,
      datos: p,
      revision_local: 1,
      version_servidor: 1,
      estado_sync: 'sincronizado' as const,
      eliminado_en: null,
    };
  });
  await base.entidad('producto').bulkPut(filas);
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    ambito,
    filas,
    lista: new ListaProductos(datos, acceso),
  };
}
it('pagina los 123 productos en ambos órdenes sin perder empates de precio o nombre', async () => {
  const { lista } = await preparar();
  for (const orden of ['nombre-asc', 'nombre-desc', 'precio-asc', 'precio-desc'] as const) {
    const a = await lista.listar({ ...consulta, orden });
    const b = await lista.listar({ ...consulta, orden, despues: a.siguiente });
    const c = await lista.listar({ ...consulta, orden, despues: b.siguiente });
    expect([a.filas.length, b.filas.length, c.filas.length]).toEqual([50, 50, 23]);
    expect(new Set([...a.filas, ...b.filas, ...c.filas].map((p) => p.id)).size).toBe(123);
    expect(c.siguiente).toBeNull();
    expect(a.total).toBe(123);
    if (orden === 'nombre-asc') expect(a.filas[0]?.nombre).toBe('Producto 0');
    if (orden === 'precio-asc') expect(a.filas[0]?.precio).toBe('0.01');
  }
});
it('busca nombre sin acentos, SKU y código de barras fuera de la primera página', async () => {
  const { lista, base, filas } = await preparar();
  const ultima = filas.at(-1);
  if (!ultima) throw new Error('Falta producto.');
  await base
    .entidad('producto')
    .put({ ...ultima, datos: { ...ultima.datos, nombre: 'Café molido' } });
  expect((await lista.listar({ ...consulta, busqueda: 'cafe molido' })).filas[0]?.id).toBe(
    ultima.id,
  );
  expect((await lista.listar({ ...consulta, busqueda: 'SKU-122' })).total).toBe(1);
  expect((await lista.listar({ ...consulta, busqueda: '000122' })).total).toBe(1);
});
it('combina tipo y estado sin fabricar existencias del inventario', async () => {
  const { lista } = await preparar();
  const p = await lista.listar({ ...consulta, tipo: 'servicio', activo: 'inactivo' });
  expect(p.total).toBe(20);
  expect(p.filas.every((p) => p.tipo === 'servicio' && !p.activo)).toBe(true);
  expect(JSON.stringify(p)).not.toContain('existencia');
});
it('retira costo aunque quede una copia completa en caché y diferencia null de no autorizado', async () => {
  const { lista, base, filas, acceso, perfil, suscripcion } = await preparar(1);
  const p = filas[0];
  if (!p) throw new Error('Falta producto.');
  expect((await lista.listar(consulta)).filas[0]?.costo).toBe('12.34');
  await base.entidad('producto').put({ ...p, datos: { ...p.datos, costo: null } });
  expect((await lista.listar(consulta)).filas[0]?.costo).toBeNull();
  perfil.permisos = perfil.permisos.filter((p) => p.clave !== 'costos.ver');
  acceso.confirmar(perfil, suscripcion);
  expect(Object.hasOwn((await lista.listar(consulta)).filas[0] ?? {}, 'costo')).toBe(false);
});
it('excluye bajas y otra empresa aunque los identificadores sean conocidos', async () => {
  const { lista, base, filas } = await preparar(2);
  const p = filas[0];
  if (!p) throw new Error('Falta producto.');
  await base.entidad('producto').put({ ...p, eliminado_en: '2026-10-19T13:00:00Z' });
  const empresa_id = crearId();
  const id = crearId();
  await base
    .entidad('producto')
    .put({ ...p, id, empresa_id, datos: { ...p.datos, id, empresa_id } });
  expect((await lista.listar(consulta)).total).toBe(1);
});
it('el catálogo funciona con CRM sin el módulo inventario y se retira al revocar permiso/capacidad', async () => {
  const { lista, acceso, perfil, suscripcion } = await preparar(1);
  suscripcion.capacidades = ['crm'];
  acceso.confirmar(perfil, suscripcion);
  expect((await lista.listar(consulta)).total).toBe(1);
  suscripcion.capacidades = [];
  acceso.confirmar(perfil, suscripcion);
  await expect(lista.listar(consulta)).rejects.toThrow('acceso a los productos');
  suscripcion.capacidades = ['crm'];
  perfil.permisos = [];
  acceso.confirmar(perfil, suscripcion);
  await expect(lista.listar(consulta)).rejects.toThrow('acceso a los productos');
});
it('rechaza contexto retirado o una fila con empresa/id inconsistente', async () => {
  const { lista, base, filas, datos } = await preparar(1);
  const p = filas[0];
  if (!p) throw new Error('Falta producto.');
  await base.entidad('producto').put({ ...p, datos: { ...p.datos, empresa_id: crearId() } });
  expect(await base.entidad('producto').count()).toBe(1);
  expect((await base.entidad('producto').get([p.empresa_id, p.id]))?.datos.empresa_id).not.toBe(
    p.empresa_id,
  );
  await expect(lista.listar(consulta)).rejects.toThrow('comprobar el producto');
  await datos.limpiar();
  await expect(lista.listar(consulta)).rejects.toThrow('acceso a los productos');
});
it('actualiza liveQuery al descargar un cambio sin crear operaciones de escritura', async () => {
  const { lista, base, filas } = await preparar(1);
  const p = filas[0];
  if (!p) throw new Error('Falta producto.');
  const recibir = vi.fn();
  const error = vi.fn();
  const retirar = lista.observar(consulta, recibir, error);
  try {
    await vi.waitFor(() => expect(recibir).toHaveBeenCalled());
    await base
      .entidad('producto')
      .put({ ...p, datos: { ...p.datos, nombre: 'Nombre actualizado' } });
    await vi.waitFor(() =>
      expect(recibir.mock.lastCall?.[0].filas[0]?.nombre).toBe('Nombre actualizado'),
    );
    expect(await base.outbox.count()).toBe(0);
    expect(error).not.toHaveBeenCalled();
  } finally {
    retirar();
  }
});
