import { HttpClient, HttpContext } from '@angular/common/http';
import { DestroyRef, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { firstValueFrom, forkJoin } from 'rxjs';
import { AccesoService } from './acceso.service.js';
import type { LecturaSesionLocal, PerfilSesion } from './acceso.service.js';
import type { EmpresaSuscripcionRespuesta, GoogleAuthEntrada } from 'shared';
import type { OpcionesLimpiezaLocal } from '../data/base-local.js';
import { API_ORIGIN, ERROR_SILENCIOSO, PETICION_PUBLICA, urlApi } from './api-context.js';
import { ApiError, normalizarErrorApi } from './api-error.js';
import { TransporteSesion, type EntradaLogin, type TokenAcceso } from './transporte-sesion.js';
import {
  CoordinacionSesion,
  type ControlSesion,
  type InstantaneaSesion,
} from './coordinacion-sesion.js';

/** T3 registrará la limpieza de Dexie; se espera antes de permitir otra sesión. */
export const LIMPIAR_DATOS_SESION = new InjectionToken<
  (opciones?: OpcionesLimpiezaLocal) => Promise<void>
>('LIMPIAR_DATOS_SESION', {
  factory: () => async () => {},
});
/** T3 comprobará la outbox y confirmará el cierre con pendientes antes de revocar. */
export const PERMITIR_CIERRE_SESION = new InjectionToken<() => Promise<boolean>>(
  'PERMITIR_CIERRE_SESION',
  {
    factory: () => async () => true,
  },
);
/** Se espera el contexto local antes de publicar token/acceso; c3 registrará el proveedor real. */
export const PREPARAR_DATOS_SESION = new InjectionToken<
  (perfil: PerfilSesion, suscripcion: EmpresaSuscripcionRespuesta) => Promise<void>
>('PREPARAR_DATOS_SESION', { factory: () => async () => {} });

/** Devuelve solo lectura local validada; nunca recupera JWT del dispositivo. */
export const RESTAURAR_DATOS_SESION = new InjectionToken<() => Promise<LecturaSesionLocal | null>>(
  'RESTAURAR_DATOS_SESION',
  { factory: () => async () => null },
);

type EstadoSesion = 'sin-sesion' | 'restaurando' | 'activa' | 'local' | 'error';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly acceso = inject(AccesoService);
  private readonly transporte = inject(TransporteSesion);
  private readonly coordinacion = inject(CoordinacionSesion);
  private readonly origen = inject(API_ORIGIN);
  private readonly limpiarDatos = inject(LIMPIAR_DATOS_SESION);
  private readonly permitirCierre = inject(PERMITIR_CIERRE_SESION);
  private readonly prepararDatos = inject(PREPARAR_DATOS_SESION);
  private readonly restaurarDatos = inject(RESTAURAR_DATOS_SESION);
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
  private identidad: string | null = null;
  private limpiezaPendiente: Promise<void> = Promise.resolve();

  constructor() {
    const retirar = this.coordinacion.escuchar((sesion) => this.recibirCambio(sesion));
    inject(DestroyRef).onDestroy(retirar);
  }

  tokenActual(): string | null {
    return this.token;
  }
  contextoActual(): number {
    return this.generacion;
  }
  requiereRenovacion(): boolean {
    return this.estado() !== 'activa' || !this.token || Date.now() >= this.expiraEn - 15_000;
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
    return this.exclusiva(async (control) => {
      if (!(await this.permitirCierre())) {
        throw new ApiError(
          409,
          'ESTADO_INVALIDO',
          'Revisa los cambios pendientes antes de cambiar la sesión.',
        );
      }
      this.generacion++;
      this.descartarAcceso();
      this.estadoInterno.set('restaurando');
      this.falloInterno.set(null);
      try {
        await this.limpiarDatos();
        await this.confirmar(await this.transporte.iniciar(entrada));
        this.publicar(control);
      } catch (error) {
        throw await this.registrarFallo(error);
      }
    });
  }

  iniciarConGoogle(entrada: GoogleAuthEntrada): Promise<void> {
    return this.exclusiva(async (control) => {
      if (!(await this.permitirCierre())) {
        throw new ApiError(
          409,
          'ESTADO_INVALIDO',
          'Revisa los cambios pendientes antes de cambiar la sesión.',
        );
      }
      this.generacion++;
      this.descartarAcceso();
      this.estadoInterno.set('restaurando');
      this.falloInterno.set(null);
      try {
        await this.limpiarDatos();
        await this.confirmar(await this.transporte.iniciarConGoogle(entrada));
        this.publicar(control);
      } catch (error) {
        throw await this.registrarFallo(error);
      }
    });
  }

  empresas(cursor?: string) {
    const contexto = this.generacion;
    return this.exclusiva(() => {
      if (contexto !== this.generacion || !this.acceso.sesion())
        throw new ApiError(409, 'ESTADO_INVALIDO', 'La sesión cambió. Vuelve a abrir la lista.');
      return this.transporte.empresas(cursor);
    });
  }

  cambiarEmpresa(membresiaId: string): Promise<void> {
    return this.exclusiva(async (control) => {
      const actual = this.acceso.sesion();
      if (!actual || this.estado() !== 'activa')
        throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para cambiar de negocio.');
      if (membresiaId === actual.perfil.membresia.id) return;

      try {
        await this.limpiarDatos({ sinPendientes: true });
      } catch (error) {
        const fallo = await normalizarErrorApi(error);
        if (fallo.code !== 'ESTADO_INVALIDO')
          await this.prepararDatos(actual.perfil, actual.suscripcion).catch(
            async (causa: unknown) => {
              throw await this.registrarFallo(causa);
            },
          );
        throw fallo;
      }
      this.generacion++;
      this.identidad = null;
      this.acceso.limpiar();
      this.estadoInterno.set('restaurando');
      this.falloInterno.set(null);

      try {
        await this.confirmar(await this.transporte.cambiarEmpresa(membresiaId));
      } catch (error) {
        const fallo = await normalizarErrorApi(error);
        try {
          // La respuesta puede haberse perdido después de cambiar la cookie.
          await this.confirmar(await this.transporte.renovar());
        } catch (causa) {
          throw await this.registrarFallo(causa);
        }
        this.publicar(control);
        if (this.acceso.sesion()?.perfil.membresia.id === membresiaId) return;
        throw fallo;
      }
      this.publicar(control);
    });
  }

  renovar(tokenFallido?: string | null): Promise<string> {
    // Un 401 tardío puede pertenecer al JWT que ya rotó otra llamada.
    const vigente = this.token;
    if (tokenFallido && vigente && tokenFallido !== vigente && !this.requiereRenovacion()) {
      return Promise.resolve(vigente);
    }
    if (this.rotacion) return this.rotacion;
    const generacion = this.generacion;
    const operacion = this.exclusiva(async (control) => {
      this.estadoInterno.set('restaurando');
      this.falloInterno.set(null);
      try {
        const compartida = control.leer();
        if (
          compartida.token &&
          compartida.token.access_token !== tokenFallido &&
          compartida.token.expira_en > Date.now() + 15_000
        ) {
          await this.confirmar(
            { access_token: compartida.token.access_token, expires_in: 900 },
            compartida.token.expira_en,
          );
        } else {
          if (compartida.revision > 0 && compartida.token === null)
            throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
          await this.confirmar(await this.transporte.renovar());
          this.publicar(control);
        }
        if (!this.token) throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
        return this.token;
      } catch (error) {
        const fallo = await this.registrarFallo(error);
        if (fallo.status === 401) {
          control.guardar(null);
          await this.limpiarDatos();
        }
        throw fallo;
      }
    }).catch(async (error: unknown) => {
      if (generacion !== this.generacion) throw await normalizarErrorApi(error);
      const fallo = await this.registrarFallo(error);
      if (fallo.code === 'SIN_CONEXION' && generacion === this.generacion) {
        try {
          const lectura = await this.restaurarDatos();
          if (lectura && generacion === this.generacion) {
            this.acceso.confirmarLocal(lectura);
            this.identidad = `${lectura.usuario.id}:${lectura.empresa.id}:${lectura.membresia.id}`;
            this.estadoInterno.set('local');
          }
        } catch {
          if (generacion === this.generacion)
            this.falloInterno.set(
              new ApiError(
                503,
                'ALMACEN_NO_DISPONIBLE',
                'No se pudieron abrir los datos guardados. Vuelve a intentar cuando haya conexión.',
              ),
            );
        }
      }
      throw fallo;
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
    return this.exclusiva(async (control) => {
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
        control.guardar(null);
        await this.limpiarDatos();
      }
    });
  }

  /** Un segundo 401 del mismo contexto confirma revocación; no vuelve a rotar. */
  revocar(contexto: number, tokenRechazado?: string): Promise<void> {
    return this.exclusiva(async (control) => {
      if (contexto !== this.generacion) return;
      if (tokenRechazado && this.token !== tokenRechazado) return;
      const compartida = control.leer().token;
      if (!compartida || compartida.access_token === this.token) control.guardar(null);
      this.generacion++;
      this.descartarAcceso();
      await this.transporte.olvidar();
      await this.limpiarDatos();
    });
  }

  private exclusiva<T>(accion: (control: ControlSesion) => Promise<T>): Promise<T> {
    const resultado = this.cola.then(() =>
      this.coordinacion.ejecutar(async (control) => {
        await this.limpiezaPendiente;
        return accion(control);
      }),
    );
    this.cola = resultado.catch(() => {});
    return resultado;
  }

  private async confirmar(tokens: TokenAcceso, vencimiento?: number): Promise<void> {
    const expiraEn = vencimiento ?? Date.now() + tokens.expires_in * 1000;
    const { authMeRespuestaSchema, empresaSuscripcionRespuestaSchema } = await import('shared');
    const opciones = {
      timeout: 15_000,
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
      const identidad = `${perfil.usuario.id}:${perfil.empresa.id}:${perfil.membresia.id}`;
      if (this.identidad && this.identidad !== identidad) {
        this.generacion++;
        // Otra pestaña puede haber preparado ya el nuevo negocio en la base compartida.
        await this.limpiarDatos({
          conservarIdentidad: {
            usuario_id: perfil.usuario.id,
            empresa_id: perfil.empresa.id,
            membresia_id: perfil.membresia.id,
          },
        });
      }
      await this.limpiezaPendiente;
      try {
        await this.prepararDatos(perfil, suscripcion);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(
          503,
          'ALMACEN_NO_DISPONIBLE',
          'No se pudieron abrir los datos del dispositivo. Vuelve a intentar antes de guardar cambios.',
        );
      }
      this.acceso.confirmar(perfil, suscripcion);
      this.identidad = identidad;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        502,
        'RESPUESTA_INVALIDA',
        'No se pudo comprobar el acceso a la empresa. Inicia sesión de nuevo.',
      );
    }
    this.token = tokens.access_token;
    this.expiraEn = expiraEn;
    this.estadoInterno.set('activa');
  }

  private publicar(control: ControlSesion): void {
    if (!this.token) throw new ApiError(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
    control.guardar({ access_token: this.token, expira_en: this.expiraEn });
  }

  private recibirCambio(sesion: InstantaneaSesion): void {
    if (!sesion.token) {
      this.generacion++;
      this.descartarAcceso();
      this.limpiezaPendiente = this.limpiezaPendiente.then(() => this.limpiarDatos());
      void this.limpiezaPendiente.catch((error: unknown) => this.registrarFallo(error));
    } else if (this.token && this.token !== sesion.token.access_token) {
      this.acceso.limpiar();
      this.estadoInterno.set('restaurando');
      void this.renovar(this.token).catch(() => {});
    }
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
