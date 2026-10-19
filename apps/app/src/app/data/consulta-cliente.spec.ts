import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { Dexie } from 'dexie';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, notaSchema, cotizacionSchema, type Nota, type Cotizacion } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { ConsultaCliente } from './consulta-cliente.js';
const bases: BaseLocal[] = [];
const originales = { ...Dexie.dependencies };
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, originales);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal(`prueba-consulta-${crearId()}`, opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno();
  const s = acceso.sesion();
  if (!s) throw new Error('Faltan datos sintéticos.');
  const { perfil, suscripcion } = structuredClone(s);
  const datos = new DatosSesion(base);
  const ambito = await datos.preparar(perfil, suscripcion);
  const repo = new RepositorioClientes(base, ambito.contexto);
  const cliente = await repo.crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const comunes = {
    empresa_id: perfil.empresa.id,
    creado_en: '2026-10-19T12:00:00Z',
    actualizado_en: '2026-10-19T12:00:00Z',
    creado_por: perfil.membresia.id,
    actualizado_por: perfil.membresia.id,
    version: 1,
    eliminado_en: null,
    cliente_id: cliente.id,
  };
  const nota = (cambios: Partial<Nota> = {}) =>
    notaSchema.parse({
      ...comunes,
      id: crearId(),
      autor_id: perfil.membresia.id,
      oportunidad_id: null,
      contenido: 'Nota sintética\nSegunda línea <b>texto</b>',
      fijada: false,
      ...cambios,
    });
  const cotizacion = (cambios: Partial<Cotizacion> = {}) =>
    cotizacionSchema.parse({
      ...comunes,
      id: crearId(),
      folio: 'COT-000001',
      folio_local: null,
      vendedor_id: perfil.membresia.id,
      subtotal: '999999999999.98',
      descuento_total: '0.00',
      impuestos_total: '0.01',
      total: '999999999999.99',
      oportunidad_id: null,
      estado: 'enviada',
      fecha_emision: '2026-10-19',
      vigencia_hasta: null,
      moneda: 'MXN',
      condiciones: null,
      notas_internas: 'Dato privado de ventas',
      pdf_archivo_id: null,
      enviada_en: null,
      aceptada_en: null,
      ...cambios,
    });
  await base.meta.put({
    clave: 'sync:entidades',
    valor: JSON.stringify(['cliente', 'nota', 'cotizacion', 'pedido', 'nota_venta']),
  });
  const guardarNota = (n: Nota, pendiente = false) =>
    base.entidad('nota').put({
      empresa_id: n.empresa_id,
      id: n.id,
      datos: n,
      version_servidor: 1,
      revision_local: 1,
      estado_sync: pendiente ? 'pendiente' : 'sincronizado',
      eliminado_en: n.eliminado_en,
    });
  const guardarCotizacion = (c: Cotizacion, pendiente = false) =>
    base.entidad('cotizacion').put({
      empresa_id: c.empresa_id,
      id: c.id,
      datos: c,
      version_servidor: 1,
      revision_local: 1,
      estado_sync: pendiente ? 'pendiente' : 'sincronizado',
      eliminado_en: c.eliminado_en,
    });
  return {
    base,
    acceso,
    perfil,
    suscripcion,
    datos,
    repo,
    cliente,
    nota,
    cotizacion,
    guardarNota,
    guardarCotizacion,
    lector: new ConsultaCliente(datos, acceso, cliente.id),
  };
}
it('distingue entidad no descargada de lista disponible vacía', async () => {
  const { base, lector } = await preparar();
  expect(await lector.listar('nota')).toMatchObject({ estado: 'disponible', notas: [] });
  await base.meta.delete('sync:entidades');
  expect(await lector.listar('nota')).toMatchObject({ estado: 'sin_descarga', notas: [] });
  await base.meta.put({ clave: 'sync:entidades', valor: '["entidad_desconocida"]' });
  await expect(lector.listar('nota')).rejects.toThrow('descarga local');
});
it('publica solo notas activas del padre y empresa con contenido como texto', async () => {
  const { lector, nota, guardarNota } = await preparar();
  const valida = nota({ fijada: true });
  await guardarNota(valida, true);
  await guardarNota(nota({ cliente_id: crearId() }));
  await guardarNota(nota({ empresa_id: crearId() }));
  await guardarNota(nota({ eliminado_en: '2026-10-19T13:00:00Z' }));
  const p = await lector.listar('nota');
  expect(p.notas).toEqual([
    {
      id: valida.id,
      contenido: valida.contenido,
      fecha: valida.actualizado_en,
      fijada: true,
      pendiente: true,
    },
  ]);
  expect(JSON.stringify(p)).not.toContain('autor_id');
});
it('pagina notas y documentos en grupos de 50 sin duplicar registros', async () => {
  const { lector, nota, guardarNota, cotizacion, guardarCotizacion } = await preparar();
  for (let i = 0; i < 52; i++) {
    await guardarNota(nota());
    await guardarCotizacion(cotizacion());
  }
  for (const entidad of ['nota', 'cotizacion'] as const) {
    const primera = await lector.listar(entidad);
    const segunda = await lector.listar(entidad, primera.siguiente);
    const filas =
      entidad === 'nota'
        ? [...primera.notas, ...segunda.notas]
        : [...primera.documentos, ...segunda.documentos];
    expect(primera.siguiente).not.toBeNull();
    expect(filas).toHaveLength(52);
    expect(new Set(filas.map((f) => f.id)).size).toBe(52);
    expect(segunda.siguiente).toBeNull();
  }
});
it('proyecta importes exactos y borrador local sin exponer notas internas de ventas', async () => {
  const { lector, guardarCotizacion, cotizacion } = await preparar();
  await guardarCotizacion(cotizacion({ folio_local: 'LOCAL-1', estado: 'borrador' }), true);
  const p = await lector.listar('cotizacion');
  expect(p.documentos[0]).toMatchObject({
    total: '999999999999.99',
    folio: 'Borrador local',
    pendiente: true,
  });
  expect(JSON.stringify(p)).not.toContain('Dato privado de ventas');
});
it('comprueba capacidad y permiso vigentes aunque exista una copia completa', async () => {
  const { lector, guardarCotizacion, cotizacion, acceso, perfil, suscripcion } = await preparar();
  await guardarCotizacion(cotizacion());
  suscripcion.capacidades = ['crm'];
  acceso.confirmar(perfil, suscripcion);
  expect(await lector.listar('cotizacion')).toMatchObject({
    estado: 'sin_capacidad',
    documentos: [],
  });
  suscripcion.capacidades.push('ventas');
  perfil.permisos = perfil.permisos.filter((p) => p.clave !== 'ventas.ver');
  acceso.confirmar(perfil, suscripcion);
  expect(await lector.listar('cotizacion')).toMatchObject({
    estado: 'sin_permiso',
    documentos: [],
  });
  expect((await lector.listar('nota')).estado).toBe('disponible');
});
it('limita documentos al vendedor cuando el permiso tiene alcance propio', async () => {
  const { lector, guardarCotizacion, cotizacion, acceso, perfil, suscripcion } = await preparar();
  await guardarCotizacion(cotizacion());
  await guardarCotizacion(cotizacion({ vendedor_id: crearId() }));
  perfil.permisos = perfil.permisos.map((p) =>
    p.clave === 'ventas.ver' ? { ...p, alcance: 'propios' } : p,
  );
  acceso.confirmar(perfil, suscripcion);
  expect((await lector.listar('cotizacion')).documentos).toHaveLength(1);
});
it('caja no obtiene notas ni documentos de una ficha completa guardada anteriormente', async () => {
  const { lector, acceso, perfil, suscripcion } = await preparar();
  perfil.membresia.rol = 'caja_almacen';
  acceso.confirmar(perfil, suscripcion);
  await expect(lector.listar('nota')).rejects.toThrow('No hay acceso a esta consulta');
  await expect(lector.listar('nota_venta')).rejects.toThrow('No hay acceso a esta consulta');
});
it('contador consulta documentos con ventas.ver sin recibir permisos de escritura', async () => {
  const { lector, acceso, perfil, suscripcion, guardarCotizacion, cotizacion } = await preparar();
  await guardarCotizacion(cotizacion());
  perfil.membresia.rol = 'contador';
  perfil.permisos = [
    { clave: 'clientes.ver', alcance: 'todos' },
    { clave: 'ventas.ver', alcance: 'todos' },
  ];
  acceso.confirmar(perfil, suscripcion);
  expect((await lector.listar('cotizacion')).documentos).toHaveLength(1);
  expect(acceso.permite({ permiso: 'ventas.emitir' })).toBe(false);
});
it('invalidar contexto, bloquear al padre o cambiar su responsable retira la consulta', async () => {
  const { lector, acceso, perfil, suscripcion, base, cliente, repo, datos } = await preparar();
  perfil.permisos = [{ clave: 'clientes.ver', alcance: 'propios' }];
  acceso.confirmar(perfil, suscripcion);
  await repo.editar(cliente.id, { version: 1, responsable_id: crearId() }, 1);
  await expect(lector.listar('nota')).rejects.toThrow('No hay acceso');
  perfil.permisos = [{ clave: 'clientes.ver', alcance: 'todos' }];
  acceso.confirmar(perfil, suscripcion);
  await base
    .entidad('cliente')
    .put({ ...cliente, datos: { ...cliente.datos, bloqueado_en: '2026-10-19T13:00:00Z' } });
  await expect(lector.listar('nota')).rejects.toThrow('No hay acceso');
  await datos.limpiar();
  await expect(lector.listar('nota')).rejects.toThrow('acceso local cambió');
});
it('rechaza un sobre cuyo identificador no coincide con sus datos', async () => {
  const { lector, base, guardarNota, nota } = await preparar();
  const n = nota();
  await guardarNota(n);
  await base.entidad('nota').update([n.empresa_id, n.id], { datos: { ...n, id: crearId() } });
  await expect(lector.listar('nota')).rejects.toThrow('comprobar el registro');
});
it('liveQuery actualiza la consulta al descargar una nota nueva', async () => {
  const { lector, nota, guardarNota } = await preparar();
  const recibir = vi.fn();
  const error = vi.fn();
  const retirar = lector.observar('nota', null, recibir, error);
  try {
    await vi.waitFor(() => {
      expect(error.mock.calls).toEqual([]);
      expect(recibir).toHaveBeenCalled();
    });
    await guardarNota(nota({ contenido: 'Nueva descarga sintética' }));
    await vi.waitFor(() => expect(recibir.mock.lastCall?.[0].notas).toHaveLength(1));
    expect(error).not.toHaveBeenCalled();
  } finally {
    retirar();
  }
});
it('restaurar lectura sin red conserva la zona de la empresa para las fechas de notas', async () => {
  const { datos, acceso, perfil, suscripcion, guardarNota, nota, cliente } = await preparar();
  perfil.empresa.zona_horaria = 'America/Tijuana';
  acceso.confirmar(perfil, suscripcion);
  await datos.preparar(perfil, suscripcion);
  await guardarNota(nota({ actualizado_en: '2026-10-19T01:00:00Z' }));
  const local = await datos.restaurarLectura();
  if (!local) throw new Error('Falta la sesión de consulta.');
  acceso.confirmarLocal(local);
  const p = await new ConsultaCliente(datos, acceso, cliente.id).listar('nota');
  expect(p.zona_horaria).toBe('America/Tijuana');
  expect(p.notas[0]?.fecha).toBe('2026-10-19T01:00:00Z');
});
