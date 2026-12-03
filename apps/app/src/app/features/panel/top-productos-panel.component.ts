import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, pricetagsOutline } from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { formatearImporte, notaVentaPartidaSchema } from 'shared';
import { monedaRegistro, notaVentaGuardadaSchema } from '../../data/moneda-registro.js';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';

interface ProductoTop {
  readonly clave: string;
  readonly nombre: string;
  readonly unidad: string;
  readonly cantidad: number;
  readonly total: number;
  readonly porcentaje: number;
}

/**
 * Muestra los 5 productos con mayor monto vendido en notas emitidas guardadas localmente.
 */
@Component({
  selector: 'nu-top-productos-panel',
  standalone: true,
  imports: [RouterLink, IonIcon],
  template: `
    @if (permitido() && filas().length > 0) {
      <section class="tarjeta-top" aria-labelledby="titulo-top-productos">
        <div class="cabecera-top">
          <div class="titulo-top">
            <span class="icono-top" aria-hidden="true">
              <ion-icon name="pricetags-outline" />
            </span>
            <div>
              <h3 id="titulo-top-productos">Productos más vendidos</h3>
              <p class="sub-top">Top 5 por monto acumulado en notas emitidas</p>
            </div>
          </div>
          <a [routerLink]="base + '/productos'" class="enlace-top">
            <span>Catálogo</span>
            <ion-icon name="chevron-forward-outline" aria-hidden="true" />
          </a>
        </div>

        <ol class="lista-top">
          @for (item of filas(); track item.clave; let i = $index) {
            <li class="fila-top">
              <div class="fila-superior">
                <span class="rango numero">{{ i + 1 }}</span>
                <span class="nombre-item">{{ item.nombre }}</span>
                <strong class="monto-item numero">{{ moneda(item.total) }}</strong>
              </div>
              <div class="fila-inferior">
                <div class="barra-fondo" aria-hidden="true">
                  <div class="barra-valor" [style.width.%]="item.porcentaje"></div>
                </div>
                <span class="meta-cant numero">
                  {{ formatoCantidad(item.cantidad) }} {{ item.unidad }}
                </span>
              </div>
            </li>
          }
        </ol>
      </section>
    }
  `,
  styles: `
    .tarjeta-top {
      padding: 18px 20px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      box-shadow: var(--nu-sombra-suave);
      display: grid;
      gap: 14px;
    }
    .cabecera-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .titulo-top {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .icono-top {
      display: inline-grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      border-radius: 12px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: 18px;
      flex-shrink: 0;
    }
    .titulo-top h3 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
    }
    .sub-top {
      margin: 2px 0 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .enlace-top {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-primary);
      text-decoration: none;
    }
    .lista-top {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 12px;
    }
    .fila-top {
      display: grid;
      gap: 6px;
    }
    .fila-superior {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
    }
    .rango {
      display: inline-grid;
      place-items: center;
      inline-size: 22px;
      block-size: 22px;
      border-radius: 50%;
      background: var(--nu-surface-2);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-12);
      font-weight: 600;
    }
    .nombre-item {
      font-size: var(--nu-font-14);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .monto-item {
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text);
    }
    .fila-inferior {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      padding-inline-start: 30px;
    }
    .barra-fondo {
      height: 6px;
      border-radius: 999px;
      background: var(--nu-surface-2);
      overflow: hidden;
    }
    .barra-valor {
      height: 100%;
      border-radius: 999px;
      background: var(--nu-primary);
    }
    .meta-cant {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class TopProductosPanelComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly base = inject(BASE_NAVEGACION);

  readonly permitido = computed(() =>
    this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }),
  );
  readonly filas = signal<readonly ProductoTop[]>([]);

  constructor() {
    addIcons({ pricetagsOutline, chevronForwardOutline });
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (!perfil || !this.permitido()) {
        this.filas.set([]);
        return;
      }
      const empresaId = perfil.empresa.id;
      const moneda = this.acceso.moneda();
      this.filas.set([]);

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const [notas, partidas] = await Promise.all([
              base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('nota_venta_partida').where('empresa_id').equals(empresaId).toArray(),
            ]);

            const notasEmitidas = new Set<string>();
            for (const n of notas) {
              if (n.eliminado_en || monedaRegistro(n.datos) !== moneda) continue;
              const p = notaVentaGuardadaSchema.safeParse(n.datos);
              if (p.success && p.data.estado === 'emitida') {
                notasEmitidas.add(p.data.id);
              }
            }

            const acumulado = new Map<
              string,
              { nombre: string; unidad: string; cantidad: number; total: number }
            >();

            for (const f of partidas) {
              if (f.eliminado_en) continue;
              const pp = notaVentaPartidaSchema.safeParse(f.datos);
              if (!pp.success || !notasEmitidas.has(pp.data.nota_venta_id)) continue;
              const clave = pp.data.producto_id ?? pp.data.descripcion;
              const previo = acumulado.get(clave) ?? {
                nombre: pp.data.descripcion,
                unidad: pp.data.unidad,
                cantidad: 0,
                total: 0,
              };
              previo.cantidad += parseFloat(pp.data.cantidad) || 0;
              previo.total += parseFloat(pp.data.total_partida) || 0;
              acumulado.set(clave, previo);
            }

            const ordenados = [...acumulado.entries()]
              .map(([clave, v]) => ({ clave, ...v }))
              .filter((x) => x.total > 0)
              .sort((a, b) => b.total - a.total)
              .slice(0, 5);

            const maximo = ordenados[0]?.total || 1;
            return ordenados.map((x) => ({
              ...x,
              porcentaje: Math.max(8, Math.round((x.total / maximo) * 100)),
            }));
          }).subscribe({
            next: (lista) => this.filas.set(lista),
          });
        })
        .catch(() => {});
    });
  }

  moneda(valor: number): string {
    return formatearImporte(valor.toFixed(2), this.acceso.moneda());
  }

  formatoCantidad(valor: number): string {
    return Number.isInteger(valor) ? String(valor) : valor.toFixed(2);
  }
}
