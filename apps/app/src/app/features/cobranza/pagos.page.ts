import { Component, computed, effect, inject, signal } from '@angular/core';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonList,
  IonItem,
  IonLabel,
  IonAvatar,
} from '@ionic/angular';
import { compararImportes, formatearImporte } from 'shared';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { PagosLocales } from '../../data/pagos-locales.js';
import type { PagoFilaLocal } from '../../data/pagos-locales.js';
import { AccesoService } from '../../core/acceso.service.js';
import { permiteCobrarLocal } from './acceso-cobro-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';
import { PagoFormularioPage } from './pago-formulario.page.js';
@Component({
  selector: 'nu-pagos',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonModal,
    IonSelect,
    IonSelectOption,
    IonList,
    IonItem,
    IonLabel,
    IonAvatar,
    EsqueletoListaComponent,
    MotionModalDirective,
    PagoFormularioPage,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
      ><main>
        <a class="volver" routerLink="/cobranza">
          <ion-icon name="chevron-back-outline" aria-hidden="true" />
          <span>{{ textos.titulo }}</span>
        </a>
        <header class="cabecera-cobranza">
          <div>
            <h1>{{ textos.historial }}</h1>
            <p class="ayuda subtitulo">
              Consulta recibos guardados, aplicaciones y saldo a favor, también sin conexión.
            </p>
          </div>
          <div class="acciones">
            @if (puedeCobrar()) {
              <ion-button (click)="abrirModalPago()">
                <ion-icon name="add-outline" slot="start" aria-hidden="true" />
                {{ textos.registrar }}
              </ion-button>
            }
            <ion-button fill="outline" (click)="actualizar()">
              <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
              {{ textos.actualizarLista }}
            </ion-button>
          </div>
        </header>
        <p class="meta-corte">
          Se guardan los últimos 90 días y los cobros con saldo a favor. Sincroniza para actualizar.
        </p>
        <div class="filtros">
          <ion-input
            [label]="textos.buscar"
            labelPlacement="stacked"
            fill="outline"
            type="search"
            [debounce]="300"
            [value]="q()"
            (ionInput)="buscar($event.detail.value ?? '')"
          /><ion-select
            [label]="textos.estado"
            labelPlacement="stacked"
            fill="outline"
            [value]="estado()"
            (ionChange)="filtrarEstado($event.detail.value)"
            ><ion-select-option value="">Todos</ion-select-option
            ><ion-select-option value="aplicado">Aplicado</ion-select-option
            ><ion-select-option value="cancelado">Cancelado</ion-select-option></ion-select
          >
        </div>
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        @if (cargando()) {
          <nu-esqueleto-lista />
        } @else {
          <p role="status">
            {{ filas().length }} {{ filas().length === 1 ? 'cobro' : 'cobros' }} en esta página
          </p>
          @if (!filas().length && !error()) {
            <p>No hay cobros con estos filtros.</p>
          }
          @if (!tabla()) {
            <div class="movil">
              <ion-list>
                @for (p of ordenadas(); track p.id) {
                  <ion-item [routerLink]="['/cobranza/pagos', p.id]" [detail]="true"
                    ><ion-avatar slot="start" aria-hidden="true">{{
                      iniciales(p.cliente_nombre)
                    }}</ion-avatar
                    ><ion-label
                      ><h2>{{ p.folio_recibo }}</h2>
                      <p>{{ p.cliente_nombre }}</p>
                      <p>
                        {{ fecha(p.fecha_pago) }} ·
                        {{ estadoTexto(p) }}
                      </p></ion-label
                    ><span class="numero" slot="end">{{ importe(p.monto) }}</span></ion-item
                  >
                }
              </ion-list>
            </div>
          } @else {
            <div class="escritorio" tabindex="0" role="region" aria-label="Historial de cobros">
              <table>
                <caption>
                  Recibos de esta página
                </caption>
                <thead>
                  <tr>
                    <th [attr.aria-sort]="direccion('folio_recibo')">
                      <button (click)="ordenar('folio_recibo')">Recibo</button>
                    </th>
                    <th [attr.aria-sort]="direccion('cliente_nombre')">
                      <button (click)="ordenar('cliente_nombre')">Cliente</button>
                    </th>
                    <th [attr.aria-sort]="direccion('fecha_pago')">
                      <button (click)="ordenar('fecha_pago')">Fecha</button>
                    </th>
                    <th>Estado</th>
                    <th class="numero" [attr.aria-sort]="direccion('monto')">
                      <button (click)="ordenar('monto')">Monto</button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of ordenadas(); track p.id) {
                    <tr>
                      <td>
                        <a [routerLink]="['/cobranza/pagos', p.id]">{{ p.folio_recibo }}</a>
                      </td>
                      <td>{{ p.cliente_nombre }}</td>
                      <td>{{ fecha(p.fecha_pago) }}</td>
                      <td>
                        <span class="estado" [class.cancelado]="p.estado === 'cancelado'">{{
                          estadoTexto(p)
                        }}</span>
                      </td>
                      <td class="numero">{{ importe(p.monto) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          <div class="acciones">
            <ion-button fill="outline" [disabled]="cursores().length < 2" (click)="anterior()"
              >Anterior</ion-button
            ><ion-button fill="outline" [disabled]="!siguiente()" (click)="avanzar()"
              >Siguiente</ion-button
            >
          </div>
        }
      </main></ion-content
    >
    <ion-modal
      nuMotionModal
      class="modal-pago"
      [attr.aria-label]="textos.registrar"
      [isOpen]="modalPagoAbierto()"
      (didDismiss)="cerrarModalPago()"
    >
      <ng-template>
        <div class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="wallet-outline" />
            </span>
            <div>
              <h2 class="nu-modal-titulo">{{ textos.registrar }}</h2>
              <p class="nu-modal-subtitulo">Captura el abono y aplícalo a notas pendientes</p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            (click)="cerrarModalPago()"
            aria-label="Cerrar"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </div>
        @if (modalPagoAbierto()) {
          <nu-pago-formulario [enModal]="true" />
        }
      </ng-template>
    </ion-modal>`,
})
export class PagosPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly acceso = inject(AccesoService);
  readonly q = signal('');
  readonly estado = signal('');
  readonly cursores = signal<Array<string | null>>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly filas = signal<PagoFilaLocal[]>([]);
  estadoTexto(p: PagoFilaLocal) {
    return p.revisar
      ? 'Pendiente por revisar'
      : p.pendiente
        ? 'Pendiente de enviar'
        : p.estado === 'aplicado'
          ? 'Aplicado'
          : 'Cancelado';
  }
  readonly error = signal('');
  readonly cargando = signal(true);
  private readonly revision = signal(0);
  readonly importe = formatearImporte;
  readonly puedeCobrar = computed(() => permiteCobrarLocal(this.acceso));
  readonly modalPagoAbierto = signal(false);
  abrirModalPago() {
    this.modalPagoAbierto.set(true);
  }
  cerrarModalPago() {
    if (!this.modalPagoAbierto()) return;
    this.modalPagoAbierto.set(false);
    this.actualizar();
  }
  readonly iniciales = (nombre: string) =>
    nombre
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();
  readonly fecha = fechaCobranza;
  readonly orden = signal<'folio_recibo' | 'cliente_nombre' | 'fecha_pago' | 'monto'>(
    'folio_recibo',
  );
  readonly descendente = signal(false);
  readonly ordenadas = computed(() =>
    [...this.filas()].sort(
      (a, b) =>
        (this.orden() === 'monto'
          ? compararImportes(a.monto, b.monto)
          : a[this.orden()].localeCompare(b[this.orden()], 'es-MX', { numeric: true })) *
          (this.descendente() ? -1 : 1) || a.id.localeCompare(b.id),
    ),
  );
  constructor() {
    effect((limpiar) => {
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      const q = this.q(),
        estado = this.estado(),
        cursor = this.cursores().at(-1);
      this.filas.set([]);
      this.siguiente.set(null);
      this.cargando.set(true);
      this.error.set('');
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      const fallo = () => {
        if (vivo) {
          this.filas.set([]);
          this.cargando.set(false);
          this.error.set(
            'No se pudieron abrir los pagos guardados. Revisa tu acceso y vuelve a sincronizar.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vivo) return;
          retirar = new PagosLocales(datos, this.acceso).observarLista(
            {
              limit: 50,
              ...(q ? { q } : {}),
              ...(estado === 'aplicado' || estado === 'cancelado' ? { estado } : {}),
              ...(cursor ? { cursor } : {}),
            },
            (d) => {
              if (!vivo) return;
              this.filas.set(d.filas);
              this.siguiente.set(d.siguiente_cursor);
              this.cargando.set(false);
              this.error.set(
                d.disponible ? '' : 'Sincroniza para descargar los recibos de este dispositivo.',
              );
            },
            fallo,
          );
        })
        .catch(fallo);
    });
  }
  actualizar() {
    this.sync.sincronizarAhora();
    this.revision.update((n) => n + 1);
  }
  ionViewWillEnter() {
    this.actualizar();
  }
  buscar(q: string) {
    this.cursores.set([null]);
    this.q.set(q);
  }
  filtrarEstado(e: unknown) {
    if (e === '' || e === 'aplicado' || e === 'cancelado') {
      this.cursores.set([null]);
      this.estado.set(e);
    }
  }
  avanzar() {
    const c = this.siguiente();
    if (c) this.cursores.update((v) => [...v, c]);
  }
  anterior() {
    if (this.cursores().length > 1) this.cursores.update((v) => v.slice(0, -1));
  }
  ordenar(c: ReturnType<PagosPage['orden']>) {
    this.descendente.set(this.orden() === c ? !this.descendente() : false);
    this.orden.set(c);
  }
  direccion(c: ReturnType<PagosPage['orden']>) {
    return this.orden() === c ? (this.descendente() ? 'descending' : 'ascending') : 'none';
  }
}
