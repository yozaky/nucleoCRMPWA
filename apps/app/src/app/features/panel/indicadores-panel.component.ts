import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { formatearImporte, type PanelResumen, type Capacidad, type Permiso } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { MotionCascadaDirective } from '../../shared/motion-ui.js';

@Component({
  selector: 'nu-indicadores-panel',
  imports: [RouterLink, IonIcon, MotionCascadaDirective],
  styleUrl: './indicadores-panel.css',
  template: `
    <dl class="indicadores" nuMotionCascada>
      <div class="indicador">
        <dt class="indicador-top">
          <span class="indicador-etiqueta">Por cobrar</span>
          <span class="indicador-icono" aria-hidden="true">
            <ion-icon name="wallet-outline" />
          </span>
        </dt>
        <dd class="indicador-valor numero">
          {{ datos().cobranza ? importe(datos().cobranza!.pendiente) : 'No disponible' }}
        </dd>
        <dd class="detalle-indicador">
          @if (datos().cobranza; as cobranza) {
            <p class="indicador-sub" [class.indicador-danger]="cobranza.vencida !== '0.00'">
              Vencida: <span class="numero">{{ importe(cobranza.vencida) }}</span>
            </p>
          }
          @if (datos().cobranza && permite('ventas', 'cobranza.ver')) {
            <a routerLink="/cobranza" class="indicador-link">
              <span>Ver cobranza</span>
              <ion-icon name="chevron-forward-outline" aria-hidden="true" />
            </a>
          }
        </dd>
      </div>
      <div class="indicador">
        <dt class="indicador-top">
          <span class="indicador-etiqueta">Cotizaciones abiertas</span>
          <span class="indicador-icono" aria-hidden="true">
            <ion-icon name="document-text-outline" />
          </span>
        </dt>
        <dd class="indicador-valor numero">
          {{ datos().cotizaciones?.abiertas ?? 'No disponible' }}
        </dd>
        <dd class="detalle-indicador">
          @if (datos().cotizaciones; as cotizaciones) {
            <p class="indicador-sub">
              Cierre:
              <span class="numero">{{
                cotizaciones.cierre_pct === null ? 'Sin base' : cotizaciones.cierre_pct + ' %'
              }}</span>
            </p>
          }
          @if (datos().cotizaciones && permite('ventas', 'ventas.ver')) {
            <a routerLink="/ventas/cotizaciones" class="indicador-link">
              <span>Ver cotizaciones</span>
              <ion-icon name="chevron-forward-outline" aria-hidden="true" />
            </a>
          }
        </dd>
      </div>
      <div class="indicador">
        <dt class="indicador-top">
          <span class="indicador-etiqueta">Productos bajo mínimo</span>
          <span class="indicador-icono" aria-hidden="true">
            <ion-icon name="archive-outline" />
          </span>
        </dt>
        <dd
          class="indicador-valor numero"
          [class.indicador-danger]="(datos().inventario?.bajo_minimo ?? 0) > 0"
        >
          {{ datos().inventario?.bajo_minimo ?? 'No disponible' }}
        </dd>
        <dd class="detalle-indicador">
          <p class="indicador-sub">Inventario del negocio.</p>
          @if (datos().inventario && permite('inventario', 'inventario.ver')) {
            <a routerLink="/inventario" class="indicador-link">
              <span>Ver inventario</span>
              <ion-icon name="chevron-forward-outline" aria-hidden="true" />
            </a>
          }
        </dd>
      </div>
      <div class="indicador">
        <dt class="indicador-top">
          <span class="indicador-etiqueta">Tareas de hoy</span>
          <span class="indicador-icono" aria-hidden="true">
            <ion-icon name="checkmark-done-outline" />
          </span>
        </dt>
        <dd class="indicador-valor numero">
          {{ datos().tareas?.hoy ?? 'No disponible' }}
        </dd>
        <dd class="detalle-indicador">
          <p class="indicador-sub">
            {{ datos().tareas?.alcance === 'propios' ? 'Solo tus tareas.' : 'Según tu acceso.' }}
          </p>
          @if (datos().tareas && permite('crm_avanzado', 'crm.tareas')) {
            <a routerLink="/tareas" class="indicador-link">
              <span>Ver tareas</span>
              <ion-icon name="chevron-forward-outline" aria-hidden="true" />
            </a>
          }
        </dd>
      </div>
    </dl>
  `,
})
export class IndicadoresPanelComponent {
  readonly datos = input.required<PanelResumen>();
  private readonly acceso = inject(AccesoService);
  readonly importe = formatearImporte;
  permite(capacidad: Capacidad, permiso: Permiso) {
    return this.acceso.permite({ capacidad, permiso, consulta: true });
  }
}
