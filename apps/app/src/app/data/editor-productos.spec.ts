import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { crearId, productoRespuestaSchema } from 'shared';
import type { ApiClient } from '../core/api-client.js';
import { ApiError } from '../core/api-error.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { EditorProductos } from './editor-productos.js';
const bases: BaseLocal[] = [];
it('sube imagen multipart con versión y nunca añade producto a la cola', async () => {
  const c = await preparar();
  const f = new File(['sintético'], 'producto.jpg', { type: 'image/jpeg' });
  await c.editor.cargarImagen(c.producto, f);
  const llamada = c.request.mock.calls[0] as unknown as [
    string,
    string,
    unknown,
    { body: FormData },
  ];
  expect(llamada[0]).toBe('POST');
  expect(llamada[1]).toBe(`/productos/${c.producto.id}/imagen`);
  expect(llamada[3].body.get('version')).toBe('7');
  expect(llamada[3].body.get('imagen')).toBeInstanceOf(File);
  expect(await c.base.outbox.count()).toBe(0);
});
it('elimina con la versión conocida y rechaza una respuesta que no retire el producto', async () => {
  const c = await preparar();
  await expect(c.editor.eliminar(c.producto)).rejects.toThrow(
    'No se pudo comprobar la eliminación',
  );
  c.request.mockReturnValueOnce(
    of({
      ...c.producto,
      activo: false,
      eliminado_en: '2026-10-19T13:00:00Z',
    }),
  );
  await c.editor.eliminar(c.producto);
  expect(c.request).toHaveBeenLastCalledWith(
    'DELETE',
    `/productos/${c.producto.id}`,
    productoRespuestaSchema,
    { body: { version: c.producto.version }, silenciosa: true },
  );
  expect(await c.base.outbox.count()).toBe(0);
});
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});
async function preparar() {
  const base = new BaseLocal(`editor-productos-${crearId()}`, {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const datos = new DatosSesion(base);
  const acceso = crearAccesoDiseno();
  const s = acceso.sesion();
  if (!s) throw new Error('Falta sesión sintética.');
  await datos.preparar(s.perfil, s.suscripcion);
  const entrada = {
    tipo: 'producto',
    nombre: 'Café',
    unidad_id: crearId(),
    impuesto_id: crearId(),
    precio_venta: '0.01',
    precio_incluye_iva: true,
    controla_inventario: false,
    activo: true,
    costo: '12.34',
  };
  const producto = productoRespuestaSchema.parse({
    ...entrada,
    id: crearId(),
    empresa_id: s.perfil.empresa.id,
    creado_en: '2026-10-19T12:00:00Z',
    actualizado_en: '2026-10-19T12:00:00Z',
    eliminado_en: null,
    creado_por: null,
    actualizado_por: null,
    version: 7,
    sku: null,
    codigo_barras: null,
    descripcion: null,
    categoria_id: null,
    stock_minimo: null,
    clave_prod_serv_sat: '12345678',
    imagen_archivo_id: crearId(),
  });
  const request = vi.fn(() => of(producto));
  let enLinea = true;
  const editor = new EditorProductos(
    datos,
    acceso,
    { request } as unknown as ApiClient,
    () => enLinea,
  );
  return {
    base,
    datos,
    acceso,
    s,
    entrada,
    producto,
    request,
    editor,
    desconectar: () => {
      enLinea = false;
    },
  };
}
it('manda precios exactos, versión conocida y conserva campos no capturados sin usar cola', async () => {
  const c = await preparar();
  await c.editor.guardar(c.entrada, c.producto);
  expect(c.request).toHaveBeenCalledWith(
    'PATCH',
    `/productos/${c.producto.id}`,
    expect.anything(),
    { body: { ...c.entrada, version: 7 }, silenciosa: true },
  );
  expect(await c.base.outbox.count()).toBe(0);
  expect(await c.base.entidad('producto').count()).toBe(0);
});
it('omite costo tanto del comando como de la respuesta sin permiso aun con respuesta completa', async () => {
  const c = await preparar();
  const perfil = structuredClone(c.s.perfil);
  perfil.permisos = perfil.permisos.filter((p) => p.clave !== 'costos.ver');
  c.acceso.confirmar(perfil, c.s.suscripcion);
  const p = await c.editor.guardar(c.entrada, null);
  expect(p).not.toHaveProperty('costo');
  expect(c.request.mock.calls[0]).not.toBeUndefined();
  expect(c.request).toHaveBeenCalledWith(
    'POST',
    '/productos',
    expect.anything(),
    expect.objectContaining({ body: expect.not.objectContaining({ costo: expect.anything() }) }),
  );
});
it('no manda comandos sin conexión o permiso, ni en consulta o después de cerrar contexto', async () => {
  for (const caso of ['red', 'permiso', 'consulta', 'contexto']) {
    const c = await preparar();
    if (caso === 'red') c.desconectar();
    if (caso === 'permiso') c.acceso.limpiar();
    if (caso === 'consulta')
      c.acceso.confirmar(c.s.perfil, { ...c.s.suscripcion, modo: 'lectura' });
    if (caso === 'contexto') await c.base.meta.clear();
    await expect(c.editor.guardar(c.entrada, null)).rejects.toThrow();
    expect(c.request).not.toHaveBeenCalled();
  }
});
it('rechaza servicio con inventario y producto de otra empresa antes de HTTP', async () => {
  const c = await preparar();
  await expect(
    c.editor.guardar({ ...c.entrada, tipo: 'servicio', controla_inventario: true }, null),
  ).rejects.toThrow();
  await expect(
    c.editor.guardar(c.entrada, { ...c.producto, empresa_id: crearId() }),
  ).rejects.toThrow();
  expect(c.request).not.toHaveBeenCalled();
});
it('conserva el conflicto de versión y no aplica copias locales', async () => {
  const c = await preparar();
  const conflicto = new ApiError(409, 'VERSION_CONFLICT', 'Cambió la versión.');
  c.request.mockImplementation(() => throwError(() => conflicto));
  await expect(c.editor.guardar(c.entrada, c.producto)).rejects.toBe(conflicto);
  expect(await c.base.outbox.count()).toBe(0);
});
