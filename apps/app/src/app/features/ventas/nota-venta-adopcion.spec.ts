import { TestBed } from '@angular/core/testing';
import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearId } from 'shared';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { BaseLocal } from '../../data/base-local.js';
import { DatosSesion } from '../../data/datos-sesion.js';
import { DescargasLocales } from '../../data/descargas-locales.js';
import { detalleNotaDesdeCopia } from '../../data/notas-venta-locales.js';
import { RepositorioClientes } from '../../data/repositorio-clientes.js';
import { RepositorioNotasVenta } from '../../data/repositorio-notas-venta.js';
import { crearAccesoDiseno } from '../../dev/acceso-diseno.js';
import { adoptarNotaVentaAutorizada } from './nota-venta-adopcion.js';

const bases: BaseLocal[] = [],
  dependencias = { ...Dexie.dependencies };
afterEach(async () => {
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
  for (const base of bases.splice(0)) await base.delete();
  Object.assign(Dexie.dependencies, dependencias);
});
async function preparar() {
  const opciones = { indexedDB: new IDBFactory(), IDBKeyRange };
  Object.assign(Dexie.dependencies, opciones);
  const base = new BaseLocal('adopcion-nota-' + crearId(), opciones);
  bases.push(base);
  const acceso = crearAccesoDiseno(),
    referencia = acceso.sesion()!;
  const datos = new DatosSesion(base),
    ambito = await datos.preparar(referencia.perfil, referencia.suscripcion);
  const cliente = await new RepositorioClientes(base, ambito.contexto).crear({
    tipo: 'persona',
    nombre: 'Cliente sintético',
    ciclo: 'cliente',
  });
  const fila = await new RepositorioNotasVenta(base, ambito.contexto).crear({
    cliente_id: cliente.id,
    fecha_emision: '2026-10-24',
    condicion_pago: 'contado',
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
  });
  const final = detalleNotaDesdeCopia({
    ...fila.datos,
    folio: 'NV-000042',
    estado: 'emitida',
    version: 2,
    saldo: '11.60',
    fecha_vencimiento: '2026-10-24',
    emitida_en: '2026-10-24T12:00:00.000Z',
  });
  TestBed.configureTestingModule({
    providers: [{ provide: DatosDispositivoService, useValue: { abrir: async () => datos } }],
  });
  const dispositivo = TestBed.inject(DatosDispositivoService);
  return {
    base,
    datos,
    ambito,
    fila,
    final,
    acceso,
    referencia,
    dispositivo,
    adoptar: (vigente = () => true) =>
      adoptarNotaVentaAutorizada(dispositivo, acceso, final, referencia, vigente),
  };
}
it('adopta la respuesta oficial sin costos ni cursor y conserva la propuesta pendiente', async () => {
  const p = await preparar();
  p.final.partidas[0]!.costo_unitario = '2.00';
  const pendientes = await p.base.outbox.toArray();
  await p.adoptar();
  const fila = await p.base.entidad('nota_venta').get([p.ambito.contexto.empresa_id, p.fila.id]);
  expect(fila?.datos.estado).toBe('emitida');
  expect(fila?.datos).not.toHaveProperty('partidas.0.costo_unitario');
  expect(await p.base.outbox.toArray()).toEqual(pendientes);
  expect(await p.base.meta.get('sync:cursor')).toBeUndefined();
});
it('rechaza una respuesta de otra empresa antes de escribir', async () => {
  const p = await preparar();
  p.final.nota_venta.empresa_id = crearId();
  await expect(p.adoptar()).rejects.toThrow();
  expect(await p.base.remotos.count()).toBe(0);
});
it('una sesión renovada de la misma persona invalida la respuesta anterior', async () => {
  const p = await preparar();
  p.acceso.confirmar(p.referencia.perfil, p.referencia.suscripcion);
  await expect(p.adoptar()).rejects.toThrow();
  expect(await p.base.remotos.count()).toBe(0);
});
it('los derechos locales restaurados no sustituyen la sesión de una respuesta REST', async () => {
  const p = await preparar();
  p.acceso.confirmarLocal({
    ...p.referencia.perfil,
    capacidades: p.referencia.suscripcion.capacidades,
    modo: 'escritura',
    verificada_en: new Date().toISOString(),
  });
  await expect(p.adoptar()).rejects.toThrow();
  expect(await p.base.remotos.count()).toBe(0);
});
it('un cambio de ruta mientras abre el almacén descarta la respuesta', async () => {
  const p = await preparar();
  let vigente = true;
  vi.spyOn(p.dispositivo, 'abrir').mockImplementationOnce(async () => {
    vigente = false;
    return p.datos;
  });
  await expect(p.adoptar(() => vigente)).rejects.toThrow();
  expect(await p.base.remotos.count()).toBe(0);
});
it('si cambia el acceso después de escribir, revierte la copia y sus metadatos', async () => {
  const p = await preparar(),
    original = DescargasLocales.prototype.adoptarNotaVenta;
  let vigente = true;
  vi.spyOn(DescargasLocales.prototype, 'adoptarNotaVenta').mockImplementation(async function (
    this: DescargasLocales,
    entrada,
  ) {
    await original.call(this, entrada);
    vigente = false;
  });
  await expect(p.adoptar(() => vigente)).rejects.toThrow();
  expect(await p.base.entidad('nota_venta').get([p.ambito.contexto.empresa_id, p.fila.id])).toEqual(
    p.fila,
  );
  expect(await p.base.remotos.count()).toBe(0);
});
