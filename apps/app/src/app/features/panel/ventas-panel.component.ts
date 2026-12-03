import { Component, computed, input, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import {
  formatearImporte,
  graficaVentasPanel,
  type MonedaNegocio,
  type PanelResumen,
} from 'shared';

interface PuntoGrafica {
  x: number;
  y: number;
  fecha: string;
  etiquetaDia: string;
  total: number;
  totalTexto: string;
  altoBarra: number;
}

const ANCHO_SVG = 640;
const ALTO_SVG = 210;
const PAD_X = 18;
const PAD_TOP = 18;
const PAD_BOTTOM = 16;
const ALTO_UTIL = ALTO_SVG - PAD_TOP - PAD_BOTTOM;

function construirCurvaSuave(puntos: readonly PuntoGrafica[]): string {
  if (puntos.length === 0) return '';
  if (puntos.length === 1) {
    const p = puntos[0]!;
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }
  const comandos: string[] = [`M ${puntos[0]!.x.toFixed(1)} ${puntos[0]!.y.toFixed(1)}`];
  for (let i = 0; i < puntos.length - 1; i++) {
    const p0 = puntos[Math.max(0, i - 1)]!;
    const p1 = puntos[i]!;
    const p2 = puntos[i + 1]!;
    const p3 = puntos[Math.min(puntos.length - 1, i + 2)]!;
    const cx1 = p1.x + (p2.x - p0.x) / 6;
    const cy1 = Math.max(PAD_TOP, Math.min(ALTO_SVG - PAD_BOTTOM, p1.y + (p2.y - p0.y) / 6));
    const cx2 = p2.x - (p3.x - p1.x) / 6;
    const cy2 = Math.max(PAD_TOP, Math.min(ALTO_SVG - PAD_BOTTOM, p2.y - (p3.y - p1.y) / 6));
    comandos.push(
      `C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    );
  }
  return comandos.join(' ');
}

@Component({
  selector: 'nu-ventas-panel',
  imports: [IonIcon],
  styleUrl: './ventas-panel.css',
  template: `<div class="comparacion">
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
      <div class="resumen-metricas">
        <div class="metrica-chip">
          <span class="metrica-etiqueta">Promedio diario</span>
          <strong class="metrica-valor numero">{{ importe(resumen().promedio.toFixed(2)) }}</strong>
        </div>
        <div class="metrica-chip">
          <span class="metrica-etiqueta">Mejor día</span>
          <strong class="metrica-valor numero">
            {{ importe(resumen().mejorImporte.toFixed(2)) }}
            @if (resumen().mejorDia) {
              <span class="metrica-sub">({{ resumen().mejorDia }})</span>
            }
          </strong>
        </div>
        <div class="metrica-chip">
          <span class="metrica-etiqueta">Días con venta</span>
          <strong class="metrica-valor numero">
            {{ resumen().diasConVenta }} / {{ datos().serie.length }}
          </strong>
        </div>
      </div>

      <div class="grafica-caja">
        <div class="grafica-cabecera">
          <div class="grafica-titulo-bloque">
            <span class="grafica-titulo">Ventas por día</span>
            @if (puntoActivo(); as activo) {
              <span class="tooltip-inline" aria-live="polite">
                <strong>{{ activo.etiquetaDia }}</strong
                >: <span class="numero">{{ importe(activo.totalTexto) }}</span>
              </span>
            } @else {
              <span class="grafica-sub">Toca o pasa el cursor por un día para ver el detalle</span>
            }
          </div>
          <div class="seg-modo" role="group" aria-label="Tipo de gráfica">
            <button
              type="button"
              [attr.aria-pressed]="modo() === 'linea'"
              (click)="modo.set('linea')"
            >
              Curva
            </button>
            <button
              type="button"
              [attr.aria-pressed]="modo() === 'barras'"
              (click)="modo.set('barras')"
            >
              Barras
            </button>
          </div>
        </div>

        <div class="grafica-lienzo" (mouseleave)="indiceActivo.set(null)">
          <div class="ejes-y" aria-hidden="true">
            <span class="numero">{{ importe(grafica().maximo) }}</span>
            <span class="numero">{{ importe(resumen().mitad.toFixed(2)) }}</span>
            <span class="numero">$0.00</span>
          </div>

          <svg
            [attr.viewBox]="'0 0 ' + anchoSvg + ' ' + altoSvg"
            role="img"
            aria-label="Ventas diarias del mes. Los importes exactos están en la tabla de datos."
          >
            <defs>
              <linearGradient id="nu-ventas-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--nu-primary)" stop-opacity="0.34" />
                <stop offset="100%" stop-color="var(--nu-primary)" stop-opacity="0.02" />
              </linearGradient>
            </defs>

            @for (lineaY of grafica().lineasGuia; track lineaY) {
              <line
                [attr.x1]="padX"
                [attr.y1]="lineaY"
                [attr.x2]="anchoSvg - padX"
                [attr.y2]="lineaY"
                class="linea-cuadricula"
              />
            }

            @if (grafica().yAnterior !== null) {
              <line
                [attr.x1]="padX"
                [attr.y1]="grafica().yAnterior"
                [attr.x2]="anchoSvg - padX"
                [attr.y2]="grafica().yAnterior"
                class="guia-anterior"
              />
            }

            @if (modo() === 'linea') {
              @if (grafica().areaPath) {
                <path [attr.d]="grafica().areaPath" fill="url(#nu-ventas-grad)" />
              }
              @if (grafica().curvaPath) {
                <path [attr.d]="grafica().curvaPath" class="linea-curva" fill="none" />
              }
              @if (puntoActivo(); as activo) {
                <line
                  [attr.x1]="activo.x"
                  [attr.y1]="padTop"
                  [attr.x2]="activo.x"
                  [attr.y2]="altoSvg - padBottom"
                  class="guia-activa"
                />
                <circle [attr.cx]="activo.x" [attr.cy]="activo.y" r="7" class="punto-halo" />
                <circle [attr.cx]="activo.x" [attr.cy]="activo.y" r="4.5" class="punto-activo" />
              } @else if (grafica().ultimo; as ultimo) {
                <circle [attr.cx]="ultimo.x" [attr.cy]="ultimo.y" r="5" class="punto-activo" />
              }
            } @else {
              @for (p of grafica().puntosDetalle; track p.fecha; let i = $index) {
                <rect
                  [attr.x]="p.x - grafica().anchoBarra / 2"
                  [attr.y]="p.y"
                  [attr.width]="grafica().anchoBarra"
                  [attr.height]="Math.max(3, p.altoBarra)"
                  rx="5"
                  class="barra-dia"
                  [class.activa]="indiceActivo() === i"
                />
              }
            }

            @for (p of grafica().puntosDetalle; track p.fecha; let i = $index) {
              <rect
                [attr.x]="p.x - grafica().anchoZona / 2"
                y="0"
                [attr.width]="grafica().anchoZona"
                [attr.height]="altoSvg"
                fill="transparent"
                class="zona-tactil"
                (mouseenter)="indiceActivo.set(i)"
                (click)="alternarIndice(i)"
              />
            }
          </svg>
        </div>

        <div class="ejes">
          <span>{{ dia(datos().serie[0]?.fecha) }}</span>
          @if (datos().serie.length > 4) {
            <span>{{ dia(datos().serie[Math.floor(datos().serie.length / 2)]?.fecha) }}</span>
          }
          <span>{{ dia(datos().serie.at(-1)?.fecha) }}</span>
        </div>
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
  readonly moneda = input<MonedaNegocio>();
  readonly importe = (valor: string) => formatearImporte(valor, this.moneda());
  readonly modo = signal<'linea' | 'barras'>('linea');
  readonly indiceActivo = signal<number | null>(null);
  readonly Math = Math;
  readonly anchoSvg = ANCHO_SVG;
  readonly altoSvg = ALTO_SVG;
  readonly padX = PAD_X;
  readonly padTop = PAD_TOP;
  readonly padBottom = PAD_BOTTOM;

  readonly resumen = computed(() => {
    const serie = this.datos().serie;
    let suma = 0;
    let mejorImporte = 0;
    let mejorFecha: string | undefined;
    let diasConVenta = 0;
    for (const fila of serie) {
      const val = parseFloat(fila.total) || 0;
      suma += val;
      if (val > 0) diasConVenta++;
      if (val > mejorImporte) {
        mejorImporte = val;
        mejorFecha = fila.fecha;
      }
    }
    const promedio = serie.length > 0 ? suma / serie.length : 0;
    const maximo = parseFloat(graficaVentasPanel(this.datos()).maximo) || 0;
    return {
      promedio,
      mejorImporte,
      mejorDia: this.dia(mejorFecha),
      diasConVenta,
      mitad: maximo / 2,
    };
  });

  readonly grafica = computed(() => {
    const base = graficaVentasPanel(this.datos());
    const serie = this.datos().serie;
    const maximo = parseFloat(base.maximo) || 0;
    const mesAnterior = parseFloat(this.datos().mes_anterior ?? '0');

    const totalPuntos = serie.length;
    const anchoUtil = ANCHO_SVG - PAD_X * 2;
    const paso = totalPuntos > 1 ? anchoUtil / (totalPuntos - 1) : 0;
    const anchoZona = Math.max(12, totalPuntos > 0 ? anchoUtil / totalPuntos : 24);
    const anchoBarra = Math.max(5, Math.min(24, anchoZona * 0.62));
    const baseY = ALTO_SVG - PAD_BOTTOM;

    const puntosDetalle: PuntoGrafica[] = serie.map((fila, idx) => {
      const total = parseFloat(fila.total) || 0;
      const x = totalPuntos === 1 ? ANCHO_SVG / 2 : PAD_X + idx * paso;
      const ratio = maximo > 0 ? total / maximo : 0;
      const y = baseY - ratio * ALTO_UTIL;
      return {
        x,
        y,
        fecha: fila.fecha,
        etiquetaDia: this.dia(fila.fecha),
        total,
        totalTexto: fila.total,
        altoBarra: baseY - y,
      };
    });

    const curvaPath = construirCurvaSuave(puntosDetalle);
    let areaPath: string | null = null;
    if (puntosDetalle.length >= 2) {
      const primero = puntosDetalle[0]!;
      const ultimo = puntosDetalle[puntosDetalle.length - 1]!;
      areaPath = `${curvaPath} L ${ultimo.x.toFixed(1)} ${baseY} L ${primero.x.toFixed(1)} ${baseY} Z`;
    }

    let yAnterior: string | null = null;
    if (maximo > 0 && mesAnterior > 0) {
      const y = baseY - (mesAnterior / maximo) * ALTO_UTIL;
      if (y >= PAD_TOP && y <= baseY) {
        yAnterior = y.toFixed(1);
      }
    }

    const lineasGuia = [PAD_TOP, PAD_TOP + ALTO_UTIL / 2, baseY];
    const ultimo = puntosDetalle.at(-1) ?? null;

    return {
      ...base,
      puntosDetalle,
      curvaPath,
      areaPath,
      yAnterior,
      lineasGuia,
      anchoZona,
      anchoBarra,
      ultimo,
    };
  });

  readonly puntoActivo = computed(() => {
    const idx = this.indiceActivo();
    if (idx === null) return null;
    return this.grafica().puntosDetalle[idx] ?? null;
  });

  alternarIndice(i: number): void {
    this.indiceActivo.set(this.indiceActivo() === i ? null : i);
  }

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
