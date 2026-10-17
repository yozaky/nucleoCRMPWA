import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { AccesoService } from './acceso.service.js';
import { API_ORIGIN, ERROR_SILENCIOSO, PETICION_PUBLICA, urlApi } from './api-context.js';
import { ApiError, normalizarErrorApi } from './api-error.js';
import { TransporteSesion, type EntradaLogin, type TokenAcceso } from './transporte-sesion.js';

/** T3 registrará la limpieza de Dexie; se espera antes de permitir otra sesión. */
export const LIMPIAR_DATOS_SESION = new InjectionToken<() => Promise<void>>(
  'LIMPIAR_DATOS_SESION',
  {
    factory: () => async () => {},
  },
);
/** T3 comprobará la outbox y confirmará el cierre con pendientes antes de revocar. */
export const PERMITIR_CIERRE_SESION = new InjectionToken<() => Promise<boolean>>(
  'PERMITIR_CIERRE_SESION',
  {
    factory: () => async () => true,
  },
);

type EstadoSesion = 'sin-sesion' | 'restaurando' | 'activa' | 'error';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly acceso = inject(AccesoService);
  private readonly transporte = inject(TransporteSesion);
  private readonly origen = inject(API_ORIGIN);
  private readonly limpiarDatos = inject(LIMPIAR_DATOS_SESION);
  private readonly permitirCierre = inject(PERMITIR_CIERRE_SESION);
  private readonly estadoInterno = signal<EstadoSesion>('sin-sesion');
  private readonly falloInterno = signal<ApiError | null>(null);
  readonly estado = this.estadoInterno.asReadonly();
  readonly fallo = this.falloInterno.asReadonly();
  private token: string | null = null;
  private expiraEn = 0;
  private cola: Promise<unknown> = Promise.resolve();
  private rotacion: Promise<string> | undefined;
  private restauracion: Promise<void> | undefined;
  private generacion = 0;

  tokenActual(): string | null {
    return this.token;
  }
  contextoActual(): number {
    return this.generacion;
  }
  requiereRenovacion(): boolean {
    return !this.token || Date.now() >= this.expiraEn - 15_000;
  }

  /** El arranque puede fallar sin impedir que abran las pantallas públicas. */
  restaurar(): Promise<void> {
    this.restauracion ??= this.renovar().then(
      () => {},
      () => {},
    );
    return this.restauracion;
  }

  iniciar(entrada: EntradaLogin): Promise<void> {
    return this.exclusiva(async () => {
      this.generacion++;
      this.descartarAcceso();
      this.estadoInterno.set('restaurando');
      this.falloInterno.set(null);
      try {
        await this.limpiarDatos();
        await this.confirmar(await this.transporte.iniciar(entrada));
      } catch (error) {
        throw await this.registrarFallo(error);
      }
    });
  }

  renovar(tokenFallido?: string | null): Promise<string> {
    // Un 401 tardío puede pertenecer al JWT que ya rotó otra llamada.
    const vigente = this.token;
    if (tokenFallido && vigente && tokenFallido !== vigente && !this.requiereRenovacion()) {
      return Promise.resolve(vigente);
    }
    if (this.rotacion) return this.rotacion;
    const operacion = this.exclusiva(async () => {
      this.estadoInterno.set('restaurando');
      this.falloInterno.set(null);
      try {
        await this.confirmar(await this.transporte.renovar());
        if (!this.token) throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
        return this.token;
      } catch (error) {
        const fallo = await this.registrarFallo(error);
        if (fallo.status === 401) await this.limpiarDatos();
        throw fallo;
      }
    });
    this.rotacion = operacion;
    void operacion.then(
      () => {
        this.rotacion = undefined;
      },
      () => {
        this.rotacion = undefined;
      },
    );
    return operacion;
  }

  cerrar(todas = false): Promise<void> {
    return this.exclusiva(async () => {
      if (!(await this.permitirCierre())) {
        throw new ApiError(
          409,
          'ESTADO_INVALIDO',
          'Revisa los cambios pendientes antes de cerrar sesión.',
        );
      }
      this.generacion++;
      this.descartarAcceso();
      try {
        await this.transporte.cerrar(todas);
      } catch (error) {
        throw await this.registrarFallo(error);
      } finally {
        await this.limpiarDatos();
      }
    });
  }

  /** Un segundo 401 del mismo contexto confirma revocación; no vuelve a rotar. */
  revocar(contexto: number): Promise<void> {
    return this.exclusiva(async () => {
      if (contexto !== this.generacion) return;
      this.generacion++;
      this.descartarAcceso();
      await this.limpiarDatos();
    });
  }

  private exclusiva<T>(accion: () => Promise<T>): Promise<T> {
    const resultado = this.cola.then(accion);
    this.cola = resultado.catch(() => {});
    return resultado;
  }

  private async confirmar(tokens: TokenAcceso): Promise<void> {
    const { authMeRespuestaSchema, empresaSuscripcionRespuestaSchema } = await import('shared');
    const opciones = {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      context: new HttpContext().set(PETICION_PUBLICA, true).set(ERROR_SILENCIOSO, true),
    };
    const respuestas = await firstValueFrom(
      forkJoin({
        perfil: this.http.get<unknown>(urlApi(this.origen, '/me'), opciones),
        suscripcion: this.http.get<unknown>(urlApi(this.origen, '/empresa/suscripcion'), opciones),
      }),
    );
    try {
      const perfil = authMeRespuestaSchema.parse(respuestas.perfil);
      const suscripcion = empresaSuscripcionRespuestaSchema.parse(respuestas.suscripcion);
      const anterior = this.acceso.sesion()?.perfil;
      if (
        anterior &&
        (anterior.usuario.id !== perfil.usuario.id ||
          anterior.empresa.id !== perfil.empresa.id ||
          anterior.membresia.id !== perfil.membresia.id)
      ) {
        this.generacion++;
        await this.limpiarDatos();
      }
      this.acceso.confirmar(perfil, suscripcion);
    } catch {
      throw new ApiError(
        502,
        'RESPUESTA_INVALIDA',
        'No se pudo comprobar el acceso a la empresa. Inicia sesión de nuevo.',
      );
    }
    this.token = tokens.access_token;
    this.expiraEn = Date.now() + tokens.expires_in * 1000;
    this.estadoInterno.set('activa');
  }

  private descartarAcceso(): void {
    this.token = null;
    this.expiraEn = 0;
    this.acceso.limpiar();
    this.estadoInterno.set('sin-sesion');
  }

  private async registrarFallo(error: unknown): Promise<ApiError> {
    const fallo = await normalizarErrorApi(error);
    this.descartarAcceso();
    this.falloInterno.set(fallo);
    this.estadoInterno.set(fallo.status === 401 ? 'sin-sesion' : 'error');
    return fallo;
  }
}
