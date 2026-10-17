import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CoordinacionSesion,
  SUPERFICIE_SESION,
  type CanalSesion,
  type ControlSesion,
  type SuperficieSesion,
} from './coordinacion-sesion.js';

class BloqueoCompartido {
  private cola: Promise<unknown> = Promise.resolve();
  readonly bloquear = <T>(accion: () => Promise<T>): Promise<T> => {
    const resultado = this.cola.then(accion);
    this.cola = resultado.catch(() => {});
    return resultado;
  };
}
class CanalesMemoria {
  private readonly receptores = new Set<(datos: unknown) => void>();
  readonly mensajes: unknown[] = [];
  readonly cerrar = vi.fn();
  readonly crear = vi.fn((): CanalSesion => {
    let recibir = (_datos: unknown) => {
      void _datos;
    };
    const receptor = (datos: unknown) => recibir(datos);
    this.receptores.add(receptor);
    return {
      enviar: (datos) => {
        this.mensajes.push(structuredClone(datos));
        for (const otro of this.receptores)
          if (otro !== receptor) {
            queueMicrotask(() => otro(structuredClone(datos)));
          }
      },
      escuchar: (oyente) => {
        recibir = oyente;
        return () => {
          recibir = () => {};
        };
      },
      cerrar: () => {
        this.receptores.delete(receptor);
        this.cerrar();
      },
    };
  });
  entregar(datos: unknown): void {
    for (const recibir of this.receptores) recibir(structuredClone(datos));
  }
}
const contextos: EnvironmentInjector[] = [];
function crear(superficie: SuperficieSesion) {
  const contexto = createEnvironmentInjector(
    [CoordinacionSesion, { provide: SUPERFICIE_SESION, useValue: superficie }],
    TestBed.inject(EnvironmentInjector),
  );
  contextos.push(contexto);
  return { sesion: contexto.get(CoordinacionSesion), contexto };
}
function crearWeb() {
  const bloqueo = new BloqueoCompartido();
  const canales = new CanalesMemoria();
  const superficie = { nativo: false, bloquear: bloqueo.bloquear, crearCanal: canales.crear };
  return { a: crear(superficie).sesion, b: crear(superficie).sesion, canales };
}
const token = { access_token: 'a'.repeat(120), expira_en: Date.now() + 900_000 };
afterEach(() => {
  for (const contexto of contextos.splice(0)) if (!contexto.destroyed) contexto.destroy();
  TestBed.resetTestingModule();
});

