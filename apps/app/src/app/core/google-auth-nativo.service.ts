import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';
import { registerPlugin } from '@capacitor/core';
import type { GoogleAuthEntrada } from 'shared';
import { ApiError } from './api-error.js';
import { GOOGLE_CLIENT_ID } from './google-auth.service.js';
import { ES_NATIVO } from './refresh-store.js';

interface GoogleAuthNativoPlugin {
  iniciar(opciones: { clientId: string }): Promise<{ idToken: string }>;
}

export interface PuertoGoogleAuthNativo {
  iniciar(clientId: string): Promise<{ idToken: string }>;
}

export const CARGAR_GOOGLE_AUTH_NATIVO = new InjectionToken<
  (() => Promise<PuertoGoogleAuthNativo>) | null
>('Adaptador Google Auth Nativo', {
  factory: () =>
    inject(ES_NATIVO)
      ? async () => {
          const plugin = registerPlugin<GoogleAuthNativoPlugin>('GoogleAuthNativo');
          return { iniciar: (clientId) => plugin.iniciar({ clientId }) };
        }
      : null,
});

@Injectable({ providedIn: 'root' })
export class GoogleAuthNativoService {
  private readonly cargar = inject(CARGAR_GOOGLE_AUTH_NATIVO);
  private readonly clientId = inject(GOOGLE_CLIENT_ID, { optional: true }) ?? '';
  private enCurso = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.enCurso = false;
    });
  }

  disponible(): boolean {
    return Boolean(this.cargar !== null && this.clientId.length >= 10);
  }

  async iniciar(): Promise<GoogleAuthEntrada> {
    if (!this.disponible()) {
      throw new ApiError(403, 'SIN_PERMISO', 'El inicio de sesión con Google no está configurado.');
    }
    if (this.enCurso) {
      throw new ApiError(409, 'ESTADO_INVALIDO', 'Ya hay un inicio de sesión con Google en curso.');
    }

    this.enCurso = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      const puerto = await this.cargar!();
      const respuesta = await Promise.race([
        puerto.iniciar(this.clientId),
        new Promise<never>(
          (_, rechazar) =>
            (temporizador = setTimeout(
              () =>
                rechazar(
                  new ApiError(
                    0,
                    'SIN_CONEXION',
                    'Tiempo de espera agotado al conectar con Google.',
                  ),
                ),
              300_000,
            )),
        ),
      ]);
      if (typeof respuesta.idToken !== 'string' || respuesta.idToken.trim().length < 20) {
        throw new ApiError(401, 'NO_AUTENTICADO', 'No se recibió una credencial válida de Google.');
      }
      return { id_token: respuesta.idToken };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        0,
        'SIN_CONEXION',
        'No se pudo iniciar con Google. Revisa tu conexión y vuelve a intentar.',
      );
    } finally {
      if (temporizador) clearTimeout(temporizador);
      this.enCurso = false;
    }
  }
}
