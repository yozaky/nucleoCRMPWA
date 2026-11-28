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
  cartOutline,
  checkmarkOutline,
  closeOutline,
  copyOutline,
  downloadOutline,
} from 'ionicons/icons';
import { liveQuery } from 'dexie';
import { existenciaSchema, productoRespuestaSchema, unidadMedidaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { descargarCsv } from '../../shared/exportar-csv.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';

interface ArticuloResurtido {
  readonly productoId: string;
  readonly nombre: string;
  readonly sku: string | null;
  readonly unidad: string;
  readonly actual: number;
  readonly minimo: number;
  readonly pedir: number;
}

/**
 * Modal de lista de compras/resurtido para productos con existencia bajo o igual al mínimo.
 */
@Component({
  selector: 'nu-resurtido-modal',
  standalone: true,
  imports: [IonButton, IonContent, IonIcon, IonModal, MotionModalDirective],
  template: `
    <ion-modal
      nuMotionModal
      class="nu-modal-formulario modal-resurtido"
      aria-label="Lista de resurtido para proveedor"
      [isOpen]="abierto()"
      (didDismiss)="cerrar()"
    >
      <ng-template>
        <header class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="cart-outline" />
            </span>
            <div>
              <h2 class="nu-modal-titulo">Lista de resurtido</h2>
              <p class="nu-modal-subtitulo">
                Productos por debajo de su mínimo. Ajusta piezas y comparte con tu proveedor.
              </p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            aria-label="Cerrar lista de resurtido"
            (click)="cerrar()"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </header>

        <ion-content>
          <div class="nu-modal-cuerpo cuerpo-resurtido">
            @if (cargando()) {
              <p class="ayuda">Calculando existencias…</p>
            } @else if (articulos().length === 0) {
              <section class="nu-modal-seccion vacio-resurtido">
                <p>No hay productos por debajo de su mínimo en este dispositivo.</p>
                <p class="ayuda">
                  Define un stock mínimo en tus productos para generar pedidos sugeridos aquí.
                </p>
              </section>
            } @else {
              <section class="nu-modal-seccion lista-bloque">
                <div class="resumen-cabecera">
                  <span>{{ articulos().length }} productos por resurtir</span>
                  <strong class="numero">{{ totalPiezas() }} unidades totales</strong>
                </div>

                <ul class="lista-resurtido" role="list">
                  @for (item of articulos(); track item.productoId) {
                    <li class="fila-resurtido">
                      <div class="info-resurtido">
                        <strong>{{ item.nombre }}</strong>
                        <span class="meta-resurtido numero">
                          Actual: {{ item.actual }} · Mínimo: {{ item.minimo }} {{ item.unidad }}
                        </span>
                      </div>
                      <div class="controles-resurtido">
                        <button
                          type="button"
                          class="btn-cant"
                          [attr.aria-label]="'Disminuir pedido de ' + item.nombre"
                          (click)="ajustar(item.productoId, -1)"
                        >
                          -
                        </button>
                        <span class="cant numero">{{ item.pedir }}</span>
                        <button
                          type="button"
                          class="btn-cant sumar"
                          [attr.aria-label]="'Aumentar pedido de ' + item.nombre"
                          (click)="ajustar(item.productoId, 1)"
                        >
                          +
                        </button>
                      </div>
                    </li>
                  }
                </ul>
              </section>
            }
            @if (aviso()) {
              <p class="ayuda" role="status">{{ aviso() }}</p>
            }
          </div>
        </ion-content>

        <footer class="nu-modal-pie pie-resurtido">
          <ion-button fill="outline" [disabled]="articulos().length === 0" (click)="exportarCsv()">
            <ion-icon slot="start" name="download-outline" aria-hidden="true" />
            Exportar CSV
          </ion-button>
          <ion-button [disabled]="totalPiezas() === 0" (click)="copiarPedido()">
            <ion-icon
              slot="start"
              [name]="copiado() ? 'checkmark-outline' : 'copy-outline'"
              aria-hidden="true"
            />
            {{ copiado() ? 'Lista copiada' : 'Copiar para WhatsApp' }}
          </ion-button>
        </footer>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .cuerpo-resurtido {
      display: grid;
      gap: 14px;
    }
    .vacio-resurtido {
      display: grid;
      gap: 6px;
      text-align: center;
      padding: 24px 16px;
    }
    .vacio-resurtido p {
      margin: 0;
    }
    .lista-bloque {
      display: grid;
      gap: 12px;
    }
    .resumen-cabecera {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .resumen-cabecera strong {
      color: var(--nu-primary);
    }
    .lista-resurtido {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
    }
    .fila-resurtido {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
    }
    .info-resurtido {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .info-resurtido strong {
      font-size: var(--nu-font-14);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta-resurtido {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .controles-resurtido {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .btn-cant {
      display: inline-grid;
      place-items: center;
      inline-size: 34px;
      block-size: 34px;
      border-radius: 50%;
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      color: var(--nu-text);
      font-size: 16px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-cant.sumar {
      background: var(--nu-primary);
      border-color: var(--nu-primary);
      color: var(--nu-on-primary);
    }
    .cant {
      min-width: 24px;
      text-align: center;
      font-weight: 600;
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
    .pie-resurtido {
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
export class ResurtidoModalComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly abierto = input(false);
  readonly almacenId = input<string | null>(null);
  readonly cerrada = output<void>();

  readonly articulos = signal<readonly ArticuloResurtido[]>([]);
  readonly cargando = signal(false);
  readonly copiado = signal(false);
  readonly aviso = signal('');

  readonly totalPiezas = computed(() => this.articulos().reduce((s, a) => s + a.pedir, 0));

  constructor() {
    addIcons({ cartOutline, closeOutline, copyOutline, checkmarkOutline, downloadOutline });
    let sub: { unsubscribe(): void } | undefined;
    this.destroyRef.onDestroy(() => sub?.unsubscribe());

    effect(() => {
      sub?.unsubscribe();
      if (!this.abierto()) return;
      const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
      if (!perfil) return;
      const empresaId = perfil.empresa.id;
      const filtroAlmacen = this.almacenId();
      this.cargando.set(true);

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const base = datos.base;
          sub = liveQuery(async () => {
            const [productos, existencias, unidadesLista] = await Promise.all([
              base.entidad('producto').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('existencia').where('empresa_id').equals(empresaId).toArray(),
              base.entidad('unidad_medida').where('empresa_id').equals(empresaId).toArray(),
            ]);

            const unidades = new Map<string, string>();
            for (const u of unidadesLista) {
              if (u.eliminado_en) continue;
              const pu = unidadMedidaSchema.safeParse(u.datos);
              if (pu.success) unidades.set(pu.data.id, pu.data.abreviatura);
            }

            const mapaCant = new Map<string, number>();
            for (const e of existencias) {
              if (e.eliminado_en) continue;
              const pe = existenciaSchema.safeParse(e.datos);
              if (!pe.success) continue;
              if (filtroAlmacen && pe.data.almacen_id !== filtroAlmacen) continue;
              mapaCant.set(
                pe.data.producto_id,
                (mapaCant.get(pe.data.producto_id) ?? 0) + (parseFloat(pe.data.cantidad) || 0),
              );
            }

            const sugeridos: ArticuloResurtido[] = [];
            for (const f of productos) {
              if (f.eliminado_en) continue;
              const pp = productoRespuestaSchema.safeParse(f.datos);
              if (!pp.success || !pp.data.activo || !pp.data.controla_inventario) continue;
              const minimo = pp.data.stock_minimo ? parseFloat(pp.data.stock_minimo) : 0;
              if (minimo <= 0) continue;
              const actual = mapaCant.get(pp.data.id) ?? 0;
              if (actual <= minimo) {
                const faltante = Math.max(1, Math.ceil(minimo - actual));
                sugeridos.push({
                  productoId: pp.data.id,
                  nombre: pp.data.nombre,
                  sku: pp.data.sku,
                  unidad: unidades.get(pp.data.unidad_id) ?? 'pza',
                  actual,
                  minimo,
                  pedir: faltante,
                });
              }
            }
            return sugeridos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'));
          }).subscribe({
            next: (lista) => {
              this.articulos.set(lista);
              this.cargando.set(false);
            },
          });
        })
        .catch(() => this.cargando.set(false));
    });
  }

  ajustar(productoId: string, delta: number): void {
    this.articulos.update((lista) =>
      lista.map((a) =>
        a.productoId === productoId ? { ...a, pedir: Math.max(0, a.pedir + delta) } : a,
      ),
    );
  }

  exportarCsv(): void {
    const activos = this.articulos().filter((a) => a.pedir > 0);
    descargarCsv(
      'lista-resurtido',
      ['Producto', 'SKU', 'Unidad', 'Existencia actual', 'Mínimo', 'Cantidad a pedir'],
      activos.map((a) => [a.nombre, a.sku ?? '', a.unidad, a.actual, a.minimo, a.pedir]),
    );
    this.aviso.set('Archivo CSV de resurtido descargado.');
  }

  async copiarPedido(): Promise<void> {
    const activos = this.articulos().filter((a) => a.pedir > 0);
    if (activos.length === 0) return;
    const negocio = this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'Mi negocio';
    const lineas = [
      `*Pedido de resurtido* · ${negocio}`,
      '',
      ...activos.map((a) => `- ${a.nombre}: ${a.pedir} ${a.unidad}`),
    ];
    try {
      await navigator.clipboard.writeText(lineas.join('\n'));
      this.copiado.set(true);
      this.aviso.set('Lista copiada. Pégala en el WhatsApp de tu proveedor.');
      setTimeout(() => this.copiado.set(false), 3000);
    } catch {
      this.aviso.set('No se pudo copiar automáticamente.');
    }
  }

  cerrar(): void {
    this.aviso.set('');
    this.cerrada.emit();
  }
}
