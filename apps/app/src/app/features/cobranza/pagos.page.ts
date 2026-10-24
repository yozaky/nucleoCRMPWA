import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonList,
  IonItem,
  IonLabel,
  IonAvatar,
} from '@ionic/angular';
import { pagosListaSchema, compararImportes, formatearImporte, type PagoRespuesta } from 'shared';
import { fechaCobranza } from './presentacion-cobranza.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-pagos',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonList,
    IonItem,
    IonLabel,
    IonAvatar,
    EsqueletoListaComponent,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
    ><main>
      <a routerLink="/cobranza">Cobranza</a>
      <h1>Pagos</h1>
      <p class="ayuda">Consulta recibos, aplicaciones y saldo a favor.</p>
      <div class="acciones">
        @if (puedeCobrar()) {
          <ion-button routerLink="/cobranza/pagos/nuevo">Registrar pago</ion-button>
        }
        <ion-button fill="outline" (click)="actualizar()">Actualizar pagos</ion-button>
      </div>
      <div class="filtros">
        <ion-input
          label="Buscar pagos"
          labelPlacement="stacked"
          fill="outline"
          type="search"
          [debounce]="300"
          [value]="q()"
          (ionInput)="buscar($event.detail.value ?? '')"
        /><ion-select
          label="Estado del pago"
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
          {{ filas().length }} {{ filas().length === 1 ? 'pago' : 'pagos' }} en esta página
        </p>
        @if (!filas().length && !error()) {
          <p>No hay pagos con estos filtros.</p>
        }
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
                    {{ p.estado === 'aplicado' ? 'Aplicado' : 'Cancelado' }}
                  </p></ion-label
                ><span class="numero" slot="end">{{ importe(p.monto) }}</span></ion-item
              >
            }
          </ion-list>
        </div>
        <div class="escritorio">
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
                  <td>{{ p.estado === 'aplicado' ? 'Aplicado' : 'Cancelado' }}</td>
                  <td class="numero">{{ importe(p.monto) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <div class="acciones">
          <ion-button fill="outline" [disabled]="cursores().length < 2" (click)="anterior()"
            >Anterior</ion-button
          ><ion-button fill="outline" [disabled]="!siguiente()" (click)="avanzar()"
            >Siguiente</ion-button
          >
        </div>
      }
    </main></ion-content
  >`,
})
export class PagosPage {
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly q = signal('');
  readonly estado = signal('');
  readonly cursores = signal<Array<string | null>>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly filas = signal<PagoRespuesta[]>([]);
  readonly error = signal('');
  readonly cargando = signal(true);
  private readonly revision = signal(0);
  readonly importe = formatearImporte;
  readonly puedeCobrar = computed(
    () =>
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true }),
  );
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
      const sesion = this.acceso.sesion(),
        red = this.red.enLinea(),
        q = this.q(),
        estado = this.estado(),
        cursor = this.cursores().at(-1);
      if (!sesion || !red) {
        this.filas.set([]);
        this.cargando.set(false);
        this.error.set('Conéctate a internet para consultar los pagos.');
        return;
      }
      this.cargando.set(true);
      this.error.set('');
      const s = this.api
        .request('GET', '/pagos', pagosListaSchema, {
          silenciosa: true,
          params: {
            limit: 50,
            ...(q ? { q } : {}),
            ...(estado ? { estado } : {}),
            ...(cursor ? { cursor } : {}),
          },
        })
        .subscribe({
          next: (d) => {
            this.filas.set(d.datos);
            this.siguiente.set(d.siguiente_cursor);
            this.cargando.set(false);
          },
          error: (e: unknown) => {
            this.filas.set([]);
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudieron consultar los pagos. Actualiza para volver a intentar.',
            );
            this.cargando.set(false);
          },
        });
      limpiar(() => s.unsubscribe());
    });
  }
  actualizar() {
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
