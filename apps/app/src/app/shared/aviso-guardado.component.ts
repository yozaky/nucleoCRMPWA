import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, effect, inject } from '@angular/core';
import { EstadoSyncService } from '../core/estado-sync.service.js';
import { TEXTOS_INTERFAZ } from '../core/textos-interfaz.js';

/** Una instancia en el layout evita anuncios duplicados de Inicio, franja y detalle. */
@Component({ selector: 'nu-aviso-guardado', template: '' })
export class AvisoGuardadoComponent {
  private readonly estado = inject(EstadoSyncService);
  private readonly anunciante = inject(LiveAnnouncer);
  private pendientesDesde: number | null = null;
  private pendientesSostenidos = false;
  private ultimaAtencion = '';

  constructor() {
    effect(() => {
      const pendientes = this.estado.pendientes();
      const estado = this.estado.estadoGuardado();
      if (pendientes === null) {
        this.pendientesDesde = null;
        this.pendientesSostenidos = false;
      } else if (pendientes > 0) this.pendientesDesde ??= Date.now();
      else if (this.pendientesDesde !== null) {
        this.pendientesSostenidos ||= Date.now() - this.pendientesDesde >= 3000;
        this.pendientesDesde = null;
      }

      if (estado === 'atencion') {
        const mensaje = `${TEXTOS_INTERFAZ.sincronizacion.atencion}. ${this.estado.mensaje()}`;
        if (mensaje !== this.ultimaAtencion) void this.anunciante.announce(mensaje, 'assertive');
        this.ultimaAtencion = mensaje;
      } else this.ultimaAtencion = '';

      if (estado === 'al-dia') {
        // Los envíos rápidos y la carga inicial permanecen en silencio.
        if (this.pendientesSostenidos)
          void this.anunciante.announce(TEXTOS_INTERFAZ.sincronizacion.alDia, 'polite');
        this.pendientesDesde = null;
        this.pendientesSostenidos = false;
      }
    });
  }
}
