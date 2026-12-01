import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from './api-error.js';
import type { ResultadoMotorSync } from './motor-sync.js';
import {
  crearBloqueoWebSync,
  ProgramadorSync,
  type EntornoProgramadorSync,
  type SuperficieBloqueoSync,
  type BloqueoSync,
} from './programador-sync.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
const completo: ResultadoMotorSync = {
  estado: 'completo',
  continuar: false,
  descarga: { tipo: 'pull', aplicados: 0 },
};
function preparar() {
  const control = { disponible: true };
  const ejecutar = vi.fn<EntornoProgramadorSync['ejecutar']>(async () => completo);
  const bloquear = vi.fn<EntornoProgramadorSync['bloquear']>(async (_signal, accion) => {
    void _signal;
    await accion();
  });
  const estado = vi.fn();
  const resultado = vi.fn();
  const fallo = vi.fn();
  const programador = new ProgramadorSync({
    disponible: () => control.disponible,
    ejecutar,
    bloquear,
    estado,
    resultado,
    fallo,
  });
  return { control, ejecutar, bloquear, estado, resultado, fallo, programador };
}
function errorConEspera(espera: number, limitado = false): ResultadoMotorSync {
  return {
    estado: limitado ? 'limitado' : 'fallo',
    reintentar_ms: espera,
    error: new ApiError(
      limitado ? 429 : 0,
      limitado ? 'LIMITE_DE_PETICIONES' : 'SIN_CONEXION',
      'Falla sintética',
    ),
  };
}
function pendiente<T>() {
  let resolver: ((valor: T) => void) | undefined;
  const promesa = new Promise<T>((resolve) => {
    resolver = resolve;
  });
  return { promesa, resolver: (valor: T) => resolver?.(valor) };
}

