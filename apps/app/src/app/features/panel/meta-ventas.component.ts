import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonIcon, IonInput } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trophyOutline, createOutline, checkmarkOutline } from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { formatearImporte } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { monedaRegistro } from '../../data/moneda-registro.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';

const CLAVE_META = 'nu_meta_ventas_mes';

function leerMetaGuardada(): number {
  try {
    const v = localStorage.getItem(CLAVE_META);
    if (!v) return 0;
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function mesActual(zona: string): string {
  return diaEnZona(new Date().toISOString(), zona).slice(0, 7);
}

/**
 * Widget de meta de ventas mensual. El usuario define un objetivo
 * y ve el progreso en vivo desde IndexedDB local.
 */
@Component({
  selector: 'nu-meta-ventas',
  standalone: true,
  imports: [FormsModule, IonButton, IonIcon, IonInput],
  template: `
    <section class="meta-ventas" aria-labelledby="titulo-meta">
      <div class="meta-cabecera">
        <div class="meta-titulo-linea">
          <ion-icon name="trophy-outline" class="meta-icono-titulo" aria-hidden="true" />
          <h3 id="titulo-meta">Meta del mes</h3>
        </div>
        @if (!editando()) {
          <ion-button size="small" fill="clear" (click)="editando.set(true)">
            <ion-icon name="create-outline" slot="icon-only" aria-label="Editar meta" />
          </ion-button>
        }
      </div>

      @if (editando()) {
        <div class="meta-edicion">
          <ion-input
            label="Meta mensual (MXN)"
            labelPlacement="stacked"
            fill="outline"
            type="number"
            inputmode="decimal"
            min="0"
            step="100"
            [value]="String(metaInput())"
            (ionInput)="metaInput.set(parseNum($event.detail.value))"
          />
          <div class="meta-acciones-edicion">
            <ion-button size="small" (click)="guardarMeta()">
              <ion-icon slot="start" name="checkmark-outline" aria-hidden="true" />
              Guardar
            </ion-button>
            <ion-button size="small" fill="outline" (click)="editando.set(false)">
              Cancelar
            </ion-button>
          </div>
        </div>
      } @else if (meta() > 0) {
        <div class="meta-progreso-wrap">
          <div class="meta-cifras">
            <span class="meta-vendido numero">{{ importe(vendidoMes()) }}</span>
            <span class="meta-de">de {{ importe(meta().toFixed(2)) }}</span>
          </div>
          <div class="meta-barra" aria-hidden="true">
            <div
              class="meta-relleno"
              [class.meta-cumplida]="porcentaje() >= 100"
              [style.width.%]="Math.min(100, porcentaje())"
            ></div>
          </div>
          <div class="meta-pie">
            <span class="meta-pct numero" [class.meta-cumplida-txt]="porcentaje() >= 100">
              {{ porcentaje() }} %
            </span>
            @if (porcentaje() >= 100) {
              <span class="meta-logro">Meta alcanzada</span>
            } @else if (faltante() > 0) {
              <span class="meta-faltante">Faltan {{ importe(faltante().toFixed(2)) }}</span>
            }
          </div>
        </div>
      } @else {
        <p class="meta-vacia">Define una meta de ventas mensual para ver tu progreso diario.</p>
      }
    </section>
  `,
  styles: `
    .meta-ventas {
      padding: 16px 18px;
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      box-shadow: var(--nu-sombra-suave);
    }
    .meta-cabecera {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-block-end: 10px;
    }
    .meta-titulo-linea {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .meta-icono-titulo {
      color: var(--nu-warning);
      font-size: 20px;
    }
    h3 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
    }
    .meta-edicion {
      display: grid;
      gap: 10px;
    }
    .meta-acciones-edicion {
      display: flex;
      gap: 8px;
    }
    .meta-progreso-wrap {
      display: grid;
      gap: 8px;
    }
    .meta-cifras {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .meta-vendido {
      font-size: var(--nu-font-24);
      font-weight: 600;
      color: var(--nu-text);
    }
    .meta-de {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .meta-barra {
      height: 10px;
      border-radius: 999px;
      background: var(--nu-surface-2);
      overflow: hidden;
    }
    .meta-relleno {
      height: 100%;
      border-radius: 999px;
      background: var(--nu-primary);
      transition: width var(--oui-t3) var(--oui-emph);
    }
    .meta-relleno.meta-cumplida {
      background: var(--nu-success);
    }
    .meta-pie {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .meta-pct {
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-primary);
    }
    .meta-cumplida-txt {
      color: var(--nu-success);
    }
    .meta-logro {
      font-size: var(--nu-font-12);
      font-weight: 600;
      color: var(--nu-success);
    }
    .meta-faltante {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .meta-vacia {
      margin: 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class MetaVentasComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);
  readonly importe = (valor: string) => formatearImporte(valor, this.acceso.moneda());
  readonly Math = Math;
  readonly String = String;

  readonly meta = signal(leerMetaGuardada());
  readonly metaInput = signal(leerMetaGuardada());
  readonly editando = signal(false);
  readonly vendidoMes = signal('0.00');

  readonly porcentaje = computed(() => {
    const m = this.meta();
    if (m <= 0) return 0;
    const v = parseFloat(this.vendidoMes()) || 0;
    return Math.min(999, Math.round((v / m) * 100));
  });

  readonly faltante = computed(() => {
    const m = this.meta();
    const v = parseFloat(this.vendidoMes()) || 0;
    return Math.max(0, m - v);
  });

  parseNum(v: string | null | undefined): number {
    const n = parseFloat(v ?? '');
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  guardarMeta(): void {
    const valor = this.metaInput();
    this.meta.set(valor);
    this.editando.set(false);
    try {
      if (valor > 0) {
        localStorage.setItem(CLAVE_META, String(valor));
      } else {
        localStorage.removeItem(CLAVE_META);
      }
    } catch {
      // Sin almacenamiento disponible.
    }
  }

  constructor() {
    addIcons({ trophyOutline, createOutline, checkmarkOutline });

    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      const moneda = this.acceso.moneda();
      if (!perfil) return;
      const empresaId = perfil.empresa.id;
      const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const mes = mesActual(zona);
            let total = 0;
            const notas = await base
              .entidad('nota_venta')
              .where('empresa_id')
              .equals(empresaId)
              .toArray();
            for (const f of notas) {
              if (f.eliminado_en || monedaRegistro(f.datos) !== moneda) continue;
              const d = f.datos;
              if (!d || typeof d !== 'object') continue;
              const r = d as Record<string, unknown>;
              if (r['estado'] !== 'emitida') continue;
              const fecha = r['fecha_emision'];
              if (typeof fecha === 'string' && fecha.startsWith(mes)) {
                total += Number(r['total']) || 0;
              }
            }
            return total.toFixed(2);
          }).subscribe({
            next: (v) => this.vendidoMes.set(v),
          });
        })
        .catch(() => {});
    });
  }
}
