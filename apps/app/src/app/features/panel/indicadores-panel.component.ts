import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { formatearImporte, type PanelResumen, type Capacidad, type Permiso } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';

@Component({
  selector: 'nu-indicadores-panel',
  imports: [RouterLink, IonIcon],
  styleUrl: './indicadores-panel.css',
  template: `
    <ul class="indicadores" role="list">
      <li class="indicador">
        <ion-icon name="wallet-outline" class="indicador-icono" aria-hidden="true" />
        <div class="indicador-cuerpo">
          <p class="indicador-valor numero">
            {{ datos().cobranza ? importe(datos().cobranza!.pendiente) : 'N/D' }}
          </p>
          <p class="indicador-etiqueta">Por cobrar</p>
          @if (datos().cobranza; as cobranza) {
            <p class="indicador-sub" [class.indicador-danger]="cobranza.vencida !== '0.00'">
              Vencida: <span class="numero">{{ importe(cobranza.vencida) }}</span>
            </p>
          }
          @if (datos().cobranza && permite('ventas', 'cobranza.ver')) {
            <a routerLink="/cobranza" class="indicador-link">Ver cobranza</a>
          }
        </div>
      </li>
      <li class="indicador">
        <ion-icon name="document-text-outline" class="indicador-icono" aria-hidden="true" />
        <div class="indicador-cuerpo">
          <p class="indicador-valor numero">
            {{ datos().cotizaciones?.abiertas ?? 'N/D' }}
          </p>
          <p class="indicador-etiqueta">Cotizaciones abiertas</p>
          @if (datos().cotizaciones; as cotizaciones) {
            <p class="indicador-sub">
              Cierre:
              <span class="numero">{{
                cotizaciones.cierre_pct === null ? 'Sin base' : cotizaciones.cierre_pct + ' %'
              }}</span>
            </p>
          }
          @if (datos().cotizaciones && permite('ventas', 'ventas.ver')) {
            <a routerLink="/ventas/cotizaciones" class="indicador-link">Ver cotizaciones</a>
          }
        </div>
      </li>
      <li class="indicador">
        <ion-icon name="archive-outline" class="indicador-icono" aria-hidden="true" />
        <div class="indicador-cuerpo">
          <p
            class="indicador-valor numero"
            [class.indicador-danger]="(datos().inventario?.bajo_minimo ?? 0) > 0"
          >
            {{ datos().inventario?.bajo_minimo ?? 'N/D' }}
          </p>
          <p class="indicador-etiqueta">Bajo el minimo</p>
          <p class="indicador-sub">Inventario del negocio.</p>
          @if (datos().inventario && permite('inventario', 'inventario.ver')) {
            <a routerLink="/inventario" class="indicador-link">Ver inventario</a>
          }
        </div>
      </li>
      <li class="indicador">
        <ion-icon name="checkmark-done-outline" class="indicador-icono" aria-hidden="true" />
        <div class="indicador-cuerpo">
          <p class="indicador-valor numero">
            {{ datos().tareas?.hoy ?? 'N/D' }}
          </p>
          <p class="indicador-etiqueta">Tareas de hoy</p>
          <p class="indicador-sub">
            {{ datos().tareas?.alcance === 'propios' ? 'Solo tus tareas.' : 'Segun tu acceso.' }}
          </p>
          @if (datos().tareas && permite('crm_avanzado', 'crm.tareas')) {
            <a routerLink="/tareas" class="indicador-link">Ver tareas</a>
          }
        </div>
      </li>
    </ul>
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
