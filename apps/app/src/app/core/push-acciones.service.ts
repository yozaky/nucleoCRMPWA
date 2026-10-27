import { DestroyRef, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AccesoService } from './acceso.service.js';
import { SessionService } from './session.service.js';
import { PushNativoService } from './push-nativo.service.js';
import { RedService } from './red.service.js';
import { AvisosService } from './avisos.service.js';
import { ApiError } from './api-error.js';

@Injectable({ providedIn: 'root' })
export class PushAccionesService {
  private readonly push = inject(PushNativoService);
  private readonly acceso = inject(AccesoService);
  private readonly sesion = inject(SessionService);
  private readonly red = inject(RedService);
  private readonly router = inject(Router);
  private readonly avisos = inject(AvisosService);
  private iniciada = false;
  private destruido = false;
  private revision = 0;
  private retirar: (() => Promise<void>) | undefined;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.revision++;
      void this.retirar?.().catch(() => undefined);
    });
  }
  iniciar(): void {
    if (this.iniciada || this.destruido) return;
    this.iniciada = true;
    void this.push
      .escucharAccion((datos) => {
        void this.abrir(datos);
      })
      .then(async (listener) => {
        if (!listener) return;
        if (this.destruido) {
          await listener.remove();
          return;
        }
        this.retirar = () => listener.remove();
      })
      .catch(() => undefined);
  }
  private async abrir(datos: unknown): Promise<void> {
    if (
      this.destruido ||
      !datos ||
      typeof datos !== 'object' ||
      Array.isArray(datos) ||
      !('ruta' in datos) ||
      datos.ruta !== '/notificaciones'
    )
      return;
    const revision = ++this.revision,
      contexto = this.sesion.contextoActual();
    const vigente = () =>
      !this.destruido && revision === this.revision && this.sesion.contextoActual() === contexto;
    try {
      if (!this.red.enLinea()) throw new Error('Sin conexión.');
      await this.sesion.restaurar();
      if (!vigente()) return;
      if (!this.acceso.sesion()) {
        await this.router.navigateByUrl('/acceso');
        return;
      }
      await this.sesion.renovar();
      if (!vigente()) return;
      if (!this.acceso.permite({ consulta: true })) throw new Error('Consulta no disponible.');
      await this.router.navigateByUrl('/notificaciones');
    } catch {
      if (this.destruido || revision !== this.revision) return;
      if (!this.acceso.sesion() && this.sesion.estado() === 'sin-sesion') {
        await this.router.navigateByUrl('/acceso');
        return;
      }
      if (!vigente()) return;
      this.avisos.mostrar(
        new ApiError(
          0,
          'SIN_CONEXION',
          this.red.enLinea()
            ? 'No se pudo abrir la bandeja. Revisa tu acceso desde el menú.'
            : 'Conéctate para comprobar tu cuenta y abrir la bandeja de notificaciones.',
        ),
      );
    }
  }
}
