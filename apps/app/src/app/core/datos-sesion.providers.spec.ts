import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { AlertController } from '@ionic/angular';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { BaseLocal } from '../data/base-local.js';
import { DatosSesion } from '../data/datos-sesion.js';
import { RepositorioClientes } from '../data/repositorio-clientes.js';
import { ApiError } from './api-error.js';
import { AccesoService } from './acceso.service.js';
import { PERMITIR_RECARGA_PWA } from './actualizacion-pwa.service.js';
import { CREAR_DATOS_DISPOSITIVO, DatosDispositivoService } from './datos-dispositivo.service.js';
import { proveerDatosSesion } from './datos-sesion.providers.js';
import { LIMPIAR_PDF_NATIVOS } from './pdf-nativo.js';
import { PendientesService } from './pendientes.service.js';
import { SUPERFICIE_SESION } from './coordinacion-sesion.js';
import { TransporteSesion } from './transporte-sesion.js';
import {
  LIMPIAR_DATOS_SESION,
  PERMITIR_CIERRE_SESION,
  PREPARAR_DATOS_SESION,
  RESTAURAR_DATOS_SESION,
  SessionService,
} from './session.service.js';

const bases: BaseLocal[] = [];
afterEach(async () => {
  TestBed.resetTestingModule();
  for (const base of bases.splice(0)) await base.delete();
});

async function preparar(pendiente = true, retirarPdf = async () => {}) {
  const base = new BaseLocal('proveedores-sesion', { indexedDB: new IDBFactory(), IDBKeyRange });
  bases.push(base);
  const datos = new DatosSesion(base);
  const fixture = crearAccesoDiseno().sesion();
  if (!fixture) throw new Error('Faltan datos sintéticos.');
  const ambito = await datos.preparar(fixture.perfil, fixture.suscripcion);
  if (pendiente)
    await new RepositorioClientes(base, ambito.contexto).crear({
      tipo: 'persona',
      nombre: 'Cliente sintético',
      ciclo: 'cliente',
    });
  const crear = vi.fn(async () => datos);
  const presentar = vi.fn(async () => {});
  const cerrarAviso = vi.fn(async () => ({ role: 'cancel' }));
  const alerta = vi.fn(async (opciones: unknown) => {
    void opciones;
    return {
      present: presentar,
      onDidDismiss: cerrarAviso,
    };
  });
  const transporte = {
    renovar: vi.fn(async () => {
      throw new ApiError(0, 'SIN_CONEXION', 'Falla sintética');
    }),
    cerrar: vi.fn(async () => {}),
    olvidar: vi.fn(async () => {}),
  };
  TestBed.configureTestingModule({
    providers: [
      proveerDatosSesion(),
      { provide: LIMPIAR_PDF_NATIVOS, useValue: retirarPdf },
      provideHttpClient(),
      { provide: CREAR_DATOS_DISPOSITIVO, useValue: crear },
      { provide: AlertController, useValue: { create: alerta } },
      { provide: SUPERFICIE_SESION, useValue: { nativo: true } },
      { provide: TransporteSesion, useValue: transporte },
    ],
  });
  return {
    base,
    datos,
    fixture,
    crear,
    presentar,
    cerrarAviso,
    alerta,
    transporte,
    pendientes: TestBed.inject(PendientesService),
  };
}

it('un fallo al retirar PDF no impide limpiar IndexedDB y se reporta sin datos privados', async () => {
  const retirar = vi.fn(async () => {
    throw new Error('Información privada sintética');
  });
  const { datos, base } = await preparar(false, retirar);
  await expect(TestBed.inject(LIMPIAR_DATOS_SESION)()).rejects.toMatchObject({
    code: 'ALMACEN_NO_DISPONIBLE',
  });
  expect(retirar).toHaveBeenCalledOnce();
  expect(datos.actual()).toBeNull();
  for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
});

