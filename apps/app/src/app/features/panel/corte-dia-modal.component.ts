import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { IonButton, IonContent, IonIcon, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cashOutline,
  checkmarkOutline,
  closeOutline,
  copyOutline,
  printOutline,
} from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { METODOS_PAGO, formatearImporte } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import {
  monedaRegistro,
  notaVentaGuardadaSchema,
  pagoGuardadoSchema,
} from '../../data/moneda-registro.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';

interface DesgloseMetodo {
  readonly clave: (typeof METODOS_PAGO)[number];
  readonly etiqueta: string;
  readonly cantidad: number;
  readonly monto: number;
}

interface DatosCorteDia {
  readonly fecha: string;
  readonly notasTotal: number;
  readonly ventaTotal: number;
  readonly contadoNotas: number;
  readonly contadoTotal: number;
  readonly creditoNotas: number;
  readonly creditoTotal: number;
  readonly pagosTotal: number;
  readonly cobradoTotal: number;
  readonly porMetodo: readonly DesgloseMetodo[];
}

const ETIQUETAS_METODO: Readonly<Record<(typeof METODOS_PAGO)[number], string>> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  deposito: 'Depósito',
  cheque: 'Cheque',
  otro: 'Otro',
};

const VACIO: DatosCorteDia = {
  fecha: '',
  notasTotal: 0,
  ventaTotal: 0,
  contadoNotas: 0,
  contadoTotal: 0,
  creditoNotas: 0,
  creditoTotal: 0,
  pagosTotal: 0,
  cobradoTotal: 0,
  porMetodo: [],
};

/**
 * Modal de corte del día con desglose de ventas y cobros por método de pago.
 */
