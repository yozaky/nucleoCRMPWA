import { Component, computed, effect, inject, signal } from '@angular/core';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { permiteCobrarLocal } from './acceso-cobro-local.js';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonList,
  IonItem,
  IonLabel,
  IonAvatar,
} from '@ionic/angular';
import {
  cobranzaResumenSchema,
  cobranzaVencidasSchema,
  formatearImporteAgregado,
  compararImportesAgregados,
  type CobranzaResumen,
  type CobranzaVencidas,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import {
  MotionCascadaDirective,
  MotionEntradaDirective,
  MotionModalDirective,
} from '../../shared/motion-ui.js';
import { PagoFormularioPage } from './pago-formulario.page.js';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
@Component({
  selector: 'nu-cobranza',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonModal,
    IonSegment,
    IonSegmentButton,
    IonList,
    IonItem,
    IonLabel,
    IonAvatar,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    MotionCascadaDirective,
    MotionModalDirective,
    PagoFormularioPage,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
      ><main>
        <header class="cabecera-cobranza" nuMotionEntrada>
          <div class="cabecera-identidad">
            <span class="modulo-icono" aria-hidden="true">
              <ion-icon name="wallet-outline" />
            </span>
            <div>
              <div class="titulo-linea">
                <h1>{{ textos.titulo }}</h1>
                @if (resumen(); as r) {
                  <span class="chip-corte">Al {{ fecha(r.fecha_corte) }}</span>
                }
              </div>
              <p class="ayuda subtitulo">
                Consulta lo pendiente, los vencimientos y los cobros sin aplicar.
                @if (resumen()?.alcance === 'propios') {
                  Solo tus documentos y cobros.
                }
              </p>
            </div>
          </div>
          <div class="acciones">
            @if (puedeCobrar()) {
              <ion-button (click)="abrirModalPago()">
                <ion-icon name="add-outline" slot="start" aria-hidden="true" />
                {{ textos.registrar }}
              </ion-button>
            }
            <a routerLink="/cobranza/hoy">
              <ion-icon name="notifications-outline" aria-hidden="true" />
              <span>Cobros de hoy</span>
            </a>
            <a routerLink="/cobranza/pagos">
              <ion-icon name="receipt-outline" aria-hidden="true" />
              <span>{{ textos.historial }}</span>
            </a>
            <ion-button fill="outline" (click)="actualizar()">
              <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
              Sincronizar
            </ion-button>
          </div>
        </header>
        @if (error(); as mensaje) {
          <div role="alert">
            <p>{{ mensaje }}</p>
            <ion-button fill="outline" [disabled]="cargando()" (click)="actualizar()"
              >Reintentar</ion-button
            >
          </div>
        }
        @if (resumen(); as r) {
          <div class="resumen-cobranza" nuMotionCascada>
            <div class="kpi-cobranza kpi-principal">
              <div class="kpi-top">
                <span class="kpi-label">Saldo de notas emitidas</span>
                <span class="kpi-icono" aria-hidden="true"><ion-icon name="wallet-outline" /></span>
              </div>
              <p class="kpi-valor numero">{{ importe(r.total_notas_pendientes) }}</p>
              <span class="kpi-sub">Total pendiente por cobrar</span>
            </div>
            <div class="kpi-cobranza" [class.kpi-alerta]="positivo(r.total_vencido)">
              <div class="kpi-top">
                <span class="kpi-label">Saldo vencido de notas</span>
                <span
                  class="kpi-icono"
                  [class.kpi-icono-alerta]="positivo(r.total_vencido)"
                  aria-hidden="true"
                >
                  <ion-icon name="alert-circle-outline" />
                </span>
              </div>
              <p class="kpi-valor numero" [class.vencido]="positivo(r.total_vencido)">
                {{ importe(r.total_vencido) }}
              </p>
              <span class="kpi-sub">Documentos con fecha vencida</span>
            </div>
            <div class="kpi-cobranza">
              <div class="kpi-top">
                <span class="kpi-label">{{ textos.sinAplicar }}</span>
                <span class="kpi-icono" aria-hidden="true">
                  <ion-icon name="checkmark-circle-outline" />
                </span>
              </div>
              <p class="kpi-valor numero">{{ importe(r.saldo_a_favor) }}</p>
              <span class="kpi-sub">Saldo a favor disponible</span>
            </div>
            <div class="kpi-cobranza">
              <div class="kpi-top">
                <span class="kpi-label">Saldo de clientes</span>
                <span class="kpi-icono" aria-hidden="true"><ion-icon name="people-outline" /></span>
              </div>
              <p class="kpi-valor numero" [class.negativo]="r.saldo_clientes.startsWith('-')">
                {{ importe(r.saldo_clientes) }}
              </p>
              <span class="kpi-sub">Saldo neto vigente</span>
            </div>
          </div>
        }
        <div class="barra-cobranza">
          <ion-input
            label="Buscar cliente en cobros"
            labelPlacement="stacked"
            fill="outline"
            type="search"
            [debounce]="300"
            [value]="q()"
            (ionInput)="buscar($event.detail.value ?? '')"
          />
          <ion-segment
            aria-label="Vista de cobros"
            [value]="vista()"
            (ionChange)="cambiarVista($event.detail.value)"
            ><ion-segment-button value="clientes">Clientes</ion-segment-button
            ><ion-segment-button value="vencidas">Notas vencidas</ion-segment-button></ion-segment
          >
        </div>
        @if (cargando()) {
          <nu-esqueleto-lista />
        } @else if (vista() === 'clientes') {
          <h2>Saldos por cliente</h2>
          <p role="status">
            {{ clientes().length }} {{ clientes().length === 1 ? 'cliente' : 'clientes' }} en esta
            página
          </p>
          <p class="ayuda">Un saldo negativo representa saldo a favor.</p>
          @if (!tabla()) {
            <div class="movil">
              <ion-list>
                @for (c of ordenados(); track c.id) {
                  <ion-item [routerLink]="['/cobranza/clientes', c.id]" [detail]="true"
                    ><ion-avatar slot="start" aria-hidden="true">{{
                      iniciales(c.nombre)
                    }}</ion-avatar
                    ><ion-label
                      ><h2>{{ c.nombre }}</h2>
                      <p>
                        {{ c.notas_pendientes }} notas con saldo ·
                        <span [class.vencido]="c.notas_vencidas > 0"
                          >{{ c.notas_vencidas }} vencidas</span
                        >
                      </p></ion-label
                    ><span slot="end" class="numero" [class.negativo]="c.saldo.startsWith('-')">{{
                      importe(c.saldo)
                    }}</span></ion-item
                  >
                }
              </ion-list>
            </div>
          } @else {
            <div class="escritorio" tabindex="0" role="region" aria-label="Saldos por cliente">
              <table>
                <caption>
                  Saldos del alcance consultado
                </caption>
                <thead>
                  <tr>
                    <th [attr.aria-sort]="direccion('nombre')">
                      <button (click)="ordenar('nombre')">Cliente</button>
                    </th>
                    <th class="numero" [attr.aria-sort]="direccion('saldo')">
                      <button (click)="ordenar('saldo')">Saldo</button>
                    </th>
                    <th class="numero" [attr.aria-sort]="direccion('saldo_vencido')">
                      <button (click)="ordenar('saldo_vencido')">Vencido</button>
                    </th>
                    <th class="numero">Notas con saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of ordenados(); track c.id) {
                    <tr>
                      <td>
                        <a class="celda-cliente" [routerLink]="['/cobranza/clientes', c.id]">
                          <span class="mini-avatar" aria-hidden="true">{{
                            iniciales(c.nombre)
                          }}</span>
                          <span>{{ c.nombre }}</span>
                        </a>
                      </td>
                      <td class="numero" [class.negativo]="c.saldo.startsWith('-')">
                        {{ importe(c.saldo) }}
                      </td>
                      <td class="numero" [class.vencido]="positivo(c.saldo_vencido)">
                        {{ importe(c.saldo_vencido) }}
                      </td>
                      <td class="numero">{{ c.notas_pendientes }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @if (!clientes().length && !error()) {
            <p>No hay clientes con estos filtros.</p>
          }
        } @else {
          <h2>Notas vencidas</h2>
          <p role="status">{{ vencidas().length }} notas vencidas en esta página</p>
          @if (tabla() && vencidas().length) {
            <div class="escritorio" tabindex="0" role="region" aria-label="Notas vencidas">
              <table>
                <caption class="sr-only">
                  Notas vencidas de esta página
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Folio</th>
                    <th scope="col">Cliente</th>
                    <th scope="col">Vencimiento</th>
                    <th scope="col" class="numero">Días de atraso</th>
                    <th scope="col" class="numero">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (n of vencidas(); track n.id) {
                    <tr>
                      <th scope="row">
                        <a [routerLink]="['/cobranza/clientes', n.cliente_id]">{{ n.folio }}</a>
                      </th>
                      <td>{{ n.cliente_nombre }}</td>
                      <td>{{ fecha(n.fecha_vencimiento) }}</td>
                      <td class="numero">{{ n.dias_vencidos }}</td>
                      <td class="numero">{{ importe(n.saldo) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else if (!tabla() && vencidas().length) {
            <ion-list aria-label="Notas vencidas">
              @for (n of vencidas(); track n.id) {
                <ion-item [routerLink]="['/cobranza/clientes', n.cliente_id]" [detail]="true"
                  ><ion-label
                    ><h2>{{ n.folio }} · {{ n.cliente_nombre }}</h2>
                    <p class="vencido">
                      Vencida desde {{ fecha(n.fecha_vencimiento) }} · {{ n.dias_vencidos }} días
                    </p></ion-label
                  ><span slot="end" class="numero">{{ importe(n.saldo) }}</span></ion-item
                >
              }
            </ion-list>
          }
          @if (!vencidas().length && !error()) {
            <p>No hay notas vencidas con estos filtros.</p>
          }
        }
        @if (cursores().length > 1 || siguiente()) {
          <div class="acciones">
            <ion-button
              fill="outline"
              [disabled]="cargando() || cursores().length < 2"
              (click)="anterior()"
              >Anterior</ion-button
            ><ion-button fill="outline" [disabled]="cargando() || !siguiente()" (click)="avanzar()"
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
export class CobranzaPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly q = signal('');
  readonly vista = signal<'clientes' | 'vencidas'>('clientes');
  readonly cursores = signal<Array<string | null>>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly resumen = signal<CobranzaResumen | null>(null);
  readonly clientes = signal<CobranzaResumen['datos']>([]);
  readonly vencidas = signal<CobranzaVencidas['datos']>([]);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly modalPagoAbierto = signal(false);
  private readonly revision = signal(0);
  readonly importe = formatearImporteAgregado;
  readonly fecha = fechaCobranza;
  /** Cierto cuando el importe agregado es mayor que cero (comparación exacta). */
  readonly positivo = (v: string) => compararImportesAgregados(v, '0.00') > 0;
  readonly iniciales = (n: string) =>
    n
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();
  readonly puedeCobrar = computed(() => permiteCobrarLocal(this.acceso));
  abrirModalPago() {
    this.modalPagoAbierto.set(true);
  }
  cerrarModalPago() {
    if (!this.modalPagoAbierto()) return;
    this.modalPagoAbierto.set(false);
    this.actualizar();
  }
  readonly orden = signal<'nombre' | 'saldo' | 'saldo_vencido'>('nombre');
  readonly descendente = signal(false);
  readonly ordenados = computed(() =>
    [...this.clientes()].sort(
      (a, b) =>
        (this.orden() === 'nombre'
          ? a.nombre.localeCompare(b.nombre, 'es-MX')
          : compararImportesAgregados(a[this.orden()], b[this.orden()])) *
          (this.descendente() ? -1 : 1) || a.id.localeCompare(b.id),
    ),
  );
  constructor() {
    effect((limpiar) => {
      this.revision();
      const sesion = this.acceso.sesion(),
        red = this.red.enLinea(),
        q = this.q(),
        vista = this.vista(),
        cursor = this.cursores().at(-1);
      this.error.set('');
      this.resumen.set(null);
      this.clientes.set([]);
      this.vencidas.set([]);
      this.siguiente.set(null);
      if (!sesion || !red) {
        this.resumen.set(null);
        this.clientes.set([]);
        this.vencidas.set([]);
        this.cargando.set(false);
        this.error.set('Conéctate a internet para consultar la cobranza.');
        return;
      }
      this.cargando.set(true);
      const params = { limit: 50, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) };
      const falla = (e: unknown) => {
        this.resumen.set(null);
        this.clientes.set([]);
        this.vencidas.set([]);
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo consultar la cobranza. Vuelve a intentar.',
        );
        this.cargando.set(false);
      };
      const a = this.api
        .request('GET', '/cobranza/resumen', cobranzaResumenSchema, {
          silenciosa: true,
          params: vista === 'clientes' ? params : { limit: 50, ...(q ? { q } : {}) },
        })
        .subscribe({
          next: (d) => {
            this.resumen.set(d);
            if (vista === 'clientes') {
              this.clientes.set(d.datos);
              this.siguiente.set(d.siguiente_cursor);
              this.cargando.set(false);
            }
          },
          error: falla,
        });
      const b =
        vista === 'vencidas'
          ? this.api
              .request('GET', '/cobranza/vencidas', cobranzaVencidasSchema, {
                silenciosa: true,
                params,
              })
              .subscribe({
                next: (d) => {
                  this.vencidas.set(d.datos);
                  this.siguiente.set(d.siguiente_cursor);
                  this.cargando.set(false);
                },
                error: falla,
              })
          : null;
      limpiar(() => {
        a.unsubscribe();
        b?.unsubscribe();
      });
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
  cambiarVista(v: unknown) {
    if (v === 'clientes' || v === 'vencidas') {
      this.cursores.set([null]);
      this.vista.set(v);
    }
  }
  avanzar() {
    const c = this.siguiente();
    if (c) this.cursores.update((v) => [...v, c]);
  }
  anterior() {
    if (this.cursores().length > 1) this.cursores.update((v) => v.slice(0, -1));
  }
  ordenar(c: ReturnType<CobranzaPage['orden']>) {
    this.descendente.set(this.orden() === c ? !this.descendente() : false);
    this.orden.set(c);
  }
  direccion(c: ReturnType<CobranzaPage['orden']>) {
    return this.orden() === c ? (this.descendente() ? 'descending' : 'ascending') : 'none';
  }
  nombreZonaHoraria(zona: string): string {
    const nombres: Record<string, string> = {
      'America/Mexico_City': 'Hora del Centro (Ciudad de México)',
      'America/Cancun': 'Hora del Este (Cancún)',
      'America/Chihuahua': 'Hora de la Montaña (Chihuahua)',
      'America/Tijuana': 'Hora del Pacífico (Tijuana)',
      'America/Mazatlan': 'Hora de la Montaña (Mazatlán)',
    };
    return nombres[zona] ?? zona;
  }
}
