import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { authAccesoRespuestaSchema, loginEntradaSchema, GoogleAuthEntrada } from 'shared';
import type { EsquemaRespuesta } from './api-client.js';
import { API_ORIGIN, ERROR_SILENCIOSO, PETICION_PUBLICA, urlApi } from './api-context.js';
import { ApiError, normalizarErrorApi } from './api-error.js';
import { RefreshStore, esRefresh } from './refresh-store.js';

export type EntradaLogin = ReturnType<typeof loginEntradaSchema.parse>;
export type TokenAcceso = Pick<
  ReturnType<typeof authAccesoRespuestaSchema.parse>,
  'access_token' | 'expires_in'
>;

/** El coordinador de SessionService debe serializar toda operación que use refresh (T2.5c). */
@Injectable({ providedIn: 'root' })
export class TransporteSesion {
  private readonly http = inject(HttpClient);
  private readonly origen = inject(API_ORIGIN);
  private readonly store = inject(RefreshStore);

  async iniciar(entrada: EntradaLogin): Promise<TokenAcceso> {
    const { loginEntradaSchema } = await import('shared');
    const datos = loginEntradaSchema.parse(entrada);
    return this.recibir('/auth/login', datos);
  }

  async iniciarConGoogle(entrada: GoogleAuthEntrada): Promise<TokenAcceso> {
    const { googleAuthEntradaSchema } = await import('shared');
    const datos = googleAuthEntradaSchema.parse(entrada);
    return this.recibir('/auth/google', datos);
  }

  async renovar(): Promise<TokenAcceso> {
    const body = await this.cuerpoRefresh();
    return this.rotar('/auth/refresh', body);
  }

  async empresas(cursor?: string) {
    const { authEmpresasEntradaSchema, authEmpresasRespuestaSchema } = await import('shared');
    const entrada = authEmpresasEntradaSchema.parse({ ...(await this.cuerpoRefresh()), cursor });
    return this.enviar('/auth/empresas', entrada, authEmpresasRespuestaSchema);
  }

  async cambiarEmpresa(membresiaId: string): Promise<TokenAcceso> {
    const { cambiarEmpresaEntradaSchema } = await import('shared');
    const entrada = cambiarEmpresaEntradaSchema.parse({
      ...(await this.cuerpoRefresh()),
      membresia_id: membresiaId,
    });
    return this.rotar('/auth/cambiar-empresa', entrada);
  }

  private async rotar(ruta: string, body: unknown): Promise<TokenAcceso> {
    try {
      return await this.recibir(ruta, body);
    } catch (error) {
      const fallo = await normalizarErrorApi(error);
      // Una respuesta perdida puede haber consumido el refresh nativo. No se reutiliza.
      if (fallo.status === 401 || fallo.status === 0 || fallo.status >= 500)
        await this.store.borrar();
      throw fallo;
    }
  }

  async cerrar(todas = false): Promise<void> {
    const { authMensajeRespuestaSchema } = await import('shared');
    try {
      await this.enviar(
        todas ? '/auth/logout-todos' : '/auth/logout',
        await this.cuerpoRefresh(),
        authMensajeRespuestaSchema,
      );
    } finally {
      await this.store.borrar();
    }
  }

  olvidar(): Promise<void> {
    return this.store.borrar();
  }

  private async cuerpoRefresh(): Promise<{ refresh_token?: string }> {
    if (!this.store.nativo) return {};
    const token = await this.store.leer();
    if (!token) throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
    return { refresh_token: token };
  }

  private async recibir(ruta: string, body: unknown): Promise<TokenAcceso> {
    const { authAccesoRespuestaSchema } = await import('shared');
    const datos = await this.enviar(ruta, body, authAccesoRespuestaSchema);
    if (this.store.nativo ? !esRefresh(datos.refresh_token) : datos.refresh_token !== undefined) {
      throw new ApiError(
        502,
        'RESPUESTA_INVALIDA',
        'No se pudo comprobar la sesión. Inicia sesión de nuevo.',
      );
    }
    if (datos.refresh_token) {
      try {
        await this.store.guardar(datos.refresh_token);
      } catch (error) {
        await this.store.borrar();
        throw error;
      }
    }
    return { access_token: datos.access_token, expires_in: datos.expires_in };
  }

  private async enviar<T>(ruta: string, body: unknown, esquema: EsquemaRespuesta<T>): Promise<T> {
    const datos = await firstValueFrom(
      this.http.post<unknown>(urlApi(this.origen, ruta), body, {
        timeout: 15_000,
        withCredentials: !this.store.nativo,
        headers: this.store.nativo ? { 'X-Client': 'native' } : {},
        context: new HttpContext().set(PETICION_PUBLICA, true).set(ERROR_SILENCIOSO, true),
      }),
    );
    try {
      return esquema.parse(datos);
    } catch {
      throw new ApiError(
        502,
        'RESPUESTA_INVALIDA',
        'No se pudo comprobar la respuesta del servidor. Vuelve a intentar.',
      );
    }
  }
}
