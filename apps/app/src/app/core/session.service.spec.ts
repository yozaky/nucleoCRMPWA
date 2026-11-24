import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearAccesoDiseno } from '../dev/acceso-diseno.js';
import { AccesoService, type LecturaSesionLocal } from './acceso.service.js';
import { ApiError } from './api-error.js';
import { errorApiInterceptor, versionInterceptor } from './api.interceptors.js';
import { PETICION_PUBLICA } from './api-context.js';
import {
  LIMPIAR_DATOS_SESION,
  PERMITIR_CIERRE_SESION,
  PREPARAR_DATOS_SESION,
  RESTAURAR_DATOS_SESION,
  SessionService,
} from './session.service.js';
import { TransporteSesion } from './transporte-sesion.js';
import { SUPERFICIE_SESION } from './coordinacion-sesion.js';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { BaseLocal } from '../data/base-local.js';
import { DatosSesion } from '../data/datos-sesion.js';
import { RepositorioClientes } from '../data/repositorio-clientes.js';

const entrada = { correo: 'persona@example.invalid', password: 'ClaveSintetica23' };
const token = 'a'.repeat(120);
const tokenNuevo = 'b'.repeat(120);
function preparar() {
  const transporte = {
    iniciar: vi.fn(async () => ({ access_token: token, expires_in: 900 as const })),
    renovar: vi.fn(async () => ({ access_token: tokenNuevo, expires_in: 900 as const })),
    cambiarEmpresa: vi.fn(async () => ({ access_token: tokenNuevo, expires_in: 900 as const })),
    cerrar: vi.fn(async () => {}),
    olvidar: vi.fn(async () => {}),
  };
  const limpiar = vi.fn(async () => {});
  const permitir = vi.fn(async () => true);
  const prepararDatos = vi.fn(async () => {});
  const restaurarDatos = vi.fn<() => Promise<LecturaSesionLocal | null>>(async () => null);
  TestBed.configureTestingModule({
    providers: [
      { provide: SUPERFICIE_SESION, useValue: { nativo: true } },
      provideHttpClient(withInterceptors([errorApiInterceptor, versionInterceptor])),
      provideHttpClientTesting(),
      { provide: TransporteSesion, useValue: transporte },
      { provide: LIMPIAR_DATOS_SESION, useValue: limpiar },
      { provide: PERMITIR_CIERRE_SESION, useValue: permitir },
      { provide: PREPARAR_DATOS_SESION, useValue: prepararDatos },
      { provide: RESTAURAR_DATOS_SESION, useValue: restaurarDatos },
    ],
  });
  return {
    session: TestBed.inject(SessionService),
    acceso: TestBed.inject(AccesoService),
    http: TestBed.inject(HttpTestingController),
    transporte,
    limpiar,
    permitir,
    prepararDatos,
    restaurarDatos,
  };
}
async function responder(http: HttpTestingController, esperado = tokenNuevo) {
  const datos = crearAccesoDiseno().sesion();
  if (!datos) throw new Error('Faltan los datos sintéticos.');
  const me = await vi.waitFor(() => http.expectOne('/api/v1/me'));
  const suscripcion = http.expectOne('/api/v1/empresa/suscripcion');
  expect(me.request.headers.get('Authorization')).toBe(`Bearer ${esperado}`);
  expect(me.request.context.get(PETICION_PUBLICA)).toBe(true);
  me.flush(datos.perfil);
  suscripcion.flush(datos.suscripcion);
}
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

