import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonInput, IonModal } from '@ionic/angular';
import { formatearImporte, notaVentaCrearEntradaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';
import type { ClienteOpcion } from './cotizacion-cabecera.component.js';
import { NotasVentaComandos } from './notas-venta-comandos.js';
import { partidaDesdeProducto, type ProductoParaCotizar } from './producto-cotizacion.js';

interface LineaRapida {
  readonly producto: ProductoParaCotizar;
  readonly cantidad: number;
}

@Component({
  selector: 'nu-venta-rapida-modal',
  standalone: true,
  imports: [IonButton, IonContent, IonIcon, IonInput, IonModal, MotionModalDirective],
  providers: [NotasVentaComandos],
  template: `
    <ion-modal
      nuMotionModal
      class="nu-modal-formulario modal-venta-rapida"
      aria-label="Venta rápida de mostrador"
      [isOpen]="abierto()"
      [backdropDismiss]="!guardando()"
      (didDismiss)="cerrarModal()"
    >
      <ng-template>
        <header class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="receipt-outline" />
            </span>
            <div>
              <h2 class="nu-modal-titulo">Venta rápida</h2>
              <p class="nu-modal-subtitulo">
                Elige cliente, suma productos y genera la nota al instante.
              </p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            aria-label="Cerrar venta rápida"
            [disabled]="guardando()"
            (click)="cerrarModal()"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </header>

        <ion-content>
          <div class="nu-modal-cuerpo cuerpo-rapido">
            @if (error()) {
              <p class="aviso-error" role="alert">{{ error() }}</p>
            }

            <section class="nu-modal-seccion bloque">
              <div class="fila-titulo">
                <h3>1. Cliente y pago</h3>
                <div class="seg-pago" role="group" aria-label="Condición de pago">
                  <button
                    type="button"
                    [attr.aria-pressed]="condicion() === 'contado'"
                    [disabled]="guardando()"
                    (click)="condicion.set('contado')"
                  >
                    Contado
                  </button>
                  <button
                    type="button"
                    [attr.aria-pressed]="condicion() === 'credito'"
                    [disabled]="guardando()"
                    (click)="condicion.set('credito')"
                  >
                    Crédito
                  </button>
                </div>
              </div>

              <ion-input
                label="Buscar cliente"
                labelPlacement="stacked"
                fill="outline"
                type="search"
                placeholder="Escribe nombre o teléfono…"
                [debounce]="200"
                [value]="filtroCliente()"
                [disabled]="guardando()"
                (ionInput)="buscarClientes($event.detail.value ?? '')"
              />

              <div class="chips-clientes" role="group" aria-label="Clientes disponibles">
                @for (c of clientes(); track c.id) {
                  <button
                    type="button"
                    class="chip-cliente"
                    [attr.aria-pressed]="clienteId() === c.id"
                    [disabled]="guardando()"
                    (click)="clienteId.set(c.id)"
                  >
                    {{ c.nombre }}
                  </button>
                }
                @if (!cargandoClientes() && clientes().length === 0) {
                  <p class="ayuda">Sin clientes disponibles en el dispositivo.</p>
                }
              </div>
            </section>

            <section class="nu-modal-seccion bloque">
              <h3>2. Productos</h3>
              <ion-input
                label="Buscar producto"
                labelPlacement="stacked"
                fill="outline"
                type="search"
                placeholder="Nombre o código…"
                [debounce]="200"
                [value]="filtroProducto()"
                [disabled]="guardando()"
                (ionInput)="buscarProductos($event.detail.value ?? '')"
              />

              <ul class="lista-productos" role="list">
                @for (p of productos(); track p.id) {
                  <li class="fila-producto">
                    <div class="prod-info">
                      <strong>{{ p.nombre }}</strong>
                      <span class="prod-meta numero">
                        {{ importe(p.precio) }} / {{ p.unidad }}
                      </span>
                    </div>
                    <div class="prod-controles">
                      @if (cantidadDe(p.id) > 0) {
                        <button
                          type="button"
                          class="btn-cant"
                          [attr.aria-label]="'Quitar uno de ' + p.nombre"
                          [disabled]="guardando()"
                          (click)="cambiarCantidad(p, -1)"
                        >
                          -
                        </button>
                        <span class="cant numero">{{ cantidadDe(p.id) }}</span>
                      }
                      <button
                        type="button"
                        class="btn-cant sumar"
                        [attr.aria-label]="'Agregar ' + p.nombre"
                        [disabled]="guardando()"
                        (click)="cambiarCantidad(p, 1)"
                      >
                        +
                      </button>
                    </div>
                  </li>
                }
                @if (!cargandoProductos() && productos().length === 0) {
                  <li class="ayuda">No se encontraron productos disponibles.</li>
                }
              </ul>
            </section>
          </div>
        </ion-content>

        <footer class="nu-modal-pie pie-rapido">
          <div class="resumen-total">
            <span class="total-etiqueta">Total estimado ({{ totalPiezas() }})</span>
            <strong class="total-cifra numero">{{ importe(totalEstimado().toFixed(2)) }}</strong>
          </div>
          <div class="pie-botones">
            <ion-button
              type="button"
              fill="outline"
              [disabled]="guardando()"
              (click)="cerrarModal()"
            >
              Cancelar
            </ion-button>
            <ion-button
              type="button"
              [disabled]="guardando() || !clienteId() || lineas().length === 0"
              (click)="guardar()"
            >
              {{ guardando() ? 'Creando…' : 'Crear y abrir nota' }}
            </ion-button>
          </div>
        </footer>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .cuerpo-rapido {
      display: grid;
      gap: 14px;
    }
    .bloque {
      display: grid;
      gap: 12px;
    }
    .fila-titulo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    h3 {
      margin: 0;
      font-size: var(--nu-font-16);
      font-weight: 600;
      color: var(--nu-primary);
    }
    .seg-pago {
      display: inline-flex;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
    }
    .seg-pago button {
      min-height: 36px;
      padding: 0 14px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--nu-text-muted);
      font: inherit;
      font-size: var(--nu-font-12);
      font-weight: 600;
      cursor: pointer;
    }
    .seg-pago button[aria-pressed='true'] {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
    }
    .chips-clientes {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      max-height: 92px;
      overflow-y: auto;
    }
    .chip-cliente {
      min-height: 36px;
      padding: 0 14px;
      border-radius: 999px;
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface-2);
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-14);
      font-weight: 500;
      cursor: pointer;
    }
    .chip-cliente[aria-pressed='true'] {
      background: var(--nu-primary);
      border-color: var(--nu-primary);
      color: var(--nu-on-primary);
      font-weight: 600;
    }
    .lista-productos {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
      max-height: 220px;
      overflow-y: auto;
    }
    .fila-producto {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
    }
    .prod-info {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .prod-info strong {
      font-size: var(--nu-font-14);
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .prod-meta {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .prod-controles {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .btn-cant {
      display: inline-grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      border-radius: 50%;
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface);
      color: var(--nu-text);
      font-size: 18px;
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
    .pie-rapido {
      justify-content: space-between;
    }
    .resumen-total {
      display: grid;
      gap: 2px;
    }
    .total-etiqueta {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .total-cifra {
      font-size: var(--nu-font-20);
      font-weight: 600;
      color: var(--nu-primary);
    }
    .pie-botones {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .numero {
      font-variant-numeric: tabular-nums;
    }
    .ayuda {
      margin: 0;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .aviso-error {
      margin: 0;
      padding: 12px 14px;
      border-radius: var(--oui-rc);
      border-inline-start: 4px solid var(--nu-danger);
      background: var(--nu-danger-soft);
      color: var(--nu-danger);
      font-size: var(--nu-font-14);
    }
  `,
})
export class VentaRapidaModalComponent {
  private readonly acceso = inject(AccesoService);
  private readonly comandos = inject(NotasVentaComandos);
  private readonly router = inject(Router);

  readonly abierto = input(false);
  readonly clienteInicialId = input('');
  readonly cerrada = output<void>();
  readonly importe = (valor: string) => formatearImporte(valor, this.acceso.moneda());

  readonly clientes = signal<readonly ClienteOpcion[]>([]);
  readonly productos = signal<readonly ProductoParaCotizar[]>([]);
  readonly filtroCliente = signal('');
  readonly filtroProducto = signal('');
  readonly cargandoClientes = signal(false);
  readonly cargandoProductos = signal(false);
  readonly clienteId = signal('');
  readonly condicion = signal<'contado' | 'credito'>('contado');
  readonly lineas = signal<readonly LineaRapida[]>([]);
  readonly guardando = signal(false);
  readonly error = signal('');

  readonly totalPiezas = computed(() => this.lineas().reduce((acc, l) => acc + l.cantidad, 0));
  readonly totalEstimado = computed(() =>
    this.lineas().reduce((acc, l) => acc + (parseFloat(l.producto.precio) || 0) * l.cantidad, 0),
  );

  constructor() {
    effect(() => {
      if (this.abierto()) {
        this.error.set('');
        this.lineas.set([]);
        const inicial = this.clienteInicialId().trim();
        this.clienteId.set(inicial);
        void this.buscarClientes('');
        void this.buscarProductos('');
      }
    });
  }

  async buscarClientes(q: string): Promise<void> {
    this.filtroCliente.set(q);
    this.cargandoClientes.set(true);
    try {
      const lista = await this.comandos.clientes(q);
      const inicial = this.clienteInicialId().trim();
      const ordenada =
        inicial && lista.some((c) => c.id === inicial)
          ? [lista.find((c) => c.id === inicial)!, ...lista.filter((c) => c.id !== inicial)]
          : lista;
      this.clientes.set(ordenada.slice(0, 15));
      if (!this.clienteId() && ordenada.length > 0) {
        this.clienteId.set(ordenada[0]!.id);
      }
    } catch {
      this.error.set('No se pudieron cargar los clientes locales.');
    } finally {
      this.cargandoClientes.set(false);
    }
  }

  async buscarProductos(q: string): Promise<void> {
    this.filtroProducto.set(q);
    this.cargandoProductos.set(true);
    try {
      const res = await this.comandos.productos(q, null);
      this.productos.set(res.datos.slice(0, 25));
    } catch {
      this.error.set('No se pudieron cargar los productos locales.');
    } finally {
      this.cargandoProductos.set(false);
    }
  }

  cantidadDe(productoId: string): number {
    return this.lineas().find((l) => l.producto.id === productoId)?.cantidad ?? 0;
  }

  cambiarCantidad(producto: ProductoParaCotizar, delta: number): void {
    const actuales = [...this.lineas()];
    const idx = actuales.findIndex((l) => l.producto.id === producto.id);
    if (idx === -1 && delta > 0) {
      actuales.push({ producto, cantidad: 1 });
    } else if (idx >= 0) {
      const siguiente = actuales[idx]!.cantidad + delta;
      if (siguiente <= 0) actuales.splice(idx, 1);
      else actuales[idx] = { producto, cantidad: siguiente };
    }
    this.lineas.set(actuales);
  }

  async guardar(): Promise<void> {
    if (this.guardando() || !this.clienteId() || this.lineas().length === 0) return;
    this.guardando.set(true);
    this.error.set('');
    try {
      const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';
      const hoy = diaEnZona(new Date().toISOString(), zona);
      const partidas = this.lineas().map((l, orden) => ({
        ...partidaDesdeProducto(l.producto),
        cantidad: String(l.cantidad),
        orden,
      }));
      const entrada = notaVentaCrearEntradaSchema.parse({
        moneda: this.acceso.moneda(),
        cliente_id: this.clienteId(),
        fecha_emision: hoy,
        condicion_pago: this.condicion(),
        notas: 'Venta rápida',
        partidas,
      });
      const creada = await this.comandos.guardar(entrada, null);
      this.cerrarModal();
      await this.router.navigate(['/ventas/notas-venta', creada.id]);
    } catch (e) {
      this.error.set(
        e instanceof Error ? e.message : 'No se pudo crear la nota de venta. Vuelve a intentar.',
      );
    } finally {
      this.guardando.set(false);
    }
  }

  cerrarModal(): void {
    if (this.guardando()) return;
    this.cerrada.emit();
  }
}
