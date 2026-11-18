import { Component, computed, input } from '@angular/core';
import { formatearImporte, graficaVentasPanel, type PanelResumen } from 'shared';
@Component({
  selector: 'nu-ventas-panel',
  styleUrl: './ventas-panel.css',
  template: ` <div class="comparacion">
      <p>
        Mes anterior completo: <strong class="numero">{{ importe(datos().mes_anterior) }}</strong>
      </p>
      @if (datos().variacion_pct; as variacion) {
        <p class="variacion" [class.negativa]="variacion.startsWith('-')">
          {{ variacion }} % frente al mes anterior completo.
        </p>
      } @else {
        <p class="ayuda">Sin base de comparación: el mes anterior no registró ventas.</p>
      }
    </div>
    @if (!grafica().sin_ventas) {
      <div class="grafica-caja">
        <div class="ejes">
          <span>Ventas por día</span
          ><span class="numero">Máximo {{ importe(grafica().maximo) }}</span>
        </div>
        <svg
          viewBox="0 0 100 32"
          preserveAspectRatio="none"
          role="img"
          aria-label="Ventas diarias del mes. Los importes exactos están en la tabla de datos."
        >
          <line class="guia" x1="0" y1="8" x2="100" y2="8" vector-effect="non-scaling-stroke" />
          <line class="guia" x1="0" y1="16" x2="100" y2="16" vector-effect="non-scaling-stroke" />
          <line class="guia" x1="0" y1="24" x2="100" y2="24" vector-effect="non-scaling-stroke" />
          <polyline
            [attr.points]="grafica().puntos"
            fill="none"
            vector-effect="non-scaling-stroke"
          />
          @if (grafica().ultimo; as ultimo) {
            <ellipse class="halo" [attr.cx]="ultimo.x" [attr.cy]="ultimo.y" rx="0.9" ry="2.2" />
            <ellipse class="punto" [attr.cx]="ultimo.x" [attr.cy]="ultimo.y" rx="0.45" ry="1.1" />
          }
        </svg>
        <div class="ejes pie-ejes">
          <span>{{ dia(datos().serie[0]?.fecha) }}</span
          ><span>{{ dia(datos().serie.at(-1)?.fecha) }}</span>
        </div>
      </div>
    } @else {
      <p class="ayuda sin-ventas">No hay ventas registradas este mes.</p>
    }
    <details>
      <summary>Ver datos por día</summary>
      <table>
        <caption>
          Ventas del mes con impuestos
        </caption>
        <thead>
          <tr>
            <th scope="col">Día</th>
            <th scope="col" class="numero">Ventas</th>
          </tr>
        </thead>
        <tbody>
          @for (fila of datos().serie; track fila.fecha) {
            <tr>
              <th scope="row">{{ dia(fila.fecha) }}</th>
              <td class="numero">{{ importe(fila.total) }}</td>
            </tr>
          }
        </tbody>
      </table>
    </details>`,
})
export class VentasPanelComponent {
  readonly datos = input.required<NonNullable<PanelResumen['ventas']>>();
  readonly importe = formatearImporte;
  readonly grafica = computed(() => graficaVentasPanel(this.datos()));
  dia(fecha: string | undefined) {
    return fecha
      ? new Intl.DateTimeFormat('es-MX', {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(new Date(fecha + 'T00:00:00Z'))
      : '';
  }
}