describe('sesión en memoria y derechos del API', () => {
  it('no abre lectura local si falla la coordinación entre pestañas', async () => {
    const { session, transporte, restaurarDatos } = preparar();
    transporte.renovar.mockRejectedValueOnce(
      new ApiError(0, 'COORDINACION_NO_DISPONIBLE', 'Falla sintética'),
    );
    await session.restaurar();
    expect(restaurarDatos).not.toHaveBeenCalled();
    expect(session.estado()).toBe('error');
  });
  it('una revocación durante la lectura pendiente impide reabrir acceso local', async () => {
    const { session, transporte, restaurarDatos, acceso } = preparar();
    const fixture = crearAccesoDiseno().sesion();
    if (!fixture) throw new Error('Faltan datos sintéticos.');
    let resolver: ((lectura: LecturaSesionLocal) => void) | undefined;
    restaurarDatos.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolver = resolve;
        }),
    );
    transporte.renovar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const restaurar = session.restaurar();
    await vi.waitFor(() => expect(restaurarDatos).toHaveBeenCalledOnce());
    await session.revocar(session.contextoActual());
    resolver?.({
      usuario: { id: fixture.perfil.usuario.id },
      empresa: { id: fixture.perfil.empresa.id },
      membresia: fixture.perfil.membresia,
      permisos: fixture.perfil.permisos,
      capacidades: fixture.suscripcion.capacidades,
      modo: fixture.suscripcion.modo,
      verificada_en: new Date().toISOString(),
    });
    await restaurar;
    expect(session.estado()).toBe('sin-sesion');
    expect(acceso.permite()).toBe(false);
    expect(session.tokenActual()).toBeNull();
  });
  it('abre lectura local tras falla de red y vuelve a comprobar derechos al reconectar', async () => {
    const { session, transporte, restaurarDatos, acceso, http } = preparar();
    const fixture = crearAccesoDiseno().sesion();
    if (!fixture) throw new Error('Faltan datos sintéticos.');
    const base = new BaseLocal('sesion-lectura', { indexedDB: new IDBFactory(), IDBKeyRange });
    try {
      await new DatosSesion(base).preparar(fixture.perfil, fixture.suscripcion);
      const datos = new DatosSesion(base);
      restaurarDatos.mockImplementation(() => datos.restaurarLectura());
      transporte.renovar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      await session.restaurar();
      expect(session.estado()).toBe('local');
      expect(session.tokenActual()).toBeNull();
      expect(session.requiereRenovacion()).toBe(true);
      expect(acceso.sesion()).toBeNull();
      expect(acceso.local()?.empresa.id).toBe(fixture.perfil.empresa.id);
      expect(acceso.permite({ capacidad: 'crm', consulta: true })).toBe(true);
      const renovar = session.renovar();
      await responder(http);
      await renovar;
      expect(session.estado()).toBe('activa');
      expect(acceso.local()).toBeNull();
      expect(session.tokenActual()).toBe(tokenNuevo);
    } finally {
      await base.delete();
    }
  });
  it.each([401, 403, 426, 429, 500])(
    'no recupera derechos locales tras rechazo HTTP %s',
    async (status) => {
      const { session, transporte, restaurarDatos, acceso } = preparar();
      transporte.renovar.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await session.restaurar();
      expect(restaurarDatos).not.toHaveBeenCalled();
      expect(acceso.local()).toBeNull();
    },
  );
  it('no recupera derechos locales por una falla de red durante login', async () => {
    const { session, transporte, restaurarDatos } = preparar();
    transporte.iniciar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await expect(session.iniciar(entrada)).rejects.toMatchObject({ status: 0 });
    expect(restaurarDatos).not.toHaveBeenCalled();
  });
  it('un fallo de lectura no publica sesión y muestra un mensaje seguro', async () => {
    const { session, transporte, restaurarDatos, acceso } = preparar();
    transporte.renovar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    restaurarDatos.mockRejectedValueOnce(new Error('Detalle privado sintético'));
    await session.restaurar();
    expect(session.estado()).toBe('error');
    expect(session.fallo()?.code).toBe('ALMACEN_NO_DISPONIBLE');
    expect(session.fallo()?.message).not.toContain('privado');
    expect(acceso.permite()).toBe(false);
  });
  it('con enlaces reales de Dexie protege pendientes y espera el borrado al cerrar', async () => {
    const { session, http, acceso, prepararDatos, limpiar, permitir } = preparar();
    const base = new BaseLocal('sesion-integrada', { indexedDB: new IDBFactory(), IDBKeyRange });
    try {
      const datos = new DatosSesion(base);
      const perfil = crearAccesoDiseno().sesion();
      if (!perfil) throw new Error('Faltan datos sintéticos.');
      prepararDatos.mockImplementation(async () => {
        await datos.preparar(perfil.perfil, perfil.suscripcion);
      });
      limpiar.mockImplementation(() => datos.limpiar());
      permitir.mockImplementation(async () => (await datos.contarPendientes()) === 0);
      const inicio = session.iniciar(entrada);
      await responder(http, token);
      await inicio;
      const ambito = datos.actual();
      if (!ambito) throw new Error('Falta el ámbito local.');
      const repo = new RepositorioClientes(base, ambito.contexto);
      const cliente = await repo.crear({
        tipo: 'persona',
        nombre: 'Cliente sintético',
        ciclo: 'cliente',
      });
      await expect(session.cerrar()).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
      expect(acceso.permite()).toBe(true);
      expect(await repo.obtener(cliente.id)).toBeTruthy();
      permitir.mockResolvedValue(true);
      await session.cerrar();
      expect(datos.actual()).toBeNull();
      expect(session.tokenActual()).toBeNull();
      for (const tabla of base.tables) expect(await tabla.count()).toBe(0);
    } finally {
      await base.delete();
    }
  });
  it('espera la preparación local antes de publicar acceso y token', async () => {
    const { session, http, acceso, prepararDatos } = preparar();
    let liberar: (() => void) | undefined;
    prepararDatos.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          liberar = resolve;
        }),
    );
    const inicio = session.iniciar(entrada);
    await responder(http, token);
    await vi.waitFor(() => expect(prepararDatos).toHaveBeenCalledOnce());
    expect(session.tokenActual()).toBeNull();
    expect(acceso.permite()).toBe(false);
    liberar?.();
    await inicio;
    expect(session.estado()).toBe('activa');
    expect(acceso.permite()).toBe(true);
  });
  it('un fallo del almacén local impide publicar sesión y conserva un mensaje seguro', async () => {
    const { session, http, acceso, prepararDatos } = preparar();
    prepararDatos.mockRejectedValueOnce(new Error('Falla privada sintética de IndexedDB'));
    const inicio = session.iniciar(entrada);
    const comprobar = expect(inicio).rejects.toMatchObject({
      status: 503,
      code: 'ALMACEN_NO_DISPONIBLE',
    });
    await responder(http, token);
    await comprobar;
    expect(session.tokenActual()).toBeNull();
    expect(acceso.permite()).toBe(false);
    expect(session.fallo()?.message).not.toContain('privada');
  });
  it('consulta pendientes antes de login aunque todavía no exista token en memoria', async () => {
    const { session, permitir, transporte, limpiar } = preparar();
    permitir.mockResolvedValue(false);
    await expect(session.iniciar(entrada)).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
    expect(transporte.iniciar).not.toHaveBeenCalled();
    expect(limpiar).not.toHaveBeenCalled();
  });
  it('confirma acceso solamente al validar perfil y suscripción de la misma empresa', async () => {
    const { session, acceso, http } = preparar();
    const inicio = session.iniciar(entrada);
    expect(acceso.permite()).toBe(false);
    expect(session.tokenActual()).toBeNull();
    await responder(http, token);
    await inicio;
    expect(session.estado()).toBe('activa');
    expect(session.tokenActual()).toBe(token);
    expect(acceso.permite({ capacidad: 'inventario', permiso: 'inventario.ver' })).toBe(true);
    expect(session.requiereRenovacion()).toBe(false);
  });
  it('comparte una sola rotación y las consultas de derechos entre veinte llamadas', async () => {
    const { session, transporte, http } = preparar();
    const llamadas = Array.from({ length: 20 }, () => session.renovar());
    expect(llamadas.every((llamada) => llamada === llamadas[0])).toBe(true);
    await responder(http);
    expect(await Promise.all(llamadas)).toEqual(Array<string>(20).fill(tokenNuevo));
    expect(transporte.renovar).toHaveBeenCalledOnce();
  });
  it('restaura una sola vez y espera los derechos antes de resolver el arranque', async () => {
    const { session, transporte, http, acceso } = preparar();
    let termino = false;
    const restaurar = session.restaurar().then(() => {
      termino = true;
    });
    const segundo = session.restaurar();
    await vi.waitFor(() => expect(transporte.renovar).toHaveBeenCalledOnce());
    expect(termino).toBe(false);
    expect(acceso.permite()).toBe(false);
    await responder(http);
    await Promise.all([restaurar, segundo]);
    expect(termino).toBe(true);
    expect(acceso.permite()).toBe(true);
  });
  it('un 401 tardío del token anterior usa el vigente sin otra rotación', async () => {
    const { session, transporte, http } = preparar();
    const inicio = session.iniciar(entrada);
    await responder(http, token);
    await inicio;
    const renovar = session.renovar(token);
    await responder(http);
    await renovar;
    expect(await session.renovar(token)).toBe(tokenNuevo);
    expect(transporte.renovar).toHaveBeenCalledOnce();
  });
  it.each(['perfil', 'suscripcion', 'empresa'] as const)(
    'descarta todo si falla la validación de %s',
    async (caso) => {
      const { session, http, acceso } = preparar();
      const datos = crearAccesoDiseno().sesion();
      if (!datos) throw new Error('Faltan los datos sintéticos.');
      if (caso === 'empresa')
        datos.suscripcion.suscripcion.empresa_id = '019a0000-0000-7000-8000-000000000099';
      const iniciar = session.iniciar(entrada);
      const comprobar = expect(iniciar).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
      (await vi.waitFor(() => http.expectOne('/api/v1/me'))).flush(
        caso === 'perfil' ? {} : datos.perfil,
      );
      http
        .expectOne('/api/v1/empresa/suscripcion')
        .flush(caso === 'suscripcion' ? {} : datos.suscripcion);
      await comprobar;
      expect(acceso.permite()).toBe(false);
      expect(session.tokenActual()).toBeNull();
    },
  );
  it.each([401, 403, 0, 426])(
    'conserva el error %s, sin bloquear las rutas públicas al restaurar',
    async (status) => {
      const { session, transporte, limpiar, acceso } = preparar();
      transporte.renovar.mockRejectedValueOnce(new HttpErrorResponse({ status }));
      await session.restaurar();
      expect(session.fallo()?.status).toBe(status);
      expect(session.estado()).toBe(status === 401 ? 'sin-sesion' : 'error');
      expect(limpiar).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      expect(acceso.permite()).toBe(false);
    },
  );
  it('renueva quince segundos antes de vencer usando solo estado en memoria', async () => {
    const { session, http } = preparar();
    const iniciar = session.iniciar(entrada);
    await responder(http, token);
    await iniciar;
    const reloj = vi.spyOn(Date, 'now');
    const ahora = Date.now();
    reloj.mockReturnValue(ahora + 885_001);
    expect(session.requiereRenovacion()).toBe(true);
  });
  it('serializa el cierre detrás de una renovación y no resucita la sesión al terminar', async () => {
    const { session, http, transporte, acceso, limpiar } = preparar();
    const renovar = session.renovar();
    const cerrar = session.cerrar(true);
    await responder(http);
    await renovar;
    await cerrar;
    expect(transporte.cerrar).toHaveBeenCalledExactlyOnceWith(true);
    expect(session.tokenActual()).toBeNull();
    expect(acceso.permite()).toBe(false);
    expect(limpiar).toHaveBeenCalledOnce();
  });
  it('no cierra ni borra datos si la comprobación de pendientes lo impide', async () => {
    const { session, http, permitir, transporte, limpiar } = preparar();
    const iniciar = session.iniciar(entrada);
    await responder(http, token);
    await iniciar;
    limpiar.mockClear();
    permitir.mockResolvedValue(false);
    await expect(session.cerrar()).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
    expect(transporte.cerrar).not.toHaveBeenCalled();
    expect(limpiar).not.toHaveBeenCalled();
    expect(session.tokenActual()).toBe(token);
  });
  it('borra acceso y datos aunque falle el cierre remoto y conserva el error para avisar', async () => {
    const { session, http, transporte, acceso, limpiar } = preparar();
    const iniciar = session.iniciar(entrada);
    await responder(http, token);
    await iniciar;
    limpiar.mockClear();
    transporte.cerrar.mockRejectedValueOnce(
      new ApiError(0, 'SIN_CONEXION', 'No se pudo conectar.'),
    );
    await expect(session.cerrar()).rejects.toMatchObject({ code: 'SIN_CONEXION' });
    expect(session.tokenActual()).toBeNull();
    expect(acceso.permite()).toBe(false);
    expect(limpiar).toHaveBeenCalledOnce();
  });
  it('un rechazo de un contexto anterior no revoca una sesión iniciada después', async () => {
    const { session, http, acceso } = preparar();
    const anterior = session.contextoActual();
    const iniciar = session.iniciar(entrada);
    await responder(http, token);
    await iniciar;
    await session.revocar(anterior);
    expect(acceso.permite()).toBe(true);
    await session.revocar(session.contextoActual());
    expect(acceso.permite()).toBe(false);
    expect(session.tokenActual()).toBeNull();
  });
  it('si falla la limpieza local, nunca activa la sesión nueva', async () => {
    const { session, limpiar, transporte, acceso } = preparar();
    limpiar.mockRejectedValueOnce(new Error('fallo privado de la base local'));
    await expect(session.iniciar(entrada)).rejects.toMatchObject({ code: 'ERROR_INTERNO' });
    expect(transporte.iniciar).not.toHaveBeenCalled();
    expect(acceso.permite()).toBe(false);
  });

  it('dos sesiones comparten la rotación del coordinador y validan sus derechos por separado', async () => {
    const { session, http, transporte } = preparar();
    const contexto = createEnvironmentInjector(
      [SessionService, AccesoService],
      TestBed.inject(EnvironmentInjector),
    );
    try {
      const segunda = contexto.get(SessionService);
      const primeraCarga = session.renovar();
      const segundaCarga = segunda.renovar();
      await responder(http);
      await primeraCarga;
      await responder(http);
      await segundaCarga;
      expect(transporte.renovar).toHaveBeenCalledOnce();
      expect(segunda.tokenActual()).toBe(session.tokenActual());
      expect(contexto.get(AccesoService).permite()).toBe(true);
    } finally {
      contexto.destroy();
    }
  });

  it('un cambio de empresa comprobado limpia datos e invalida el contexto de peticiones anterior', async () => {
    const { session, http, limpiar } = preparar();
    const inicio = session.iniciar(entrada);
    await responder(http, token);
    await inicio;
    const anterior = session.contextoActual();
    limpiar.mockClear();
    const datos = crearAccesoDiseno().sesion();
    if (!datos) throw new Error('Faltan los datos sintéticos.');
    datos.perfil.empresa.id = '019a0000-0000-7000-8000-000000000099';
    datos.suscripcion.suscripcion.empresa_id = datos.perfil.empresa.id;
    const renovar = session.renovar(token);
    (await vi.waitFor(() => http.expectOne('/api/v1/me'))).flush(datos.perfil);
    http.expectOne('/api/v1/empresa/suscripcion').flush(datos.suscripcion);
    await renovar;
    expect(session.contextoActual()).toBeGreaterThan(anterior);
    expect(limpiar).toHaveBeenCalledOnce();
  });

  it('no reemplaza una sesión activa mientras haya pendientes sin confirmar', async () => {
    const { session, http, permitir, limpiar, transporte } = preparar();
    const inicio = session.iniciar(entrada);
    await responder(http, token);
    await inicio;
    permitir.mockResolvedValue(false);
    limpiar.mockClear();
    transporte.iniciar.mockClear();
    await expect(session.iniciar(entrada)).rejects.toMatchObject({ code: 'ESTADO_INVALIDO' });
    expect(limpiar).not.toHaveBeenCalled();
    expect(transporte.iniciar).not.toHaveBeenCalled();
    expect(session.tokenActual()).toBe(token);
  });

  it('los cambios pendientes conservan el negocio activo y bloquean la rotación', async () => {
    const { session, http, limpiar, transporte } = preparar();
    const inicio = session.iniciar(entrada);
    await responder(http, token);
    await inicio;

    limpiar.mockRejectedValueOnce(new ApiError(409, 'ESTADO_INVALIDO', 'Cambios pendientes.'));
    await expect(
      session.cambiarEmpresa('019a0000-0000-7000-8000-000000000099'),
    ).rejects.toMatchObject({
      code: 'ESTADO_INVALIDO',
    });
    expect(transporte.cambiarEmpresa).not.toHaveBeenCalled();
    expect(session.tokenActual()).toBe(token);
    expect(session.estado()).toBe('activa');
  });

  it('restaura el negocio anterior si la membresía elegida dejó de estar disponible', async () => {
    const { session, http, transporte, acceso } = preparar();
    const inicio = session.iniciar(entrada);
    await responder(http, token);
    await inicio;
    const anterior = acceso.sesion()?.perfil;
    transporte.cambiarEmpresa.mockRejectedValueOnce(
      new ApiError(404, 'NO_ENCONTRADO', 'Membresía inactiva.'),
    );
    const cambio = session.cambiarEmpresa('019a0000-0000-7000-8000-000000000099');
    const rechazo = expect(cambio).rejects.toMatchObject({ code: 'NO_ENCONTRADO' });
    await responder(http);
    await rechazo;

    expect(transporte.renovar).toHaveBeenCalledOnce();
    expect(acceso.sesion()?.perfil).toEqual(anterior);
    expect(session.estado()).toBe('activa');
  });
});
