import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cashOutline } from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { formatearImporte } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { monedaRegistro } from '../../data/moneda-registro.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';
import { CorteDiaModalComponent } from './corte-dia-modal.component.js';
import { ResumenCompartibleComponent } from './resumen-compartible.component.js';

interface ResumenDia {
  ventasHoy: string;
  notasHoy: number;
  ventasAyer: string;
  cobradoHoy: string;
  pagosHoy: number;
  cobrosPendientes: number;
  cobrosSaldo: string;
  cobrosVencidos: number;
  cotizacionesAbiertas: number;
  stockBajo: number;
}

function diaAyer(zona: string): string {
  const ayer = new Date(Date.now() - 86_400_000).toISOString();
  return diaEnZona(ayer, zona);
}

@Component({
  selector: 'nu-resumen-dia-inicio',
  standalone: true,
  imports: [RouterLink, IonButton, IonIcon, CorteDiaModalComponent, ResumenCompartibleComponent],
  template: `
    @if (tarjetasVisibles()) {
      <section class="resumen-dia" aria-labelledby="titulo-mi-dia">
        <div class="cabecera-dia">
          <div>
            <h2 id="titulo-mi-dia">Mi día en 10 segundos</h2>
            <span class="sub-dia">Corte de hoy y pendientes del dispositivo</span>
          </div>
          @if (puedeCotizaciones() || puedeCobranza()) {
            <ion-button size="small" fill="outline" (click)="corteAbierto.set(true)">
              <ion-icon slot="start" name="cash-outline" aria-hidden="true" />
              Corte del día
            </ion-button>
            <nu-resumen-compartible
              [ventasHoy]="resumen().ventasHoy"
              [notasHoy]="resumen().notasHoy"
              [cobradoHoy]="resumen().cobradoHoy"
              [pagosHoy]="resumen().pagosHoy"
              [cobrosPendientes]="resumen().cobrosPendientes"
              [cobrosSaldo]="resumen().cobrosSaldo"
              [cobrosVencidos]="resumen().cobrosVencidos"
              [cotizacionesAbiertas]="resumen().cotizacionesAbiertas"
              [stockBajo]="resumen().stockBajo"
            />
          }
        </div>

        @if (puedeCotizaciones() || puedeCobranza()) {
          <div class="franja-corte">
            @if (puedeCotizaciones()) {
              <a [routerLink]="base + '/ventas/notas-venta'" class="corte-item">
                <span class="corte-icono" aria-hidden="true">
                  <ion-icon name="trending-up-outline" />
                </span>
                <div class="corte-info">
                  <span class="corte-etiqueta">Vendido hoy</span>
                  <strong class="corte-valor numero">{{ importe(resumen().ventasHoy) }}</strong>
                  <span class="corte-meta numero">
                    {{ resumen().notasHoy }} nota{{ resumen().notasHoy === 1 ? '' : 's' }} · Ayer:
                    {{ importe(resumen().ventasAyer) }}
                  </span>
                  @if (progresoVsAyer(); as meta) {
                    <div class="corte-barra" aria-hidden="true">
                      <div class="corte-progreso" [style.width.%]="meta.porcentaje"></div>
                    </div>
                    <span class="corte-meta-pct numero">{{ meta.etiqueta }}</span>
                  }
                </div>
              </a>
            }
            @if (puedeCobranza()) {
              <a [routerLink]="base + '/cobranza'" class="corte-item">
                <span class="corte-icono exito" aria-hidden="true">
                  <ion-icon name="checkmark-circle-outline" />
                </span>
                <div class="corte-info">
                  <span class="corte-etiqueta">Cobrado hoy</span>
                  <strong class="corte-valor numero">{{ importe(resumen().cobradoHoy) }}</strong>
                  <span class="corte-meta numero">
                    {{ resumen().pagosHoy }} abono{{
                      resumen().pagosHoy === 1 ? '' : 's'
                    }}
                    registrado{{ resumen().pagosHoy === 1 ? '' : 's' }}
                  </span>
                </div>
              </a>
            }
          </div>
        }

        <div class="rejilla-dia">
          @if (puedeCobranza()) {
            <a
              [routerLink]="base + '/cobranza'"
              class="tarjeta-dia cobro"
              [class.alerta]="resumen().cobrosVencidos > 0"
            >
              <div class="dia-top">
                <span class="dia-icono" aria-hidden="true"><ion-icon name="wallet-outline" /></span>
                <span class="dia-etiqueta">Por cobrar</span>
              </div>
              <strong class="dia-valor numero">{{ importe(resumen().cobrosSaldo) }}</strong>
              <span class="dia-detalle">
                @if (resumen().cobrosVencidos > 0) {
                  {{ resumen().cobrosVencidos }} vencido{{
                    resumen().cobrosVencidos === 1 ? '' : 's'
                  }}
                  ·
                }
                {{ resumen().cobrosPendientes }} nota{{
                  resumen().cobrosPendientes === 1 ? '' : 's'
                }}
              </span>
            </a>
          }
          @if (puedeCotizaciones()) {
            <a [routerLink]="base + '/ventas/cotizaciones'" class="tarjeta-dia cotizacion">
              <div class="dia-top">
                <span class="dia-icono" aria-hidden="true">
                  <ion-icon name="document-text-outline" />
                </span>
                <span class="dia-etiqueta">Cotizaciones abiertas</span>
              </div>
              <strong class="dia-valor numero">{{ resumen().cotizacionesAbiertas }}</strong>
              <span class="dia-detalle">Listas para dar seguimiento</span>
            </a>
          }
          @if (puedeInventario()) {
            <a
              [routerLink]="base + '/inventario'"
              class="tarjeta-dia inventario"
              [class.alerta]="resumen().stockBajo > 0"
            >
              <div class="dia-top">
                <span class="dia-icono" aria-hidden="true"
                  ><ion-icon name="archive-outline"
                /></span>
                <span class="dia-etiqueta">Bajo el mínimo</span>
              </div>
              <strong class="dia-valor numero">{{ resumen().stockBajo }}</strong>
              <span class="dia-detalle">
                {{ resumen().stockBajo > 0 ? 'Productos por resurtir' : 'Existencias saludables' }}
              </span>
            </a>
          }
        </div>
        <nu-corte-dia-modal [abierto]="corteAbierto()" (cerrada)="corteAbierto.set(false)" />
      </section>
    }
  `,
  styles: `
    .resumen-dia {
      margin-block-end: 24px;
      display: grid;
      gap: 12px;
    }
    .cabecera-dia {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .cabecera-dia h2 {
      margin: 0;
      font-size: var(--nu-font-18);
      font-weight: 600;
    }
    .sub-dia {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .franja-corte {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
      gap: 12px;
    }
    .corte-item {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-primary-soft);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 26%, var(--nu-borde-suave));
      text-decoration: none;
      color: inherit;
      transition:
        transform var(--oui-t2) var(--oui-spring),
        border-color var(--oui-t2) var(--oui-emph);
    }
    .corte-item:hover {
      transform: translateY(-2px);
      border-color: var(--nu-primary);
    }
    .corte-icono {
      display: inline-grid;
      place-items: center;
      inline-size: 40px;
      block-size: 40px;
      border-radius: 14px;
      background: var(--nu-primary);
      color: var(--nu-on-primary);
      font-size: 20px;
      flex-shrink: 0;
    }
    .corte-icono.exito {
      background: var(--nu-success);
      color: var(--nu-on-primary);
    }
    .corte-info {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .corte-etiqueta {
      font-size: var(--nu-font-12);
      font-weight: 600;
      color: var(--nu-text-muted);
    }
    .corte-valor {
      font-size: var(--nu-font-20);
      font-weight: 600;
      color: var(--nu-text);
    }
    .corte-meta {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .corte-barra {
      margin-top: 4px;
      height: 6px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--nu-primary) 16%, var(--nu-surface));
      overflow: hidden;
    }
    .corte-progreso {
      height: 100%;
      border-radius: 999px;
      background: var(--nu-primary);
      transition: width var(--oui-t3) var(--oui-emph);
    }
    .corte-meta-pct {
      font-size: 11px;
      font-weight: 600;
      color: var(--nu-primary);
    }
    .rejilla-dia {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
      gap: 12px;
    }
    .tarjeta-dia {
      display: grid;
      gap: 6px;
      padding: 16px 18px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      box-shadow: var(--nu-sombra-suave);
      text-decoration: none;
      color: inherit;
      transition:
        transform var(--oui-t2) var(--oui-spring),
        box-shadow var(--oui-t2) var(--oui-emph),
        border-color var(--oui-t2) var(--oui-emph);
    }
    .tarjeta-dia:hover {
      transform: translateY(-2px);
      border-color: var(--nu-primary);
      box-shadow: var(--nu-sombra-hover);
    }
    .dia-top {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dia-icono {
      display: inline-grid;
      place-items: center;
      inline-size: 30px;
      block-size: 30px;
      border-radius: 10px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: 16px;
    }
    .tarjeta-dia.alerta .dia-icono {
      background: color-mix(in srgb, var(--nu-warning) 16%, transparent);
      color: var(--nu-warning);
    }
    .dia-etiqueta {
      font-size: var(--nu-font-12);
      font-weight: 600;
      color: var(--nu-text-muted);
    }
    .dia-valor {
      font-size: var(--nu-font-24);
      font-weight: 600;
      line-height: 1.2;
      color: var(--nu-text);
    }
    .tarjeta-dia.alerta .dia-valor {
      color: var(--nu-warning);
    }
    .dia-detalle {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class ResumenDiaInicioComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly base = inject(BASE_NAVEGACION);
  readonly importe = (valor: string) => formatearImporte(valor, this.acceso.moneda());

  readonly resumen = signal<ResumenDia>({
    ventasHoy: '0.00',
    notasHoy: 0,
    ventasAyer: '0.00',
    cobradoHoy: '0.00',
    pagosHoy: 0,
    cobrosPendientes: 0,
    cobrosSaldo: '0.00',
    cobrosVencidos: 0,
    cotizacionesAbiertas: 0,
    stockBajo: 0,
  });

  readonly puedeCobranza = computed(() =>
    this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true }),
  );
  readonly puedeCotizaciones = computed(() =>
    this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }),
  );
  readonly puedeInventario = computed(() =>
    this.acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario', consulta: true }),
  );
  readonly tarjetasVisibles = computed(
    () => this.puedeCobranza() || this.puedeCotizaciones() || this.puedeInventario(),
  );
  readonly corteAbierto = signal(false);
  readonly progresoVsAyer = computed(() => {
    const hoy = parseFloat(this.resumen().ventasHoy) || 0;
    const ayer = parseFloat(this.resumen().ventasAyer) || 0;
    if (ayer <= 0) return null;
    const pct = Math.round((hoy / ayer) * 100);
    return {
      porcentaje: Math.min(100, pct),
      etiqueta: pct >= 100 ? `Meta de ayer superada (${pct} %)` : `${pct} % de la venta de ayer`,
    };
  });

  constructor() {
    addIcons({ cashOutline });
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      const moneda = this.acceso.moneda();
      if (!perfil || !this.tarjetasVisibles()) return;
      const empresaId = perfil.empresa.id;
      const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const hoy = diaEnZona(new Date().toISOString(), zona);
            const ayer = diaAyer(zona);
            let ventasHoyTotal = 0;
            let notasHoy = 0;
            let ventasAyerTotal = 0;
            let cobradoHoyTotal = 0;
            let pagosHoy = 0;
            let cobrosPendientes = 0;
            let saldoTotal = 0;
            let cobrosVencidos = 0;
            let cotizacionesAbiertas = 0;
            let stockBajo = 0;

            const [notas, pagos, cots, productos, existencias] = await Promise.all([
              base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('pago').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('cotizacion').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('producto').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('existencia').where('empresa_id').equals(empresaId).toArray(),
            ]);

            for (const f of notas) {
              if (f.eliminado_en || monedaRegistro(f.datos) !== moneda) continue;
              const d = f.datos;
              if (!d || typeof d !== 'object') continue;
              const r = d as Record<string, unknown>;
              if (r['estado'] !== 'emitida') continue;
              const total = Number(r['total']) || 0;
              if (r['fecha_emision'] === hoy) {
                ventasHoyTotal += total;
                notasHoy++;
              } else if (r['fecha_emision'] === ayer) {
                ventasAyerTotal += total;
              }
              const saldo = Number(r['saldo']) || 0;
              if (saldo > 0) {
                cobrosPendientes++;
                saldoTotal += saldo;
                const venc = r['fecha_vencimiento'];
                if (typeof venc === 'string' && venc < hoy) {
                  cobrosVencidos++;
                }
              }
            }

            for (const f of pagos) {
              if (f.eliminado_en || monedaRegistro(f.datos) !== moneda) continue;
              const d = f.datos;
              if (!d || typeof d !== 'object') continue;
              const r = d as Record<string, unknown>;
              if (r['estado'] === 'cancelado') continue;
              if (r['fecha_pago'] === hoy) {
                cobradoHoyTotal += Number(r['monto']) || 0;
                pagosHoy++;
              }
            }

            for (const f of cots) {
              if (f.eliminado_en) continue;
              const d = f.datos;
              if (!d || typeof d !== 'object') continue;
              const estado = (d as Record<string, unknown>)['estado'];
              if (estado === 'borrador' || estado === 'enviada') {
                cotizacionesAbiertas++;
              }
            }

            const totalesPorProducto = new Map<string, number>();
            for (const e of existencias) {
              if (e.eliminado_en) continue;
              const d = e.datos;
              if (!d || typeof d !== 'object') continue;
              const r = d as Record<string, unknown>;
              const productoId = r['producto_id'];
              if (typeof productoId !== 'string') continue;
              const actual = totalesPorProducto.get(productoId) ?? 0;
              totalesPorProducto.set(productoId, actual + (Number(r['cantidad']) || 0));
            }
            for (const pr of productos) {
              if (pr.eliminado_en) continue;
              const d = pr.datos;
              if (!d || typeof d !== 'object') continue;
              const r = d as Record<string, unknown>;
              if (r['activo'] !== true || r['controla_inventario'] !== true) continue;
              const id = r['id'];
              if (typeof id !== 'string') continue;
              const min = r['stock_minimo'] ? Number(r['stock_minimo']) : null;
              if (min === null || !Number.isFinite(min) || min <= 0) continue;
              const cant = totalesPorProducto.get(id) ?? 0;
              if (cant <= min) stockBajo++;
            }

            return {
              ventasHoy: ventasHoyTotal.toFixed(2),
              notasHoy,
              ventasAyer: ventasAyerTotal.toFixed(2),
              cobradoHoy: cobradoHoyTotal.toFixed(2),
              pagosHoy,
              cobrosPendientes,
              cobrosSaldo: saldoTotal.toFixed(2),
              cobrosVencidos,
              cotizacionesAbiertas,
              stockBajo,
            };
          }).subscribe({
            next: (res) => this.resumen.set(res),
          });
        })
        .catch(() => {});
    });
  }
}
