import { Decimal } from 'decimal.js';
import { panelVentasSchema } from './esquemas/panel.js';
import type { PanelResumen } from './esquemas/panel.js';
const D = Decimal.clone({ precision: 40 });
/** Solo proyecta coordenadas SVG; los importes originales conservan su texto decimal. */
export function graficaVentasPanel(entrada: NonNullable<PanelResumen['ventas']>) {
  const v = panelVentasSchema.parse(entrada),
    maximo = v.serie.reduce((max, f) => D.max(max, f.total), new D(0));
  const puntos = v.serie.map((f, i) => ({
    x:
      v.serie.length === 1
        ? '50.00'
        : new D(i)
            .times(96)
            .div(v.serie.length - 1)
            .plus(2)
            .toFixed(2),
    y: maximo.isZero() ? '30.00' : new D(30).minus(new D(f.total).div(maximo).times(28)).toFixed(2),
  }));
  return {
    puntos: puntos.map((p) => p.x + ',' + p.y).join(' '),
    ultimo: puntos.at(-1) ?? null,
    maximo: maximo.toFixed(2),
    sin_ventas: maximo.isZero(),
  };
}
