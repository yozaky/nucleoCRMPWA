import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatearImporte, type PanelResumen, type Capacidad, type Permiso } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
@Component({
  selector: 'nu-indicadores-panel',
  imports: [RouterLink],
  styleUrl: './indicadores-panel.css',
  template: ` <dl>
    <div>
      <dt>
        <span>Por cobrar</span>
        <p class="ayuda">Deuda de notas emitidas. Anticipos aparte.</p>
        @if (datos().cobranza && permite('ventas', 'cobranza.ver')) {
          <a routerLink="/cobranza">Ver cobranza</a>
        }
      </dt>
      <dd>
        {{ datos().cobranza ? importe(datos().cobranza!.pendiente) : 'No disponible' }}
        @if (datos().cobranza; as cobranza) {
          <p class="ayuda">
            Vencida<br /><span class="numero" [class.vencida]="cobranza.vencida !== '0.00'">{{
              importe(cobranza.vencida)
            }}</span>
          </p>
        }
      </dd>
    </div>
    <div>
      <dt>
        <span>Cotizaciones abiertas</span>
        <p class="ayuda">Enviadas y vigentes.</p>
        @if (datos().cotizaciones; as cotizaciones) {
          <p class="ayuda">
            {{ cotizaciones.ganadas_mes }} de {{ cotizaciones.evaluadas_mes }} aceptadas o
            convertidas del mes.
          </p>
        }
        @if (datos().cotizaciones && permite('ventas', 'ventas.ver')) {
          <a routerLink="/ventas/cotizaciones">Ver cotizaciones</a>
        }
      </dt>
      <dd>
        {{ datos().cotizaciones?.abiertas ?? 'No disponible' }}
        @if (datos().cotizaciones; as cotizaciones) {
          <p class="ayuda">
            Cierre<br /><span class="numero">{{
              cotizaciones.cierre_pct === null ? 'Sin base' : cotizaciones.cierre_pct + ' %'
            }}</span>
          </p>
        }
      </dd>
    </div>
    <div>
      <dt>
        <span>Productos bajo mínimo</span>
        <p class="ayuda">Inventario del negocio. Un producto cuenta una vez entre almacenes.</p>
        @if (datos().inventario && permite('inventario', 'inventario.ver')) {
          <a routerLink="/inventario">Ver inventario</a>
        }
      </dt>
      <dd>{{ datos().inventario?.bajo_minimo ?? 'No disponible' }}</dd>
    </div>
    <div>
      <dt>
        <span>Tareas de hoy</span>
        <p class="ayuda">
          Pendientes con vencimiento hoy.
          {{
            datos().tareas?.alcance === 'propios'
              ? 'Solo tus tareas.'
              : 'Tareas del negocio según tu acceso.'
          }}
        </p>
        @if (datos().tareas && permite('crm_avanzado', 'crm.tareas')) {
          <a routerLink="/tareas">Ver tareas</a>
        }
      </dt>
      <dd>{{ datos().tareas?.hoy ?? 'No disponible' }}</dd>
    </div>
  </dl>`,
})
export class IndicadoresPanelComponent {
  readonly datos = input.required<PanelResumen>();
  private readonly acceso = inject(AccesoService);
  readonly importe = formatearImporte;
  permite(capacidad: Capacidad, permiso: Permiso) {
    return this.acceso.permite({ capacidad, permiso, consulta: true });
  }
}