it('los proveedores reales restauran sesión local sin ciclo de DI y limpian toda la base al cerrar', async () => {
  const { datos, base, cerrarAviso, fixture } = await preparar();
  await TestBed.inject(PREPARAR_DATOS_SESION)(fixture.perfil, fixture.suscripcion);
  expect(await TestBed.inject(RESTAURAR_DATOS_SESION)()).toBeTruthy();
  const sesion = TestBed.inject(SessionService);
  await sesion.restaurar();
  expect(sesion.estado()).toBe('local');
  await expect(sesion.cerrar()).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
  expect(TestBed.inject(AccesoService).local()).not.toBeNull();
  expect(await datos.contarPendientes()).toBe(1);
  cerrarAviso.mockResolvedValue({ role: 'continuar' });
  await sesion.cerrar();
  expect(TestBed.inject(AccesoService).local()).toBeNull();
  expect(datos.actual()).toBeNull();
  for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
});

it('reutiliza la apertura y permite reintentar una carga diferida fallida', async () => {
  const { datos, crear } = await preparar(false);
  crear.mockRejectedValueOnce(new Error('Falla sintética de carga'));
  const dispositivo = TestBed.inject(DatosDispositivoService);
  const primera = dispositivo.abrir();
  expect(dispositivo.abrir()).toBe(primera);
  await expect(primera).rejects.toThrow();
  expect(await dispositivo.abrir()).toBe(datos);
  expect(crear).toHaveBeenCalledTimes(2);
});

it('una apertura fallida no publica la base y el siguiente intento conserva los pendientes', async () => {
  const { datos, base, crear } = await preparar();
  const contexto = datos.actual();
  const anteriores = await base.outbox.toArray();
  base.close();
  vi.spyOn(base, 'open').mockRejectedValueOnce(
    new DOMException('Fallo sintético privado', 'UnknownError'),
  );
  const dispositivo = TestBed.inject(DatosDispositivoService);
  await expect(dispositivo.abrir()).rejects.toMatchObject({
    code: 'ALMACEN_NO_DISPONIBLE',
    message: expect.stringContaining('apertura/UnknownError'),
  });
  expect(await dispositivo.abrir()).toBe(datos);
  expect(datos.actual()).toBe(contexto);
  expect(await base.outbox.toArray()).toEqual(anteriores);
  expect(crear).toHaveBeenCalledTimes(2);
});

it('reabre la conexión cerrada sin recrear la sesión ni perder la cola', async () => {
  const { datos, base, crear } = await preparar();
  const dispositivo = TestBed.inject(DatosDispositivoService);
  expect(await dispositivo.abrir()).toBe(datos);
  const contexto = datos.actual();
  base.close();
  const primera = dispositivo.abrir();
  expect(dispositivo.abrir()).toBe(primera);
  expect(await primera).toBe(datos);
  expect(datos.actual()).toBe(contexto);
  expect(await datos.contarPendientes()).toBe(1);
  expect(crear).toHaveBeenCalledOnce();
});

it('el guardia permite reintentar un fallo temporal de apertura y conserva el aviso de descarte', async () => {
  const { base, pendientes, alerta } = await preparar();
  base.close();
  vi.spyOn(base, 'open').mockRejectedValueOnce(
    new DOMException('Detalle privado', 'SecurityError'),
  );
  await expect(pendientes.permitir('cerrar')).rejects.toMatchObject({
    code: 'ALMACEN_NO_DISPONIBLE',
    message: expect.stringContaining('apertura/SecurityError'),
  });
  expect(alerta).not.toHaveBeenCalled();
  expect(await pendientes.permitir('cerrar')).toBe(false);
  expect(alerta).toHaveBeenCalledOnce();
  expect(await base.outbox.count()).toBe(1);
});

