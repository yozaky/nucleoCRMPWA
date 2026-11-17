import { Injectable, computed, inject, signal } from '@angular/core';
import type { PanelResumen } from 'shared';
import { AccesoService } from './acceso.service.js';

/**
 * Servicio reactivo para puntos de alerta visuales en la navegación principal (O3).
 * Detecta notas de cobranza vencidas y existencias bajo mínimo sin bloquear ni recargar.
 */
@Injectable({ providedIn: 'root' })
export class AlertasNavegacionService {
  private readonly acceso = inject(AccesoService);

  private readonly hayCobranzaVencida = signal<boolean>(false);
  private readonly hayStockBajoMinimo = signal<boolean>(false);

  /** Indica si debe mostrarse el punto de alerta en Cobranza (permiso + notas vencidas). */
  readonly alertaCobranza = computed(() => {
    const tienePermiso = this.acceso.permite({
      permiso: 'cobranza.ver',
      capacidad: 'ventas',
      consulta: true,
    });
    return tienePermiso && this.hayCobranzaVencida();
  });

  /** Indica si debe mostrarse el punto de alerta en Inventario (permiso + stock bajo mínimo). */
  readonly alertaInventario = computed(() => {
    const tienePermiso = this.acceso.permite({
      permiso: 'inventario.ver',
      capacidad: 'inventario',
      consulta: true,
    });
    return tienePermiso && this.hayStockBajoMinimo();
  });

  /** Actualiza los estados de alerta cuando se sincroniza o lee un resumen del panel. */
  actualizarDesdeResumen(resumen: PanelResumen | null | undefined): void {
    if (!resumen) {
      this.hayCobranzaVencida.set(false);
      this.hayStockBajoMinimo.set(false);
      return;
    }

    const vencida = resumen.cobranza?.vencida;
    const tieneVencidas = !!vencida && vencida !== '0.00' && vencida !== '0';
    this.hayCobranzaVencida.set(tieneVencidas);

    const bajoMinimo = resumen.inventario?.bajo_minimo ?? 0;
    this.hayStockBajoMinimo.set(bajoMinimo > 0);
  }

  marcarCobranzaVencida(hayVencidas: boolean): void {
    this.hayCobranzaVencida.set(hayVencidas);
  }

  marcarStockBajoMinimo(hayBajoMinimo: boolean): void {
    this.hayStockBajoMinimo.set(hayBajoMinimo);
  }
}
