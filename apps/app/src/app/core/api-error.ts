import { HttpErrorResponse } from '@angular/common/http';
import type { ProblemDetails } from 'shared/http';

type CodigoApi =
  | ProblemDetails['code']
  | 'SIN_CONEXION'
  | 'RESPUESTA_INVALIDA'
  | 'ALMACEN_NO_DISPONIBLE'
  | 'COORDINACION_NO_DISPONIBLE';

/** No conserva cuerpo, URL ni error original: podrían contener credenciales o datos personales. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  constructor(
    readonly status: number,
    readonly code: CodigoApi,
    mensaje: string,
    readonly limite?: Pick<ProblemDetails, 'limite' | 'usado' | 'maximo'>,
  ) {
    super(mensaje);
  }
}

const estados: Record<ProblemDetails['code'], readonly number[]> = {
  VALIDACION: [400, 413, 415],
  NO_AUTENTICADO: [401],
  SIN_PERMISO: [403],
  NO_ENCONTRADO: [404],
  CAPACIDAD_NO_DISPONIBLE: [403],
  LIMITE_DEL_PLAN: [403],
  VERSION_CONFLICT: [409],
  ESTADO_INVALIDO: [409],
  ACTUALIZAR_APP: [426],
  LIMITE_DE_PETICIONES: [429],
  ERROR_INTERNO: [500],
};
const mensajes: Record<number, readonly [CodigoApi, string]> = {
  0: [
    'SIN_CONEXION',
    'No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentar.',
  ],
  400: ['VALIDACION', 'Revisa los datos y vuelve a intentar.'],
  401: ['NO_AUTENTICADO', 'Inicia sesión para continuar.'],
  403: ['SIN_PERMISO', 'No tienes permiso para realizar esta operación.'],
  404: ['NO_ENCONTRADO', 'El registro solicitado no está disponible.'],
  409: ['VERSION_CONFLICT', 'El registro cambió. Actualiza los datos antes de volver a guardar.'],
  413: ['VALIDACION', 'El archivo o los datos exceden el tamaño permitido.'],
  415: ['VALIDACION', 'El tipo de archivo o de contenido no está admitido.'],
  426: ['ACTUALIZAR_APP', 'Actualiza la aplicación para continuar.'],
  429: ['LIMITE_DE_PETICIONES', 'Espera un momento antes de volver a intentar.'],
};

export async function normalizarErrorApi(error: unknown): Promise<ApiError> {
  if (error instanceof ApiError) return error;
  if (error instanceof HttpErrorResponse) {
    // El worker/proxy devuelve 504 si no alcanza al servidor; onLine puede seguir en true.
    if (error.status === 504) {
      const mensaje = mensajes[0];
      if (mensaje) return new ApiError(504, mensaje[0], mensaje[1]);
    }
    if (error.status >= 400 && error.status < 500) {
      try {
        const { problemDetailsSchema } = await import('shared/http');
        const resultado = problemDetailsSchema.safeParse(error.error);
        if (
          resultado.success &&
          resultado.data.status === error.status &&
          estados[resultado.data.code].includes(error.status)
        ) {
          const { code, detail, limite, usado, maximo } = resultado.data;
          return new ApiError(
            error.status,
            code,
            detail,
            code === 'LIMITE_DEL_PLAN' ? { limite, usado, maximo } : undefined,
          );
        }
      } catch {
        // Sin conexión también puede faltar el validador diferido; se usa el mensaje seguro.
      }
    }
    const mensaje = mensajes[error.status];
    if (mensaje) return new ApiError(error.status, mensaje[0], mensaje[1]);
  }
  return new ApiError(
    500,
    'ERROR_INTERNO',
    'No se pudo completar la solicitud. Intenta más tarde.',
  );
}
