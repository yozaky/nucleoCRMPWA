import { Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { formatearImporte, graficaVentasPanel, type PanelResumen } from 'shared';
@Component({
  selector: 'nu-ventas-panel',
  imports: [IonIcon],
  styleUrl: './ventas-panel.css',
  template: ` <div class="comparacion">
      @if (datos().variacion_pct; as variacion) {
        <p class="variacion" [class.negativa]="variacion.startsWith('-')">
          <ion-icon
            [name]="variacion.startsWith('-') ? 'arrow-down-outline' : 'arrow-up-outline'"
            aria-hidden="true"
          />
          <strong class="numero">{{ variacion }} %</strong> frente al mes anterior completo.
        </p>
      } @else {
        <p class="ayuda">Sin base de comparación: el mes anterior no registró ventas.</p>
      }
      <p>
        Mes anterior completo: <strong class="numero">{{ importe(datos().mes_anterior) }}</strong>
      </p>
    </div>
    @if (!grafica().sin_ventas) {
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
        <polyline [attr.points]="grafica().puntos" fill="none" vector-effect="non-scaling-stroke" />
        @if (grafica().ultimo; as ultimo) {
          <circle [attr.cx]="ultimo.x" [attr.cy]="ultimo.y" r="0.7" />
        }
      </svg>
      <div class="ejes">
        <span>{{ dia(datos().serie[0]?.fecha) }}</span
        ><span>{{ dia(datos().serie.at(-1)?.fecha) }}</span>
      </div>
    } @else {
      <p class="ayuda">No hay ventas registradas este mes.</p>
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
