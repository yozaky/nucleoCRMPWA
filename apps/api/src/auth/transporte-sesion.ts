import type { Request, Response } from 'express';
import type { TokensSesion } from './sesiones.service.js';
import { DURACION_REFRESH_MS } from './seguridad.js';
import { HttpException } from '@nestjs/common';
import { ProblemException } from '../common/problem-details.filter.js';

export const COOKIE_REFRESH = 'nucleo_refresh';
export const RUTA_COOKIE_REFRESH = '/api/v1/auth';

/** En producción el frente y la API viven en dominios distintos: la cookie debe cruzarlos. */
function atributosCookie(produccion: boolean) {
  return {
    httpOnly: true,
    secure: produccion,
    sameSite: produccion ? ('none' as const) : ('lax' as const),
    path: RUTA_COOKIE_REFRESH,
  };
}

export function borrarCookieSesion(
  peticion: Request,
  respuesta: Response,
  produccion: boolean,
): void {
  if (peticion.get('X-Client') === 'native') return;
  respuesta.clearCookie(COOKIE_REFRESH, atributosCookie(produccion));
}

export async function conRefresh<T>(
  entrada: { refresh_token?: string | undefined },
  peticion: Request,
  respuesta: Response,
  produccion: boolean,
  origen: string,
  accion: (token: string) => Promise<T>,
): Promise<T> {
  try {
    let token: string | undefined;
    if (peticion.get('X-Client') === 'native') {
      token = entrada.refresh_token;
    } else {
      if (peticion.get('Origin') !== origen)
        throw new ProblemException(
          403,
          'SIN_PERMISO',
          'No se pudo verificar el origen de la solicitud.',
        );
      if (entrada.refresh_token !== undefined)
        throw new ProblemException(
          400,
          'VALIDACION',
          'La sesión web se renueva mediante su cookie.',
        );
      const cookies = (peticion.get('Cookie') ?? '')
        .split(';')
        .map((parte) => parte.trim())
        .filter((parte) => parte.startsWith(`${COOKIE_REFRESH}=`));
      if (cookies.length === 1) token = cookies[0]?.slice(COOKIE_REFRESH.length + 1);
      if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) token = undefined;
    }
    if (!token) throw new ProblemException(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
    return await accion(token);
  } catch (error) {
    if (error instanceof HttpException && error.getStatus() === 401)
      borrarCookieSesion(peticion, respuesta, produccion);
    throw error;
  }
}

/** La cabecera nativa solo cambia el transporte; siempre se exigen credenciales. */
export function entregarSesion(
  tokens: TokensSesion,
  peticion: Request,
  respuesta: Response,
  produccion: boolean,
) {
  if (peticion.get('X-Client') === 'native') return tokens;
  respuesta.cookie(COOKIE_REFRESH, tokens.refresh_token, {
    ...atributosCookie(produccion),
    maxAge: DURACION_REFRESH_MS,
  });
  return {
    access_token: tokens.access_token,
    token_type: tokens.token_type,
    expires_in: tokens.expires_in,
  };
}
