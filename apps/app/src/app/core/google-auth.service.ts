import { Injectable, InjectionToken, inject } from '@angular/core';
import type { GoogleAuthEntrada } from 'shared';
import { ApiError } from './api-error.js';
import { ES_NATIVO } from './refresh-store.js';
import { GoogleAuthNativoService } from './google-auth-nativo.service.js';

export const GOOGLE_CLIENT_ID = new InjectionToken<string>('GOOGLE_CLIENT_ID', {
  factory: () => {
    const config = (
      globalThis as unknown as {
        NUCLEO_CONFIG?: { googleClientId?: string };
      }
    ).NUCLEO_CONFIG;
    return config?.googleClientId?.trim() || '';
  },
});

export interface GoogleIdTokenRespuesta {
  credential?: string;
  select_by?: string;
}

export interface GooglePromptNotificacion {
  isNotDisplayed(): boolean;
  isSkippedMoment(): boolean;
  isDismissedMoment(): boolean;
  getNotDisplayedReason(): string;
  getSkippedReason(): string;
  getDismissedReason(): string;
}

interface GoogleAccountsId {
  initialize(opciones: {
    client_id: string;
    callback: (respuesta: GoogleIdTokenRespuesta) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }): void;
  prompt(manejador?: (notificacion: GooglePromptNotificacion) => void): void;
  cancel(): void;
}

interface GoogleGlobal {
  accounts?: {
    id?: GoogleAccountsId;
  };
}

@Injectable({ providedIn: 'root' })
export class GoogleAuthPwaService {
  private readonly nativo = inject(ES_NATIVO, { optional: true }) ?? false;
  private readonly nativoService = inject(GoogleAuthNativoService);
  private readonly clientId = inject(GOOGLE_CLIENT_ID, { optional: true }) ?? '';

  disponible(): boolean {
    if (this.nativo) return this.nativoService.disponible();
    return Boolean(this.clientId && this.clientId.length >= 10);
  }

  clienteId(): string {
    return this.clientId;
  }

  iniciar(): Promise<GoogleAuthEntrada> {
    if (this.nativo) return this.nativoService.iniciar();
    if (!this.disponible()) {
      return Promise.reject(
        new ApiError(403, 'SIN_PERMISO', 'El inicio de sesión con Google no está configurado.'),
      );
    }

    return new Promise<GoogleAuthEntrada>((resolve, reject) => {
      const google = (globalThis as unknown as { google?: GoogleGlobal }).google;
      const api = google?.accounts?.id;
      if (!api) {
        reject(
          new ApiError(
            0,
            'SIN_CONEXION',
            'No se pudo conectar con el servicio de Google. Revisa tu conexión y vuelve a intentar.',
          ),
        );
        return;
      }

      let terminado = false;
      const resolver = (resultado: GoogleAuthEntrada) => {
        if (terminado) return;
        terminado = true;
        resolve(resultado);
      };
      const rechazar = (error: ApiError) => {
        if (terminado) return;
        terminado = true;
        reject(error);
      };

      try {
        api.initialize({
          client_id: this.clientId,
          callback: (respuesta: GoogleIdTokenRespuesta) => {
            if (respuesta.credential) {
              resolver({ id_token: respuesta.credential });
            } else {
              rechazar(
                new ApiError(
                  401,
                  'NO_AUTENTICADO',
                  'No se recibió una credencial válida de Google.',
                ),
              );
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        api.prompt((notificacion) => {
          if (notificacion?.isDismissedMoment?.()) {
            rechazar(new ApiError(401, 'NO_AUTENTICADO', 'Inicio de sesión cancelado.'));
          } else if (notificacion?.isNotDisplayed?.()) {
            rechazar(
              new ApiError(
                401,
                'NO_AUTENTICADO',
                'No se pudo mostrar la ventana de Google. Revisa los permisos de tu navegador.',
              ),
            );
          }
        });
      } catch (error) {
        rechazar(
          error instanceof ApiError
            ? error
            : new ApiError(0, 'SIN_CONEXION', 'Error al iniciar con Google. Vuelve a intentar.'),
        );
      }
    });
  }
}

export { GoogleAuthPwaService as GoogleAuthService };