describe('coordinación de sesión entre pestañas', () => {
  it('comparte un solo resultado de rotación concurrente con dos pestañas', async () => {
    const { a, b, canales } = crearWeb();
    const renovarServidor = vi.fn(async () => token);
    const renovar = async (control: ControlSesion) => {
      const vigente = control.leer().token;
      if (vigente) return vigente;
      const nuevo = await renovarServidor();
      control.guardar(nuevo);
      return nuevo;
    };
    const resultados = await Promise.all([a.ejecutar(renovar), b.ejecutar(renovar)]);
    expect(resultados).toEqual([token, token]);
    expect(renovarServidor).toHaveBeenCalledOnce();
    expect(
      canales.mensajes.some((mensaje) => JSON.stringify(mensaje).includes('refresh_token')),
    ).toBe(false);
  });
  it('mantiene el bloqueo hasta terminar la acción y no solapa escritores', async () => {
    const { a, b } = crearWeb();
    let liberar: (() => void) | undefined;
    const terminado = new Promise<void>((resolver) => {
      liberar = resolver;
    });
    const orden: string[] = [];
    const primera = a.ejecutar(async () => {
      orden.push('primera');
      await terminado;
      orden.push('fin');
    });
    const segunda = b.ejecutar(async () => {
      orden.push('segunda');
    });
    await vi.waitFor(() => expect(orden).toEqual(['primera']));
    liberar?.();
    await Promise.all([primera, segunda]);
    expect(orden).toEqual(['primera', 'fin', 'segunda']);
  });
  it('consulta al escritor anterior aunque la nueva pestaña no haya recibido su anuncio', async () => {
    const bloqueo = new BloqueoCompartido();
    const canales = new CanalesMemoria();
    const superficie = { nativo: false, bloquear: bloqueo.bloquear, crearCanal: canales.crear };
    const primera = crear(superficie).sesion;
    await primera.ejecutar(async (control) => {
      control.guardar(token);
    });
    const nueva = crear(superficie).sesion;
    expect(await nueva.ejecutar(async (control) => control.leer().token)).toEqual(token);
  });
  it('propaga el cierre y no resucita un token de una revisión anterior', async () => {
    const { a, b, canales } = crearWeb();
    await b.ejecutar(async () => {});
    const recibir = vi.fn();
    b.escuchar(recibir);
    await a.ejecutar(async (control) => {
      control.guardar(token);
    });
    await a.ejecutar(async (control) => {
      control.guardar(null);
    });
    await vi.waitFor(() => expect(recibir).toHaveBeenLastCalledWith({ revision: 2, token: null }));
    canales.entregar({ tipo: 'estado', sesion: { revision: 1, token } });
    expect(await b.ejecutar(async (control) => control.leer())).toEqual({
      revision: 2,
      token: null,
    });
  });
  it.each([
    null,
    'texto',
    { tipo: 'otro' },
    { tipo: 'estado', sesion: { revision: -1, token } },
    { tipo: 'estado', sesion: { revision: 20, token: { access_token: 'corto', expira_en: 123 } } },
    { tipo: 'estado', sesion: { revision: 20, token: { ...token, expira_en: 'texto' } } },
  ])('ignora mensajes corruptos sin cambiar la revisión', async (mensaje) => {
    const { a, canales } = crearWeb();
    await a.ejecutar(async () => {});
    canales.entregar(mensaje);
    expect(await a.ejecutar(async (control) => control.leer())).toEqual({
      revision: 0,
      token: null,
    });
  });
  it('serializa la sesión nativa sin crear canales ni depender de Web Locks', async () => {
    const canal = vi.fn();
    const { sesion } = crear({ nativo: true, crearCanal: canal });
    const primero = sesion.ejecutar(async (control) => {
      control.guardar(token);
    });
    const segundo = sesion.ejecutar(async (control) => control.leer());
    await primero;
    expect(await segundo).toEqual({ revision: 1, token });
    expect(canal).not.toHaveBeenCalled();
  });
  it('no ejecuta una rotación web si no puede garantizar su exclusión entre pestañas', async () => {
    const { sesion } = crear({ nativo: false });
    const renovar = vi.fn();
    await expect(sesion.ejecutar(renovar)).rejects.toMatchObject({
      code: 'COORDINACION_NO_DISPONIBLE',
    });
    expect(renovar).not.toHaveBeenCalled();
  });
  it('permite otra operación después de una acción rechazada sin perder la cola', async () => {
    const { a } = crearWeb();
    await expect(
      a.ejecutar(async () => {
        throw new Error('fallo sintético');
      }),
    ).rejects.toThrow('fallo sintético');
    expect(await a.ejecutar(async () => 'correcto')).toBe('correcto');
  });
  it('impide usar un control fuera del bloqueo y protege su copia en memoria', async () => {
    const { a } = crearWeb();
    let controlGuardado: ControlSesion | undefined;
    await a.ejecutar(async (control) => {
      controlGuardado = control;
      control.guardar(token);
      const copia = control.leer();
      Object.assign(copia, { token: null });
      expect(control.leer().token).toEqual(token);
    });
    expect(() => controlGuardado?.guardar(null)).toThrow();
  });
  it('retira canal y oyentes al destruirse y rechaza nuevas operaciones', async () => {
    const canales = new CanalesMemoria();
    const bloqueo = new BloqueoCompartido();
    const { sesion, contexto } = crear({
      nativo: false,
      bloquear: bloqueo.bloquear,
      crearCanal: canales.crear,
    });
    await sesion.ejecutar(async () => {});
    const recibir = vi.fn();
    sesion.escuchar(recibir);
    contexto.destroy();
    canales.entregar({ tipo: 'estado', sesion: { revision: 5, token } });
    expect(recibir).not.toHaveBeenCalled();
    expect(canales.cerrar).toHaveBeenCalledOnce();
    await expect(sesion.ejecutar(async () => {})).rejects.toMatchObject({
      code: 'COORDINACION_NO_DISPONIBLE',
    });
  });
});
