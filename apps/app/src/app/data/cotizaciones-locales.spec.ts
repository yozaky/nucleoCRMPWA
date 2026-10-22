import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, actividadSchema } from 'shared';
import { ConsultaCliente } from './consulta-cliente.js';
import { CrmLocal } from './crm-local.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioCotizaciones } from './repositorio-cotizaciones.js';
import { CotizacionesLocales } from './cotizaciones-locales.js';

const bases: BaseLocal[] = [];
const dependencias = { ...Dexie.dependencies };
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, dependencias);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('lectura-cotizaciones-' + crearId(), opciones);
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
    fecha_emision: '2026-10-21',
    partidas: [
      {
        orden: 0,
        descripcion: 'Servicio sintético',
        unidad: 'servicio',
        cantidad: '1.000',
        precio_unitario: '10.00',
        precio_incluye_iva: false,
        descuento_pct: '0',
        tasa_impuesto: '0.16',
      },
    ],
  };
  return {
    base,
    acceso,
    datos,
    ambito,
    cliente,
    entrada,
    repo: new RepositorioCotizaciones(base, ambito.contexto),
    lector: new CotizacionesLocales(datos, acceso),
  };
}
it('lista y abre un borrador sin HTTP, con importes y pendientes locales', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  const lista = await p.lector.listar();
  expect(lista.disponible).toBe(true);
  expect(lista.filas[0]?.folio).toBe('Borrador local');
  expect(lista.pendientes).toEqual([fila.id]);
  const ficha = await p.lector.cargar(fila.id);
  expect(ficha?.detalle.partidas[0]?.total_partida).toBe('11.60');
  expect(ficha?.folio_local).toBe(true);
  expect(ficha?.revision_local).toBe(1);
});
it('pagina por cursor y filtra texto sin depender de acentos o mayúsculas', async () => {
  const p = await preparar();
  for (let i = 0; i < 12; i++) await p.repo.crear(p.entrada);
  const a = await p.lector.listar({ limit: 5, q: 'SINTETICO' });
  expect(a.filas).toHaveLength(5);
  expect(a.siguiente_cursor).not.toBeNull();
  const b = await p.lector.listar({ limit: 5, cursor: a.siguiente_cursor! });
  const c = await p.lector.listar({ limit: 5, cursor: b.siguiente_cursor! });
  expect(b.filas).toHaveLength(5);
  expect(c.filas).toHaveLength(2);
  expect(c.siguiente_cursor).toBeNull();
  expect(new Set([...a.filas, ...b.filas, ...c.filas].map((f) => f.id)).size).toBe(12);
  expect((await p.lector.listar({ estado: 'enviada' })).filas).toHaveLength(0);
});
it('bloqueo, retiro del cliente y borrado oficial ocultan el documento y su nombre', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  await p.base
    .entidad('cliente')
    .put({ ...p.cliente, datos: { ...p.cliente.datos, bloqueado_en: new Date().toISOString() } });
  expect(await p.lector.cargar(fila.id)).toBeNull();
  expect((await p.lector.listar()).filas).toEqual([]);
  await p.base.entidad('cliente').put(p.cliente);
  await p.base.remotos.put({
    empresa_id: p.ambito.contexto.empresa_id,
    entidad: 'cotizacion',
    id: fila.id,
    version: 1,
    accion: 'delete',
    datos: null,
  });
  expect(await p.lector.cargar(fila.id)).toBeNull();
});
it('cambiar de sesión invalida un lector retenido por una página', async () => {
  const p = await preparar();
  await p.repo.crear(p.entrada);
  p.acceso.limpiar();
  await expect(p.lector.listar()).rejects.toThrow();
});
it('la ficha del cliente consulta la copia atómica sin tratar sus partidas como campos ajenos', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.base.meta.put({ clave: 'sync:entidades', valor: '["cliente","cotizacion"]' });
  const pagina = await new ConsultaCliente(p.datos, p.acceso, p.cliente.id).listar('cotizacion');
  expect(pagina.documentos[0]).toMatchObject({
    id: f.id,
    folio: 'Borrador local',
    total: '11.60',
    pendiente: true,
  });
});
it('la actividad automática con actor nulo solo aparece para una cotización propia disponible', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  const perfil = {
    ...s.perfil,
    permisos: s.perfil.permisos.map((v) =>
      v.clave === 'ventas.ver' ? { ...v, alcance: 'propios' as const } : v,
    ),
  };
  p.acceso.confirmar(perfil, s.suscripcion);
  await p.datos.preparar(perfil, s.suscripcion);
  await p.base.entidad('cliente').put(p.cliente);
  const f = await p.repo.crear(p.entrada),
    fecha = new Date().toISOString();
  const a = actividadSchema.parse({
    id: crearId(),
    empresa_id: p.ambito.contexto.empresa_id,
    cliente_id: p.cliente.id,
    autor_id: null,
    tipo: 'documento',
    resumen: 'Cotización vencida automáticamente.',
    ref_tipo: 'cotizacion',
    ref_id: f.id,
    ocurrio_en: fecha,
    creado_en: fecha,
    actualizado_en: fecha,
    creado_por: null,
    actualizado_por: null,
    version: 1,
  });
  await p.base.entidad('actividad').put({
    id: a.id,
    empresa_id: a.empresa_id,
    datos: a,
    version_servidor: 1,
    revision_local: 0,
    estado_sync: 'sincronizado',
    eliminado_en: null,
  });
  await p.base.meta.put({ clave: 'sync:entidades', valor: '["cliente","cotizacion","actividad"]' });
  const lector = new CrmLocal(p.datos, p.acceso);
  expect((await lector.listar('actividad', p.cliente.id)).filas.map((v) => v.id)).toEqual([a.id]);
  await p.base.entidad('cotizacion').put({ ...f, datos: { ...f.datos, vendedor_id: null } });
  expect((await lector.listar('actividad', p.cliente.id)).filas).toEqual([]);
});
it('el PDF valida empresa y cliente con derechos restaurados', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada),
    s = p.acceso.sesion()!;
  p.acceso.confirmarLocal({
    ...s.perfil,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  const nuevo = new CotizacionesLocales(p.datos, p.acceso);
  expect((await nuevo.capturaPdf(f.id)).empresa.nombre).toBe('Comercial de ejemplo');
});
it('el PDF guardado usa empresa y cliente autorizados, importes exactos y omite notas internas', async () => {
  const p = await preparar();
  const f = await p.repo.crear({ ...p.entrada, notas_internas: 'RESERVADO SINTETICO' });
  const captura = await p.lector.capturaPdf(f.id);
  expect(captura.persistida).toBe(true);
  expect(captura.empresa.nombre).toBe('Comercial de ejemplo');
  expect(captura.cliente.nombre).toBe('Cliente sintético');
  expect(captura.captura.partidas[0]?.precio_unitario).toBe('10.00');
  expect(JSON.stringify(captura)).not.toContain('RESERVADO');
  await p.base.meta.put({
    clave: 'empresa:pdf',
    valor: JSON.stringify({ id: crearId(), nombre_comercial: 'Otra empresa' }),
  });
  await expect(p.lector.capturaPdf(f.id)).rejects.toThrow();
});
it('una cotización enviada o un cliente bloqueado no se imprimen como borrador local', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.base.entidad('cotizacion').put({ ...f, datos: { ...f.datos, estado: 'enviada' } });
  await expect(p.lector.capturaPdf(f.id)).rejects.toThrow();
  await p.base.entidad('cotizacion').put(f);
  await p.base
    .entidad('cliente')
    .put({ ...p.cliente, datos: { ...p.cliente.datos, bloqueado_en: new Date().toISOString() } });
  await expect(p.lector.capturaPdf(f.id)).rejects.toThrow();
});
it('un error de la cola y un estado enviado se distinguen como pendientes por revisar', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  await p.base.outbox.filter((o) => o.entidad === 'cotizacion').modify({ estado: 'error' });
  expect((await p.lector.listar()).revisar).toEqual([fila.id]);
  await p.base.outbox.filter((o) => o.entidad === 'cotizacion').modify({ estado: 'pendiente' });
  await p.base.entidad('cotizacion').put({ ...fila, datos: { ...fila.datos, estado: 'enviada' } });
  expect((await p.lector.cargar(fila.id))?.revisar).toBe(true);
});
it('la observación actualiza el detalle cuando cambia la captura guardada', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  let condiciones: string | null | undefined;
  const errores: string[] = [];
  const cerrar = p.lector.observar(
    fila.id,
    (f) => {
      condiciones = f?.detalle.cotizacion.condiciones;
    },
    (error) => errores.push(String(error)),
  );
  try {
    await vi.waitFor(() => {
      expect(errores).toEqual([]);
      expect(condiciones).toBeNull();
    });
    await p.repo.editar(
      fila.id,
      { ...p.entrada, condiciones: 'Captura actualizada.' },
      fila.revision_local,
    );
    await vi.waitFor(() => expect(condiciones).toBe('Captura actualizada.'));
    expect(errores).toEqual([]);
  } finally {
    cerrar();
  }
});
it('la lista observada incorpora altas y deja de exponer datos cuando cambia la identidad', async () => {
  const p = await preparar();
  let cantidad = -1;
  let denegado = false;
  const cerrar = p.lector.observarLista(
    {},
    (pagina) => {
      cantidad = pagina.filas.length;
    },
    () => {
      denegado = true;
    },
  );
  try {
    await vi.waitFor(() => expect(cantidad).toBe(0));
    await p.repo.crear(p.entrada);
    await vi.waitFor(() => expect(cantidad).toBe(1));
    p.acceso.limpiar();
    await p.base.meta.put({ clave: 'contexto', valor: '' });
    await vi.waitFor(() => expect(denegado).toBe(true));
  } finally {
    cerrar();
  }
});