it('agrupa veinte disparadores inmediatos en un ciclo y no hace polling al terminar', async () => {
  const { programador, ejecutar, resultado } = preparar();
  for (let n = 0; n < 20; n++) programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledOnce();
  expect(resultado).toHaveBeenCalledWith(completo);
  await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
  expect(ejecutar).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('espera dos segundos desde el último cambio y una petición manual adelanta esa agrupación', async () => {
  const { programador, ejecutar } = preparar();
  programador.solicitar('cambio');
  await vi.advanceTimersByTimeAsync(1500);
  programador.solicitar('cambio');
  await vi.advanceTimersByTimeAsync(1999);
  expect(ejecutar).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(ejecutar).toHaveBeenCalledOnce();
  programador.solicitar('cambio');
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledTimes(2);
});

it('un cambio posterior no retrasa una petición inmediata ya programada', async () => {
  const { programador, ejecutar } = preparar();
  programador.solicitar('primer-plano');
  programador.solicitar('cambio');
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledOnce();
});

it('conserva cambios que llegan durante la red y los envía después sin ejecutar ciclos paralelos', async () => {
  const { programador, ejecutar } = preparar();
  const red = pendiente<ResultadoMotorSync>();
  ejecutar.mockReturnValueOnce(red.promesa);
  programador.solicitar('conexion');
  await vi.advanceTimersByTimeAsync(0);
  for (let n = 0; n < 20; n++) programador.solicitar('cambio');
  await vi.advanceTimersByTimeAsync(3000);
  expect(ejecutar).toHaveBeenCalledOnce();
  red.resolver(completo);
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(ejecutar).toHaveBeenCalledTimes(2);
});

it('volver a primer plano durante un ciclo vigente no agrega otra descarga', async () => {
  const { programador, ejecutar } = preparar();
  const red = pendiente<ResultadoMotorSync>();
  ejecutar.mockReturnValueOnce(red.promesa);
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  programador.reanudar('primer-plano');
  red.resolver(completo);
  await vi.advanceTimersByTimeAsync(1000);
  expect(ejecutar).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it('continúa otro ciclo si el motor cedió al pull por alcanzar veinte lotes', async () => {
  const { programador, ejecutar } = preparar();
  ejecutar.mockResolvedValueOnce({
    estado: 'completo',
    continuar: true,
    descarga: { tipo: 'pull', aplicados: 0 },
  });
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(1);
  expect(ejecutar).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('la pausa tras un ciclo completo ignora disparadores ambientales y el siguiente evento real sincroniza', async () => {
  const { programador, ejecutar } = preparar();
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledOnce();
  programador.solicitar('primer-plano');
  programador.solicitar('conexion');
  programador.reanudar();
  await vi.advanceTimersByTimeAsync(14_999);
  expect(ejecutar).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  programador.solicitar('primer-plano');
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledTimes(2);
});

it('un cambio o una petición manual no esperan la pausa entre ciclos', async () => {
  const { programador, ejecutar } = preparar();
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  programador.solicitar('cambio');
  await vi.advanceTimersByTimeAsync(2000);
  expect(ejecutar).toHaveBeenCalledTimes(2);
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledTimes(3);
});

it.each([2000, 5000, 15_000, 60_000])(
  'respeta la espera de %s ms indicada por el motor',
  async (espera) => {
    const { programador, ejecutar } = preparar();
    ejecutar.mockResolvedValueOnce(errorConEspera(espera));
    programador.solicitar('apertura');
    await vi.advanceTimersByTimeAsync(0);
    programador.solicitar('primer-plano');
    programador.solicitar('conexion');
    programador.solicitar('manual');
    await vi.advanceTimersByTimeAsync(espera - 1);
    expect(ejecutar).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  },
);

it('ni volver a primer plano ni pulsar manual evita los sesenta segundos de 429', async () => {
  const { programador, ejecutar } = preparar();
  ejecutar.mockResolvedValueOnce(errorConEspera(60_000, true));
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  programador.pausar();
  await vi.advanceTimersByTimeAsync(10_000);
  programador.reanudar();
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(49_999);
  expect(ejecutar).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(ejecutar).toHaveBeenCalledTimes(2);
});

it('pausar retira timers y un entorno no disponible no adquiere bloqueo ni llama al motor', async () => {
  const { programador, ejecutar, bloquear, control } = preparar();
  programador.solicitar('cambio');
  control.disponible = false;
  programador.pausar();
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(ejecutar).not.toHaveBeenCalled();
  expect(bloquear).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  control.disponible = true;
  programador.reanudar();
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).toHaveBeenCalledOnce();
});

it('no inicia trabajo si el entorno dejó de estar disponible antes de disparar el timer', async () => {
  const { programador, ejecutar, control } = preparar();
  programador.solicitar('apertura');
  control.disponible = false;
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).not.toHaveBeenCalled();
});

it('pausar invalida la respuesta en vuelo, y reanudar espera a que termine antes del nuevo ciclo', async () => {
  const { programador, ejecutar, resultado } = preparar();
  const red = pendiente<ResultadoMotorSync>();
  ejecutar.mockReturnValueOnce(red.promesa);
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(0);
  const vigente = ejecutar.mock.calls[0]?.[0];
  expect(vigente?.()).toBe(true);
  programador.pausar();
  expect(vigente?.()).toBe(false);
  programador.reanudar();
  await vi.advanceTimersByTimeAsync(2000);
  expect(ejecutar).toHaveBeenCalledOnce();
  red.resolver(errorConEspera(60_000, true));
  await vi.advanceTimersByTimeAsync(1);
  expect(ejecutar).toHaveBeenCalledTimes(2);
  expect(resultado).toHaveBeenCalledExactlyOnceWith(completo);
});

it.each(['sesion', 'actualizar', 'sin-permiso', 'almacen', 'sin-conexion', 'cancelado'] as const)(
  '%s detiene el ciclo sin programar reintentos automáticos',
  async (estado) => {
    const { programador, ejecutar } = preparar();
    const resultado: ResultadoMotorSync =
      estado === 'sesion' || estado === 'actualizar' || estado === 'sin-permiso'
        ? {
            estado,
            error: new ApiError(401, 'NO_AUTENTICADO', 'Falla sintética'),
            reintentar_ms: null,
          }
        : { estado };
    ejecutar.mockResolvedValueOnce(resultado);
    programador.solicitar('apertura');
    await vi.advanceTimersByTimeAsync(0);
    programador.solicitar('cambio');
    programador.solicitar('conexion');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ejecutar).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    programador.solicitar('manual');
    await vi.advanceTimersByTimeAsync(0);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  },
);

it('destruir impide cualquier ciclo posterior y descarta el resultado tardío', async () => {
  const { programador, ejecutar, resultado } = preparar();
  const red = pendiente<ResultadoMotorSync>();
  ejecutar.mockReturnValueOnce(red.promesa);
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(0);
  programador.destruir();
  programador.destruir();
  programador.reanudar();
  programador.solicitar('manual');
  red.resolver(completo);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(resultado).not.toHaveBeenCalled();
  expect(ejecutar).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['coordinacion', 'ejecucion'] as const)(
  'una falla inesperada de %s se detiene sin conservar detalles privados',
  async (tipo) => {
    const { programador, bloquear, ejecutar, fallo } = preparar();
    if (tipo === 'coordinacion')
      bloquear.mockRejectedValueOnce(new Error('Detalle privado sintético'));
    else ejecutar.mockRejectedValueOnce(new Error('Detalle privado sintético'));
    programador.solicitar('manual');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fallo).toHaveBeenCalledExactlyOnceWith(tipo);
    expect(vi.getTimerCount()).toBe(0);
  },
);

it('el adaptador exige Web Locks y pasa un bloqueo exclusivo con señal cancelable', async () => {
  const accion = vi.fn(async () => {});
  const request = vi
    .fn<SuperficieBloqueoSync['request']>()
    .mockImplementation(async (_nombre, opciones, callback) => {
      void _nombre;
      void opciones;
      if (typeof callback !== 'function') throw new Error('Falta callback de prueba.');
      await callback();
    });
  const signal = new AbortController().signal;
  await crearBloqueoWebSync({ request })(signal, accion);
  expect(request).toHaveBeenCalledWith(
    'nucleo-sync-v1',
    { mode: 'exclusive', signal },
    expect.any(Function),
  );
  expect(accion).toHaveBeenCalledOnce();
  await expect(crearBloqueoWebSync(undefined)(signal, accion)).rejects.toThrow('coordinar');
});

it('una señal cancelada nunca ejecuta trabajo aunque un adaptador entregue tarde el bloqueo', async () => {
  const { programador, bloquear, ejecutar, fallo } = preparar();
  let continuar: (() => Promise<void>) | undefined;
  const espera = pendiente<void>();
  let signal: AbortSignal | undefined;
  bloquear.mockImplementationOnce(async (entrada, accion) => {
    signal = entrada;
    continuar = accion;
    await espera.promesa;
    await accion();
  });
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  programador.pausar();
  expect(signal?.aborted).toBe(true);
  await continuar?.();
  espera.resolver();
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).not.toHaveBeenCalled();
  expect(fallo).not.toHaveBeenCalled();
});

it('dos programadores comparten la exclusión durante toda la red y no se solapan', async () => {
  const primero = preparar();
  const segundo = preparar();
  let cola: Promise<void> = Promise.resolve();
  const bloqueo: BloqueoSync = (signal, accion) => {
    const solicitud = cola.then(async () => {
      if (!signal.aborted) await accion();
    });
    cola = solicitud.catch(() => {});
    return solicitud;
  };
  primero.bloquear.mockImplementation(bloqueo);
  segundo.bloquear.mockImplementation(bloqueo);
  const red = pendiente<ResultadoMotorSync>();
  primero.ejecutar.mockReturnValueOnce(red.promesa);
  primero.programador.solicitar('apertura');
  segundo.programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  expect(primero.ejecutar).toHaveBeenCalledOnce();
  expect(segundo.ejecutar).not.toHaveBeenCalled();
  red.resolver(completo);
  await vi.advanceTimersByTimeAsync(0);
  expect(segundo.ejecutar).toHaveBeenCalledOnce();
  expect(primero.resultado).toHaveBeenCalledBefore(segundo.resultado);
});

it('abortar la espera de un bloqueo no registra una falla ni inicia red', async () => {
  const { programador, bloquear, ejecutar, fallo } = preparar();
  bloquear.mockImplementationOnce(
    (signal) =>
      new Promise((_, reject) => {
        signal.addEventListener(
          'abort',
          () => reject(new DOMException('Cancelación sintética', 'AbortError')),
          { once: true },
        );
      }),
  );
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(0);
  programador.pausar();
  await vi.advanceTimersByTimeAsync(0);
  expect(ejecutar).not.toHaveBeenCalled();
  expect(fallo).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('ajustar la fecha del dispositivo no adelanta ni prolonga el reintento', async () => {
  const { programador, ejecutar } = preparar();
  ejecutar.mockResolvedValueOnce(errorConEspera(5000));
  programador.solicitar('apertura');
  await vi.advanceTimersByTimeAsync(1000);
  vi.setSystemTime(new Date('2040-01-01T00:00:00Z'));
  programador.solicitar('manual');
  await vi.advanceTimersByTimeAsync(3999);
  expect(ejecutar).toHaveBeenCalledOnce();
  vi.setSystemTime(new Date('2020-01-01T00:00:00Z'));
  await vi.advanceTimersByTimeAsync(1);
  expect(ejecutar).toHaveBeenCalledTimes(2);
});
