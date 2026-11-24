import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId, pagoCopiaSyncSchema } from 'shared';
import { BaseLocal } from './base-local.js';
import { DatosSesion } from './datos-sesion.js';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { RepositorioClientes } from './repositorio-clientes.js';
import { RepositorioNotasVenta } from './repositorio-notas-venta.js';
import { RepositorioPagos } from './repositorio-pagos.js';
import { notaVentaPrueba } from './nota-venta-prueba.js';
import { ColaSync } from './cola-sync.js';
import { ReferenciasCobroLocal } from './referencias-cobro-local.js';
import { DescargasLocales } from './descargas-locales.js';
import { RevisionPendientes } from './revision-pendientes.js';
const bases: BaseLocal[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const b of bases.splice(0)) await b.delete();
});
async function prepararPago() {
  const base = new BaseLocal('pago-escritura-' + crearId(), {
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  });
  bases.push(base);
  const acceso = crearAccesoDiseno(),
    s = acceso.sesion()!,
    datos = new DatosSesion(base),
    ambito = await datos.preparar(s.perfil, s.suscripcion),
    c = ambito.contexto;
  const cliente = await new RepositorioClientes(base, c).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const n = { ...notaVentaPrueba(c), cliente_id: cliente.id, creado_por: c.membresia_id };
  await base.entidad('nota_venta').put({
    empresa_id: c.empresa_id,
    id: n.id,
    datos: n,
    version_servidor: null,
    revision_local: 1,
    estado_sync: 'pendiente',
    eliminado_en: null,
  });
  await new RepositorioNotasVenta(base, c).emitir(n.id, 1);
  return {
    base,
    acceso,
    datos,
    ambito,
    c,
    cliente,
    n,
    repo: new RepositorioPagos(base, c),
    entrada: {
      cliente_id: cliente.id,
      monto: '10.01',
      fecha_pago: '2026-10-25',
      metodo_clave: 'efectivo',
      aplicaciones: [{ nota_venta_id: n.id, monto_aplicado: '10.01' }],
    },
  };
}
it('pago local guarda recibo y comando juntos, sin cambiar cliente ni nota', async () => {
  const p = await prepararPago(),
    f = await p.repo.registrar(p.entrada),
    d = pagoCopiaSyncSchema.parse(f.datos);
  expect(f.version_servidor).toBeNull();
  expect(d.folio_recibo).toBe('Recibo local');
  expect(await p.base.entidad('cliente').get([p.c.empresa_id, p.cliente.id])).toEqual(p.cliente);
  expect((await p.base.entidad('nota_venta').get([p.c.empresa_id, p.n.id]))?.datos).toEqual(p.n);
  expect((await p.base.outbox.filter((o) => o.entidad === 'pago').first())?.referencias).toEqual([
    { entidad: 'cliente', id: p.cliente.id },
    { entidad: 'nota_venta', id: p.n.id },
  ]);
});
it('dos capturas no reservan dos veces el mismo saldo y una identidad repetida no duplica', async () => {
  const p = await prepararPago(),
    id = crearId();
  await p.repo.registrar(p.entrada, id);
  await p.repo.registrar(p.entrada, id);
  expect(await p.base.entidad('pago').count()).toBe(1);
  await expect(p.repo.registrar(p.entrada)).rejects.toThrow();
});
it('un fallo de outbox revierte también el recibo', async () => {
  const p = await prepararPago();
  vi.spyOn(p.base.outbox, 'add').mockImplementation(() => {
    throw Error('Fallo sintético');
  });
  await expect(p.repo.registrar(p.entrada)).rejects.toThrow('Fallo sintético');
  expect(await p.base.entidad('pago').count()).toBe(0);
});
it('una intención REST incierta bloquea crear otro pago sin red', async () => {
  const p = await prepararPago();
  await p.base.meta.put({ clave: 'pago:intencion', valor: 'captura incierta' });
  await expect(p.repo.registrar(p.entrada)).rejects.toThrow('por comprobar');
});
it('rechaza notas de otro cliente y borradores sin emisión pendiente', async () => {
  const p = await prepararPago();
  await p.base.outbox.filter((o) => o.tipo === 'nota_venta.emitir').delete();
  await expect(p.repo.registrar(p.entrada)).rejects.toThrow();
  await expect(p.repo.registrar({ ...p.entrada, cliente_id: crearId() })).rejects.toThrow();
});

