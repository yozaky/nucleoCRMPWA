import { Injectable, Injector, inject } from '@angular/core';
import { ApiError } from './api-error.js';
import { DatosDispositivoService } from './datos-dispositivo.service.js';

type Accion = 'cerrar' | 'recargar';

@Injectable({ providedIn: 'root' })
export class PendientesService {
  private readonly datos = inject(DatosDispositivoService);
  private readonly injector = inject(Injector);
  private cola: Promise<unknown> = Promise.resolve();
  private readonly solicitudes = new Map<Accion, Promise<boolean>>();

  permitir(accion: Accion): Promise<boolean> {
    const anterior = this.solicitudes.get(accion);
    if (anterior) return anterior;
    const solicitud = this.cola.then(() => this.comprobar(accion));
    this.cola = solicitud.catch(() => {});
    this.solicitudes.set(accion, solicitud);
    void solicitud.finally(() => this.solicitudes.delete(accion)).catch(() => {});
    return solicitud;
  }

  private async comprobar(accion: Accion): Promise<boolean> {
    try {
      const datos = await this.datos.abrir();
      const cantidad = await datos.contarPendientes();
      if (!cantidad) return true;
      const detalle =
        cantidad === 1 ? 'Hay 1 cambio sin enviar.' : `Hay ${cantidad} cambios sin enviar.`;
      const { crearAlertaPendientes } = await import('./alerta-pendientes.js');
      const alerta = await crearAlertaPendientes(this.injector, {
        header: 'Cambios pendientes',
        message: `${detalle} ${
          accion === 'cerrar'
            ? 'Al cerrar o cambiar de cuenta se borrarán de este dispositivo.'
            : 'Se conservarán en este dispositivo al recargar.'
        }`,
        cssClass: 'nu-pendientes',
        backdropDismiss: false,
        buttons: [
          { text: 'Seguir aquí', role: 'cancel' },
          {
            text: accion === 'cerrar' ? 'Cerrar y descartar cambios' : 'Recargar',
            role: 'continuar',
            ...(accion === 'cerrar' ? { cssClass: 'nu-destructiva' } : {}),
          },
        ],
      });
      await alerta.present();
      const resultado = await alerta.onDidDismiss();
      if (resultado.role !== 'continuar') return false;
      // Si aparecieron más cambios durante el aviso, se pide revisarlos otra vez.
      return accion === 'recargar' || (await datos.contarPendientes()) <= cantidad;
    } catch {
      throw new ApiError(
        503,
        'ALMACEN_NO_DISPONIBLE',
        'No se pudieron revisar los cambios guardados. Vuelve a intentar antes de salir.',
      );
    }
  }
}