it('la limpieza fallida conserva la cola y comunica un diagnóstico sin detalles privados', async () => {
  const { datos, base } = await preparar();
  vi.spyOn(datos, 'limpiar').mockRejectedValueOnce(
    new DOMException('Detalle privado', 'QuotaExceededError'),
  );
  await expect(TestBed.inject(LIMPIAR_DATOS_SESION)()).rejects.toMatchObject({
    code: 'ALMACEN_NO_DISPONIBLE',
    message: expect.stringContaining('limpieza/QuotaExceededError'),
  });
  expect(await base.outbox.count()).toBe(1);
});

it('no abre avisos ni exige JWT cuando la outbox está vacía', async () => {
  const { alerta, crear } = await preparar(false);
  expect(await TestBed.inject(PERMITIR_CIERRE_SESION)()).toBe(true);
  expect(await TestBed.inject(PERMITIR_RECARGA_PWA)()).toBe(true);
  expect(alerta).not.toHaveBeenCalled();
  expect(crear).toHaveBeenCalledOnce();
  await TestBed.inject(LIMPIAR_DATOS_SESION)();
});

it.each(['cerrar', 'recargar'] as const)(
  'cancelar %s conserva todas las operaciones y lecturas',
  async (accion) => {
    const { base, pendientes, alerta } = await preparar();
    const antes = await base.outbox.toArray();
    expect(await pendientes.permitir(accion)).toBe(false);
    expect(alerta).toHaveBeenCalledOnce();
    expect(alerta.mock.calls[0]?.[0]).toMatchObject({
      backdropDismiss: false,
      message: expect.stringContaining('1 cambio'),
    });
    expect(await base.outbox.toArray()).toEqual(antes);
    expect(await base.entidad('cliente').count()).toBe(1);
  },
);

it('confirmar recarga conserva los pendientes y explica que permanecerán en el dispositivo', async () => {
  const { datos, cerrarAviso, alerta } = await preparar();
  cerrarAviso.mockResolvedValue({ role: 'continuar' });
  expect(await TestBed.inject(PERMITIR_RECARGA_PWA)()).toBe(true);
  expect(alerta.mock.calls[0]?.[0]).toMatchObject({
    message: expect.stringContaining('Se conservarán'),
  });
  expect(await datos.contarPendientes()).toBe(1);
});

it('agrupa clics repetidos y serializa acciones diferentes sin superponer avisos', async () => {
  const { pendientes, cerrarAviso, alerta } = await preparar();
  let resolver: ((resultado: { role: string }) => void) | undefined;
  cerrarAviso.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolver = resolve;
      }),
  );
  const cerrar = pendientes.permitir('cerrar');
  expect(pendientes.permitir('cerrar')).toBe(cerrar);
  const recargar = pendientes.permitir('recargar');
  await vi.waitFor(() => expect(alerta).toHaveBeenCalledOnce());
  resolver?.({ role: 'cancel' });
  expect(await cerrar).toBe(false);
  expect(await recargar).toBe(false);
  expect(alerta).toHaveBeenCalledTimes(2);
});

it('no permite descartar cambios adicionales que aparezcan mientras se muestra el aviso', async () => {
  const { datos, base, pendientes, cerrarAviso } = await preparar();
  cerrarAviso.mockImplementationOnce(async () => {
    const ambito = datos.actual();
    if (!ambito) throw new Error('Falta el ámbito.');
    await new RepositorioClientes(base, ambito.contexto).crear({
      tipo: 'persona',
      nombre: 'Otro cliente sintético',
      ciclo: 'cliente',
    });
    return { role: 'continuar' };
  });
  expect(await pendientes.permitir('cerrar')).toBe(false);
  expect(await datos.contarPendientes()).toBe(2);
});

it('si no puede contar pendientes impide salir con un error seguro', async () => {
  const { datos, pendientes, alerta } = await preparar();
  vi.spyOn(datos, 'contarPendientes').mockRejectedValueOnce(new Error('Mensaje privado sintético'));
  await expect(pendientes.permitir('cerrar')).rejects.toMatchObject({
    code: 'ALMACEN_NO_DISPONIBLE',
  });
  expect(alerta).not.toHaveBeenCalled();
});