it('la cola espera cliente y emisión antes del pago y conserva el recibo oficial', async () => {
  const p = await prepararPago(),
    f = await p.repo.registrar(p.entrada),
    cola = new ColaSync(p.base, p.c);
  const a = await cola.preparar();
  expect(a?.operaciones.map((o) => o.entidad)).toEqual(['cliente']);
  await cola.confirmar(a!, {
    resultados: [
      {
        op_id: a!.operaciones[0]!.op_id,
        entidad: 'cliente',
        entidad_id: p.cliente.id,
        estado: 'ok',
        version: 1,
        datos: p.cliente.datos,
      },
    ],
  });
  const b = await cola.preparar();
  expect(b?.operaciones.map((o) => o.tipo)).toEqual(['nota_venta.emitir']);
  const n = {
    ...p.n,
    folio: 'NV-000001',
    folio_local: null,
    estado: 'emitida',
    version: 2,
    emitida_en: '2026-10-25T12:00:00Z',
    fecha_vencimiento: p.n.fecha_emision,
    saldo: p.n.total,
  };
  await cola.confirmar(b!, {
    resultados: [
      {
        op_id: b!.operaciones[0]!.op_id,
        entidad: 'nota_venta',
        entidad_id: p.n.id,
        estado: 'ok',
        version: 2,
        datos: n,
      },
    ],
  });
  const d = await cola.preparar();
  expect(d?.operaciones.map((o) => o.tipo)).toEqual(['pago.registrar']);
  const datos = { ...pagoCopiaSyncSchema.parse(f.datos), folio_recibo: 'REC-000001' };
  await cola.confirmar(d!, {
    resultados: [
      {
        op_id: d!.operaciones[0]!.op_id,
        entidad: 'pago',
        entidad_id: f.id,
        estado: 'ok',
        version: 1,
        datos,
      },
    ],
  });
  expect(await p.base.outbox.count()).toBe(0);
  expect(await p.base.entidad('pago').get([p.c.empresa_id, f.id])).toMatchObject({
    version_servidor: 1,
    estado_sync: 'sincronizado',
    datos,
  });
});
it('una respuesta con otro monto no borra el pago ni confirma el lote', async () => {
  const p = await prepararPago(),
    f = await p.repo.registrar(p.entrada);
  await p.base.outbox.filter((o) => o.entidad !== 'pago').delete();
  const cola = new ColaSync(p.base, p.c),
    envio = await cola.preparar();
  const datos = {
    ...pagoCopiaSyncSchema.parse(f.datos),
    folio_recibo: 'REC-000001',
    monto: '11.01',
    sin_aplicar: '1.00',
  };
  await expect(
    cola.confirmar(envio!, {
      resultados: [
        {
          op_id: envio!.operaciones[0]!.op_id,
          entidad: 'pago',
          entidad_id: f.id,
          estado: 'ok',
          version: 1,
          datos,
        },
      ],
    }),
  ).rejects.toThrow();
  expect(await p.base.outbox.count()).toBe(1);
  expect((await p.base.entidad('pago').get([p.c.empresa_id, f.id]))?.version_servidor).toBeNull();
});
it('una respuesta perdida conserva op_id y un acuse viejo no confirma otro envío', async () => {
  const p = await prepararPago(),
    f = await p.repo.registrar(p.entrada);
  await p.base.outbox.filter((o) => o.entidad !== 'pago').delete();
  const cola = new ColaSync(p.base, p.c),
    a = await cola.preparar();
  await cola.interrumpir(a!);
  const b = await cola.preparar();
  expect(b!.operaciones).toEqual(a!.operaciones);
  const r = {
    resultados: [
      {
        op_id: b!.operaciones[0]!.op_id,
        entidad: 'pago',
        entidad_id: f.id,
        estado: 'ok',
        version: 1,
        datos: { ...pagoCopiaSyncSchema.parse(f.datos), folio_recibo: 'REC-000001' },
      },
    ],
  };
  expect(await cola.confirmar(a!, r)).toBe(false);
  expect(await cola.confirmar(b!, r)).toBe(true);
  expect(await p.base.outbox.count()).toBe(0);
});

it('referencias locales buscan sin acentos y descuentan reservas de la captura', async () => {
  const p = await prepararPago(),
    r = new ReferenciasCobroLocal(p.base, p.c);
  expect((await r.clientes('sintetico')).datos.map((c) => c.id)).toEqual([p.cliente.id]);
  expect((await r.notas(p.cliente.id)).datos[0]).toMatchObject({
    saldo: '17.42',
    emision_pendiente: true,
  });
  await p.repo.registrar(p.entrada);
  expect((await r.notas(p.cliente.id)).datos[0]?.saldo).toBe('7.41');
});
it('el catálogo de métodos exige huella vigente y se retira con las lecturas', async () => {
  const p = await prepararPago(),
    r = new ReferenciasCobroLocal(p.base, p.c),
    h = await r.huella();
  expect(await r.metodos()).toEqual([]);
  const d = { datos: [{ clave: 'efectivo', nombre: 'Efectivo', codigo_sat: '01' }] };
  await r.guardarMetodos(d, h);
  expect(await r.metodos()).toEqual(d.datos);
  await expect(r.guardarMetodos(d, 'otra huella')).rejects.toThrow();
  await new DescargasLocales(p.base, p.c).retirarLecturas();
  expect(await p.base.meta.get('pagos:metodos')).toBeUndefined();
});
it('perder el permiso de cobrar bloquea también las referencias guardadas', async () => {
  const p = await prepararPago(),
    s = p.acceso.sesion()!;
  await p.datos.preparar(
    { ...s.perfil, permisos: s.perfil.permisos.filter((v) => v.clave !== 'cobranza.cobrar') },
    s.suscripcion,
  );
  const r = new ReferenciasCobroLocal(p.base, p.c);
  await expect(r.clientes()).rejects.toThrow();
  await expect(r.metodos()).rejects.toThrow();
});
it('reintentar un pago transitorio conserva la captura y el identificador; un rechazo definitivo no se reenvía', async () => {
  const p = await prepararPago();
  await p.repo.registrar(p.entrada);
  const op = (await p.base.outbox.filter((o) => o.entidad === 'pago').first())!;
  const revision = new RevisionPendientes(p.base, p.c);
  await p.base.outbox.put({
    ...op,
    estado: 'error',
    intentos: 4,
    incidencia: { tipo: 'transitorio', code: 'SIN_CONEXION', detail: 'Respuesta perdida' },
  });
  expect((await revision.listar()).filas.at(-1)).toMatchObject({
    titulo: 'Registrar cobro',
    reintentable: true,
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(true);
  expect(await p.base.outbox.get(op.orden!)).toMatchObject({
    op_id: op.op_id,
    datos: op.datos,
    intentos: 0,
    estado: 'pendiente',
  });
  await p.base.outbox.put({
    ...op,
    estado: 'error',
    incidencia: { tipo: 'rechazo', code: 'ESTADO_INVALIDO', detail: 'Saldo cambió' },
  });
  expect(await revision.reintentar(op.orden!, op.op_id)).toBe(false);
});
