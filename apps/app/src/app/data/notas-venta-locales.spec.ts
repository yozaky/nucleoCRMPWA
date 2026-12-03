import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, actividadSchema } from 'shared';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioNotasVenta } from './repositorio-notas-venta.js';
import { NotasVentaLocales } from './notas-venta-locales.js';
import { ConsultaCliente } from './consulta-cliente.js';
import { CrmLocal } from './crm-local.js';

const bases: BaseLocal[] = [];
const dependencias = { ...Dexie.dependencies };

it('la consulta del cliente admite la nota completa y su pendiente sin exponer partidas ni costos', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.base.meta.put({ clave: 'sync:entidades', valor: '["cliente","nota_venta"]' });
  const pagina = await new ConsultaCliente(p.datos, p.acceso, p.cliente.id).listar('nota_venta');
  expect(pagina.documentos).toEqual([
    {
      id: f.id,
      folio: 'Borrador local',
      pendiente: true,
      total: '11.60',
      moneda: 'MXN',
      fecha: p.entrada.fecha_emision,
      estado: 'borrador',
      saldo: '0.00',
      vence: null,
    },
  ]);
});
it('la actividad automática de nota solo aparece con documento y vendedor propios disponibles', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  const perfil = {
    ...s.perfil,
    permisos: s.perfil.permisos.map((p) =>
      p.clave === 'ventas.ver' ? { ...p, alcance: 'propios' as const } : p,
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
    resumen: 'Nota de venta sintética actualizada.',
    ref_tipo: 'nota_venta',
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
  await p.base.meta.put({ clave: 'sync:entidades', valor: '["cliente","nota_venta","actividad"]' });
  const lector = new CrmLocal(p.datos, p.acceso);
  expect((await lector.listar('actividad', p.cliente.id)).filas.map((f) => f.id)).toEqual([a.id]);
  await p.base.entidad('nota_venta').put({ ...f, datos: { ...f.datos, vendedor_id: null } });
  expect((await lector.listar('actividad', p.cliente.id)).filas).toEqual([]);
});

it('el alcance propio retira la nota al cambiar su vendedor actual', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  const perfil = {
    ...s.perfil,
    permisos: s.perfil.permisos.map((v) =>
      v.clave === 'ventas.ver' ? { ...v, alcance: 'propios' as const } : v,
    ),
  };
  p.acceso.confirmar(perfil, s.suscripcion);
  const ambito = await p.datos.preparar(perfil, s.suscripcion);
  await p.base.entidad('cliente').put(p.cliente);
  const fila = await new RepositorioNotasVenta(p.base, ambito.contexto).crear(p.entrada);
  const lector = new NotasVentaLocales(p.datos, p.acceso);
  expect((await lector.listar()).filas.map((f) => f.id)).toEqual([fila.id]);
  await p.base.entidad('nota_venta').put({ ...fila, datos: { ...fila.datos, vendedor_id: null } });
  expect((await lector.listar()).filas).toEqual([]);
  expect(await lector.cargar(fila.id)).toBeNull();
});

it('consulta con identidad local restaurada y rechaza una huella de acceso distinta', async () => {
  const p = await preparar(),
    fila = await p.repo.crear(p.entrada),
    s = p.acceso.sesion()!;
  p.acceso.confirmarLocal({
    ...s.perfil,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  const lector = new NotasVentaLocales(p.datos, p.acceso);
  expect((await lector.cargar(fila.id))?.detalle.nota_venta.id).toBe(fila.id);
  await p.base.meta.put({ clave: 'sync:acceso', valor: 'huella-invalida' });
  await expect(lector.listar()).rejects.toThrow();
});
afterEach(async () => {
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, dependencias);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('lectura-pedidos-' + crearId(), opciones);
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
    repo: new RepositorioNotasVenta(base, ambito.contexto),
    lector: new NotasVentaLocales(datos, acceso),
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
it('proyecta PDF de borrador sin notas internas y rechaza metadatos de otra empresa', async () => {
  const p = await preparar(),
    f = await p.repo.crear({ ...p.entrada, notas: 'RESERVADO SINTETICO' });
  const pdf = await p.lector.documentoPdf(f.id);
  expect(pdf.nota_venta).toMatchObject({
    folio: 'Borrador local',
    estado: 'borrador',
    total: '11.60',
    saldo: '0.00',
  });
  expect(pdf.empresa.nombre).toBe('Comercial de ejemplo');
  expect(JSON.stringify(pdf)).not.toContain('RESERVADO');
  expect(pdf.partidas[0]).not.toHaveProperty('costo_unitario');
  await p.base.meta.put({
    clave: 'empresa:pdf',
    valor: JSON.stringify({ id: crearId(), nombre_comercial: 'Empresa distinta' }),
  });
  await expect(p.lector.documentoPdf(f.id)).rejects.toThrow();
});
it('el PDF restaurado conserva folio, abonos y saldo oficial y revalida al cliente', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada),
    s = p.acceso.sesion()!;
  await p.base.outbox.clear();
  await p.base.entidad('nota_venta').put({
    ...f,
    version_servidor: 2,
    estado_sync: 'sincronizado',
    datos: {
      ...f.datos,
      folio: 'NV-000042',
      folio_local: null,
      estado: 'emitida',
      version: 2,
      total_pagado: '6.00',
      saldo: '5.60',
      estatus_cobro: 'parcial',
      condicion_pago: 'credito',
      fecha_vencimiento: '2026-10-24',
      emitida_en: '2026-10-24T12:00:00.000Z',
    },
  });
  p.acceso.confirmarLocal({
    ...s.perfil,
    capacidades: s.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  const lector = new NotasVentaLocales(p.datos, p.acceso);
  expect((await lector.documentoPdf(f.id)).nota_venta).toMatchObject({
    folio: 'NV-000042',
    total_pagado: '6.00',
    saldo: '5.60',
    estatus_cobro: 'parcial',
  });
  await p.base.entidad('cliente').delete([p.ambito.contexto.empresa_id, p.cliente.id]);
  await expect(lector.documentoPdf(f.id)).rejects.toThrow();
});
it('un pendiente por revisar impide imprimir una propuesta como documento vigente', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.base.outbox
    .where('empresa_id')
    .equals(p.ambito.contexto.empresa_id)
    .modify({ estado: 'error' });
  await expect(p.lector.documentoPdf(f.id)).rejects.toThrow();
});
it('sin capacidad PDF el lector autorizado no entrega la proyección', async () => {
  const p = await preparar(),
    s = p.acceso.sesion()!;
  const suscripcion = {
    ...s.suscripcion,
    capacidades: s.suscripcion.capacidades.filter((c) => c !== 'cotizacion_pdf'),
  };
  p.acceso.confirmar(s.perfil, suscripcion);
  const ambito = await p.datos.preparar(s.perfil, suscripcion);
  await p.base.entidad('cliente').put(p.cliente);
  const f = await new RepositorioNotasVenta(p.base, ambito.contexto).crear(p.entrada);
  await expect(new NotasVentaLocales(p.datos, p.acceso).documentoPdf(f.id)).rejects.toThrow();
});

it('Caja consulta la nota con la referencia mínima del cliente y sin recibir costos', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada),
    s = p.acceso.sesion()!;
  const perfil = {
    ...s.perfil,
    membresia: { ...s.perfil.membresia, rol: 'caja_almacen' as const },
  };
  p.acceso.confirmar(perfil, s.suscripcion);
  await p.datos.preparar(perfil, s.suscripcion);
  await p.base.entidad('cliente').put({
    ...p.cliente,
    datos: { id: p.cliente.id, nombre: 'Cliente de caja', telefono: null, saldo_cache: '0.00' },
  });
  await p.base.entidad('nota_venta').put(f);
  const lector = new NotasVentaLocales(p.datos, p.acceso),
    ficha = await lector.cargar(f.id);
  expect(ficha?.detalle.cliente_nombre).toBe('Cliente de caja');
  expect(ficha?.detalle.partidas[0]).not.toHaveProperty('costo_unitario');
  expect((await lector.listar()).filas).toHaveLength(1);
});

