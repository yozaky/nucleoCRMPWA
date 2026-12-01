import { randomUUID } from 'node:crypto';
import type { Options } from 'pino-http';
import type { EntornoApi } from '../config/entorno.js';

/** Omite URL, IP, cabeceras, cuerpos y errores originales desde el origen del registro. */
export function opcionesLogger(nivel: EntornoApi['LOG_LEVEL']): Options {
  return {
    level: nivel,
    base: { servicio: 'nucleo-api' },
    hooks: {
      logMethod(argumentos, metodo) {
        const primero: unknown = argumentos[0];
        // Pino copia error.message a msg antes de ejecutar los serializadores.
        if (primero instanceof Error) {
          metodo.call(this, { err: primero }, 'Falló una operación.');
          return;
        }
        if (
          typeof primero === 'object' &&
          primero !== null &&
          'err' in primero &&
          argumentos[1] === undefined
        ) {
          metodo.call(this, primero, 'Falló una operación.');
          return;
        }
        metodo.apply(this, argumentos);
      },
    },
    genReqId: (_peticion, respuesta) => {
      const id = randomUUID();
      respuesta.setHeader('X-Request-Id', id);
      return id;
    },
    serializers: {
      req: (peticion: { id?: unknown; method?: unknown }) => ({
        id: typeof peticion.id === 'string' ? peticion.id : undefined,
        metodo: typeof peticion.method === 'string' ? peticion.method : undefined,
      }),
      res: (respuesta: { statusCode?: unknown }) => ({ estado: respuesta.statusCode }),
      err: () => ({ tipo: 'Error' }),
    },
    redact: {
      paths: [
        'password',
        'codigo',
        'token',
        'refresh_token',
        'correo',
        'telefono',
        'authorization',
        'cookie',
        'headers',
        'body',
        'query',
        'params',
      ],
      remove: true,
    },
    customSuccessMessage: () => 'Petición atendida.',
    customErrorMessage: () => 'La petición falló.',
    customLogLevel: (_peticion, respuesta, error) =>
      error || respuesta.statusCode >= 500
        ? 'error'
        : respuesta.statusCode >= 400
          ? 'warn'
          : 'info',
  };
}
