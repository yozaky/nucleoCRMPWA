import type { Request, Response } from 'express';
import type { TokensSesion } from './sesiones.service.js';
import { DURACION_REFRESH_MS } from './seguridad.js';

export const COOKIE_REFRESH = 'nucleo_refresh';
export const RUTA_COOKIE_REFRESH = '/api/v1/auth';

/** La cabecera nativa solo cambia el transporte; siempre se exigen credenciales. */
export function entregarSesion(
  tokens: TokensSesion,
  peticion: Request,
  respuesta: Response,
  produccion: boolean,
) {
  if (peticion.get('X-Client') === 'native') return tokens;
  respuesta.cookie(COOKIE_REFRESH, tokens.refresh_token, {
    httpOnly: true,
    secure: produccion,
    sameSite: 'lax',
    path: RUTA_COOKIE_REFRESH,
    maxAge: DURACION_REFRESH_MS,
  });
  return {
    access_token: tokens.access_token,
    token_type: tokens.token_type,
    expires_in: tokens.expires_in,
  };
}