@Component({
  selector: 'nu-corte-dia-modal',
  standalone: true,
  imports: [IonButton, IonContent, IonIcon, IonModal, MotionModalDirective],
  template: `
    <ion-modal
      nuMotionModal
      class="nu-modal-formulario modal-corte-dia"
      aria-label="Corte del día"
      [isOpen]="abierto()"
      (didDismiss)="cerrar()"
    >
      <ng-template>
        <header class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="cash-outline" />
            </span>
            <div>
              <h2 class="nu-modal-titulo">Corte del día</h2>
              <p class="nu-modal-subtitulo">{{ negocio() }} · {{ fechaLegible() }}</p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            aria-label="Cerrar corte del día"
            (click)="cerrar()"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </header>

        <ion-content>
          <div class="nu-modal-cuerpo cuerpo-corte">
            <section class="nu-modal-seccion resumen-doble">
              <div class="kpi-corte">
                <span>Vendido hoy</span>
                <strong class="numero">{{ moneda(corte().ventaTotal) }}</strong>
                <small class="numero">
                  {{ corte().notasTotal }} nota{{ corte().notasTotal === 1 ? '' : 's' }} emitida{{
                    corte().notasTotal === 1 ? '' : 's'
                  }}
                </small>
              </div>
              <div class="kpi-corte exito">
                <span>Cobrado hoy</span>
                <strong class="numero">{{ moneda(corte().cobradoTotal) }}</strong>
                <small class="numero">
                  {{ corte().pagosTotal }} abono{{
                    corte().pagosTotal === 1 ? '' : 's'
                  }}
                  registrado{{ corte().pagosTotal === 1 ? '' : 's' }}
                </small>
              </div>
            </section>

            <section class="nu-modal-seccion bloque-corte">
              <h3>Ventas por condición de pago</h3>
              <dl class="tabla-corte">
                <div>
                  <dt>Contado ({{ corte().contadoNotas }})</dt>
                  <dd class="numero">{{ moneda(corte().contadoTotal) }}</dd>
                </div>
                <div>
                  <dt>Crédito ({{ corte().creditoNotas }})</dt>
                  <dd class="numero">{{ moneda(corte().creditoTotal) }}</dd>
                </div>
              </dl>
            </section>

            <section class="nu-modal-seccion bloque-corte">
              <h3>Ingresos cobrados por método</h3>
              @if (corte().porMetodo.length === 0) {
                <p class="ayuda">No hay abonos registrados hoy en este dispositivo.</p>
              } @else {
                <dl class="tabla-corte">
                  @for (m of corte().porMetodo; track m.clave) {
                    <div>
                      <dt>{{ m.etiqueta }} ({{ m.cantidad }})</dt>
                      <dd class="numero">{{ moneda(m.monto) }}</dd>
                    </div>
                  }
                </dl>
              }
            </section>

            @if (aviso()) {
              <p class="ayuda" role="status">{{ aviso() }}</p>
            }
          </div>
        </ion-content>

        <footer class="nu-modal-pie pie-corte">
          <ion-button fill="outline" (click)="imprimir()">
            <ion-icon slot="start" name="print-outline" aria-hidden="true" />
            Imprimir
          </ion-button>
          <ion-button (click)="copiarCorte()">
            <ion-icon
              slot="start"
              [name]="copiado() ? 'checkmark-outline' : 'copy-outline'"
              aria-hidden="true"
            />
            {{ copiado() ? 'Corte copiado' : 'Copiar para WhatsApp' }}
          </ion-button>
        </footer>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .cuerpo-corte {
      display: grid;
      gap: 14px;
    }
    .resumen-doble {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
      gap: 12px;
    }
    .kpi-corte {
      padding: 14px 16px;
      border-radius: var(--oui-rc);
      background: var(--nu-primary-soft);
      border: 1px solid color-mix(in srgb, var(--nu-primary) 26%, var(--nu-borde-suave));
      display: grid;
      gap: 4px;
    }
    .kpi-corte.exito {
      background: var(--nu-success-soft);
      border-color: color-mix(in srgb, var(--nu-success) 26%, var(--nu-borde-suave));
    }
    .kpi-corte span {
      font-size: var(--nu-font-12);
      font-weight: 600;
      color: var(--nu-text-muted);
    }
    .kpi-corte strong {
      font-size: var(--nu-font-20);
      font-weight: 600;
      color: var(--nu-text);
    }
    .kpi-corte small {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .bloque-corte {
      display: grid;
      gap: 10px;
    }
    .bloque-corte h3 {
      margin: 0;
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text-muted);
    }
    .tabla-corte {
      margin: 0;
      display: grid;
      gap: 8px;
    }
    .tabla-corte div {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
    }
    .tabla-corte dt {
      font-size: var(--nu-font-14);
      color: var(--nu-text);
    }
    .tabla-corte dd {
      margin: 0;
      font-size: var(--nu-font-14);
      font-weight: 600;
      color: var(--nu-text);
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
    .pie-corte {
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ayuda {
      margin: 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
  `,
})
export class CorteDiaModalComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly abierto = input(false);
  readonly cerrada = output<void>();

  readonly corte = signal<DatosCorteDia>(VACIO);
  readonly copiado = signal(false);
  readonly aviso = signal('');

  readonly negocio = computed(
    () => this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'Tu negocio',
  );
  readonly fechaLegible = computed(() => {
    const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';
    return new Intl.DateTimeFormat('es-MX', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: zona,
    }).format(new Date());
  });

  constructor() {
    addIcons({ cashOutline, closeOutline, copyOutline, checkmarkOutline, printOutline });
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      if (!this.abierto()) return;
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
            const hoy = diaEnZona(new Date().toISOString(), zona);
            const [notas, pagos] = await Promise.all([
              base.entidad('nota_venta').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('pago').where('empresa_id').equals(empresaId).toArray(),
            ]);

            let notasTotal = 0;
            let ventaTotal = 0;
            let contadoNotas = 0;
            let contadoTotal = 0;
            let creditoNotas = 0;
            let creditoTotal = 0;

            for (const f of notas) {
              if (f.eliminado_en || monedaRegistro(f.datos) !== moneda) continue;
              const pn = notaVentaGuardadaSchema.safeParse(f.datos);
              if (!pn.success || pn.data.estado !== 'emitida' || pn.data.fecha_emision !== hoy) {
                continue;
              }
              const monto = parseFloat(pn.data.total) || 0;
              notasTotal++;
              ventaTotal += monto;
              if (pn.data.condicion_pago === 'contado') {
                contadoNotas++;
                contadoTotal += monto;
              } else {
                creditoNotas++;
                creditoTotal += monto;
              }
            }

            let pagosTotal = 0;
            let cobradoTotal = 0;
            const mapaMetodos = new Map<
              (typeof METODOS_PAGO)[number],
              { cantidad: number; monto: number }
            >();

            for (const f of pagos) {
              if (f.eliminado_en || monedaRegistro(f.datos) !== moneda) continue;
              const pp = pagoGuardadoSchema.safeParse(f.datos);
              if (!pp.success || pp.data.estado === 'cancelado' || pp.data.fecha_pago !== hoy) {
                continue;
              }
              const monto = parseFloat(pp.data.monto) || 0;
              pagosTotal++;
              cobradoTotal += monto;
              const actual = mapaMetodos.get(pp.data.metodo_clave) ?? { cantidad: 0, monto: 0 };
              actual.cantidad += 1;
              actual.monto += monto;
              mapaMetodos.set(pp.data.metodo_clave, actual);
            }

            const porMetodo: DesgloseMetodo[] = METODOS_PAGO.flatMap((clave) => {
              const v = mapaMetodos.get(clave);
              if (!v || v.cantidad === 0) return [];
              return [{ clave, etiqueta: ETIQUETAS_METODO[clave], ...v }];
            });

            return {
              fecha: hoy,
              notasTotal,
              ventaTotal,
              contadoNotas,
              contadoTotal,
              creditoNotas,
              creditoTotal,
              pagosTotal,
              cobradoTotal,
              porMetodo,
            };
          }).subscribe({
            next: (res) => this.corte.set(res),
          });
        })
        .catch(() => {});
    });
  }

  moneda(valor: number): string {
    return formatearImporte(valor.toFixed(2), this.acceso.moneda());
  }

  imprimir(): void {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  }

  async copiarCorte(): Promise<void> {
    const c = this.corte();
    const lineas = [
      `*Corte del día* · ${this.negocio()}`,
      `Fecha: ${this.fechaLegible()}`,
      '',
      `Vendido hoy (${c.notasTotal} notas): ${this.moneda(c.ventaTotal)}`,
      `- Contado (${c.contadoNotas}): ${this.moneda(c.contadoTotal)}`,
      `- Crédito (${c.creditoNotas}): ${this.moneda(c.creditoTotal)}`,
      '',
      `Cobrado hoy (${c.pagosTotal} abonos): ${this.moneda(c.cobradoTotal)}`,
      ...c.porMetodo.map((m) => `- ${m.etiqueta} (${m.cantidad}): ${this.moneda(m.monto)}`),
    ];
    try {
      await navigator.clipboard.writeText(lineas.join('\n'));
      this.copiado.set(true);
      this.aviso.set('Corte copiado. Puedes enviarlo por WhatsApp.');
      setTimeout(() => this.copiado.set(false), 3000);
    } catch {
      this.aviso.set('No se pudo copiar automáticamente al portapapeles.');
    }
  }

  cerrar(): void {
    this.aviso.set('');
    this.cerrada.emit();
  }
}