it('filtra por estado de cobro y conserva saldos como importes exactos', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.repo.crear(p.entrada);
  await p.base.entidad('nota_venta').put({
    ...f,
    version_servidor: 2,
    datos: {
      ...f.datos,
      folio: 'NV-000042',
      version: 2,
      estado: 'emitida',
      emitida_en: '2026-10-24T12:00:00Z',
      fecha_vencimiento: f.datos.fecha_emision,
      total_pagado: '1.00',
      saldo: '10.60',
      estatus_cobro: 'parcial',
    },
  });
  const pagina = await p.lector.listar({ estado: 'emitida', estatus_cobro: 'parcial' });
  expect(pagina.filas.map((f) => f.id)).toEqual([f.id]);
  expect(pagina.filas[0]?.saldo).toBe('10.60');
  expect((await p.lector.listar({ estatus_cobro: 'pagada' })).filas).toHaveLength(0);
});

it('una copia con costos o de otra empresa no se convierte en detalle consultable', async () => {
  const p = await preparar(),
    f = await p.repo.crear(p.entrada);
  await p.base.entidad('nota_venta').put({
    ...f,
    datos: {
      ...f.datos,
      partidas: f.datos.partidas.map((p) => ({ ...p, costo_unitario: '1.00' })),
    },
  });
  expect(await p.lector.cargar(f.id)).toBeNull();
  await p.base.entidad('nota_venta').put({ ...f, datos: { ...f.datos, empresa_id: crearId() } });
  expect((await p.lector.listar()).filas).toEqual([]);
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
  expect((await p.lector.listar({ estado: 'emitida' })).filas).toHaveLength(0);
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
    entidad: 'nota_venta',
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
it('un error de la cola y un estado confirmado se distinguen como pendientes por revisar', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  await p.base.outbox.filter((o) => o.entidad === 'nota_venta').modify({ estado: 'error' });
  expect((await p.lector.listar()).revisar).toEqual([fila.id]);
  await p.base.outbox.filter((o) => o.entidad === 'nota_venta').modify({ estado: 'pendiente' });
  await p.base.entidad('nota_venta').put({
    ...fila,
    datos: {
      ...fila.datos,
      estado: 'emitida',
      emitida_en: new Date().toISOString(),
      fecha_vencimiento: fila.datos.fecha_emision,
      saldo: fila.datos.total,
    },
  });
  expect((await p.lector.cargar(fila.id))?.revisar).toBe(true);
});
it('la observación actualiza el detalle cuando cambia la captura guardada', async () => {
  const p = await preparar();
  const fila = await p.repo.crear(p.entrada);
  let notas: string | null | undefined;
  const errores: string[] = [];
  const cerrar = p.lector.observar(
    fila.id,
    (f) => {
      notas = f?.detalle.nota_venta.notas;
    },
    (error) => errores.push(String(error)),
  );
  try {
    await vi.waitFor(() => {
      expect(errores).toEqual([]);
      expect(notas).toBeNull();
    });
    await p.repo.editar(
      fila.id,
      { ...p.entrada, notas: 'Captura actualizada.' },
      fila.revision_local,
    );
    await vi.waitFor(() => expect(notas).toBe('Captura actualizada.'));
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
