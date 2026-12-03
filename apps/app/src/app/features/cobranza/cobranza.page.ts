import { Component, computed, effect, inject, signal } from '@angular/core';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { permiteCobrarLocal } from './acceso-cobro-local.js';
import { Router, RouterLink } from '@angular/router';
import { forkJoin, map, of } from 'rxjs';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonList,
  IonItem,
  IonLabel,
  IonAvatar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { downloadOutline } from 'ionicons/icons';
import {
  cobranzaResumenSchema,
  cobranzaVencidasSchema,
  formatearImporteAgregado,
  compararImportesAgregados,
  MONEDAS_NEGOCIO,
  monedaNegocioSchema,
  type MonedaNegocio,
  type CobranzaResumen,
  type CobranzaVencidas,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { observarCobranzaLocal } from '../../data/cobranza-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { descargarCsv } from '../../shared/exportar-csv.js';
import { MotionCascadaDirective, MotionEntradaDirective } from '../../shared/motion-ui.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { RecordatorioWhatsappComponent } from './recordatorio-whatsapp.component.js';
@Component({
  selector: 'nu-cobranza',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonList,
    IonItem,
    IonLabel,
    IonAvatar,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    MotionCascadaDirective,
    RecordatorioWhatsappComponent,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
    ><main class="nu-campos-tonales">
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
            <p class="ayuda subtitulo" [attr.role]="soloLocal() ? 'status' : null">
              @if (soloLocal()) {
                Datos de la última sincronización de este dispositivo. Se actualizan al volver la
                conexión.
                @if (resumen()?.alcance === 'propios') {
                  Solo tus documentos y cobros.
                }
              } @else {
                Consulta lo pendiente, los vencimientos y los cobros sin aplicar.
                @if (resumen()?.alcance === 'propios') {
                  Solo tus documentos y cobros.
                }
              }
            </p>
          </div>
        </div>
        <div class="acciones acciones-cobros">
          @if (puedeCobrar()) {
            <ion-button class="accion-registrar" (click)="abrirModalPago()">
              <ion-icon name="add-outline" slot="start" aria-hidden="true" />
              {{ textos.registrar }}
            </ion-button>
          }
          @if (!soloLocal()) {
            <a routerLink="/cobranza/hoy">
              <ion-icon name="notifications-outline" aria-hidden="true" />
              <span>Cobros de hoy</span>
            </a>
          }
          <a routerLink="/cobranza/pagos">
            <ion-icon name="receipt-outline" aria-hidden="true" />
            <span>{{ textos.historial }}</span>
          </a>
          @if (
            puedeExportar() &&
            !soloLocal() &&
            !cargando() &&
            ((vista() === 'clientes' && ordenados().length > 0) ||
              (vista() === 'vencidas' && vencidasFiltradas().length > 0))
          ) {
            <ion-button fill="outline" (click)="exportarCsv()">
              <ion-icon name="download-outline" slot="start" aria-hidden="true" />
              Exportar CSV
            </ion-button>
          }
          @if (!soloLocal()) {
            <ion-button fill="outline" (click)="actualizar()">
              <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
              Sincronizar
            </ion-button>
          }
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
            <span class="kpi-sub">{{
              soloLocal() ? 'Saldo neto sincronizado' : 'Saldo neto vigente'
            }}</span>
          </div>
        </div>
      }
      @if (!soloLocal() || resumen() || cargando()) {
        <div class="barra-cobranza">
          <ion-select
            label="Moneda"
            labelPlacement="stacked"
            fill="outline"
            [value]="moneda()"
            (ionChange)="seleccionarMoneda($event.detail.value)"
          >
            @for (m of monedas; track m) {
              <ion-select-option [value]="m">{{ m }}</ion-select-option>
            }
          </ion-select>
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
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      } @else if (resumen() && vista() === 'clientes') {
        <h2>Saldos por cliente</h2>
        <div class="chips-filtro" role="group" aria-label="Filtrar clientes por estado de cuenta">
          <button
            type="button"
            class="chip-semaforo"
            [attr.aria-pressed]="filtroEstadoCliente() === 'todos'"
            (click)="filtroEstadoCliente.set('todos')"
          >
            Todos ({{ clientes().length }})
          </button>
          <button
            type="button"
            class="chip-semaforo peligro"
            [attr.aria-pressed]="filtroEstadoCliente() === 'vencido'"
            (click)="filtroEstadoCliente.set('vencido')"
          >
            Con vencido ({{ conteoClientes().vencido }})
          </button>
          <button
            type="button"
            class="chip-semaforo exito"
            [attr.aria-pressed]="filtroEstadoCliente() === 'corriente'"
            (click)="filtroEstadoCliente.set('corriente')"
          >
            Al corriente ({{ conteoClientes().corriente }})
          </button>
          <button
            type="button"
            class="chip-semaforo neutro"
            [attr.aria-pressed]="filtroEstadoCliente() === 'favor'"
            (click)="filtroEstadoCliente.set('favor')"
          >
            Saldo a favor ({{ conteoClientes().favor }})
          </button>
        </div>
        <p role="status">
          {{ ordenados().length }} {{ ordenados().length === 1 ? 'cliente' : 'clientes' }} en esta
          página
        </p>
        <p class="ayuda">Un saldo negativo representa saldo a favor.</p>
        @if (!tabla()) {
          <div class="movil" role="list" aria-label="Saldos por cliente">
            @for (c of ordenados(); track c.id) {
              <div role="listitem">
                <ion-item
                  [routerLink]="['/cobranza/clientes', c.id]"
                  [queryParams]="{ moneda: moneda() }"
                  [detail]="true"
                  ><ion-avatar slot="start" aria-hidden="true">{{ iniciales(c.nombre) }}</ion-avatar
                  ><ion-label
                    ><h2>{{ c.nombre }}</h2>
                    <p>
                      <span
                        class="etiqueta-semaforo"
                        [class.peligro]="estadoCliente(c) === 'vencido'"
                        [class.exito]="estadoCliente(c) === 'corriente'"
                        [class.neutro]="estadoCliente(c) === 'favor'"
                      >
                        {{ etiquetaEstadoCliente(c) }}
                      </span>
                      · {{ c.notas_pendientes }} notas con saldo ·
                      <span [class.vencido]="c.notas_vencidas > 0"
                        >{{ c.notas_vencidas }} vencidas</span
                      >
                    </p></ion-label
                  ><span slot="end" class="numero" [class.negativo]="c.saldo.startsWith('-')">{{
                    importe(c.saldo)
                  }}</span></ion-item
                >
                @if (!soloLocal()) {
                  <div class="recordatorio-fila">
                    <nu-recordatorio-whatsapp [cliente]="c" [moneda]="moneda()" />
                  </div>
                }
              </div>
            }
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
                  <th>Estado</th>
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
                      <a
                        class="celda-cliente"
                        [routerLink]="['/cobranza/clientes', c.id]"
                        [queryParams]="{ moneda: moneda() }"
                      >
                        <span class="mini-avatar" aria-hidden="true">{{
                          iniciales(c.nombre)
                        }}</span>
                        <span>{{ c.nombre }}</span>
                      </a>
                    </td>
                    <td>
                      <span
                        class="etiqueta-semaforo"
                        [class.peligro]="estadoCliente(c) === 'vencido'"
                        [class.exito]="estadoCliente(c) === 'corriente'"
                        [class.neutro]="estadoCliente(c) === 'favor'"
                      >
                        {{ etiquetaEstadoCliente(c) }}
                      </span>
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
        @if (!ordenados().length && !error()) {
          <p>No hay clientes con estos filtros.</p>
        }
      } @else if (resumen()) {
        <h2>Notas vencidas por antigüedad</h2>
        <div class="chips-filtro" role="group" aria-label="Filtrar por días de atraso">
          <button
            type="button"
            class="chip-semaforo"
            [attr.aria-pressed]="tramoVencido() === 'todos'"
            (click)="tramoVencido.set('todos')"
          >
            Todas ({{ vencidas().length }})
          </button>
          <button
            type="button"
            class="chip-semaforo advertencia"
            [attr.aria-pressed]="tramoVencido() === '1-15'"
            (click)="tramoVencido.set('1-15')"
          >
            1 a 15 días ({{ conteoTramos().t15 }})
          </button>
          <button
            type="button"
            class="chip-semaforo peligro"
            [attr.aria-pressed]="tramoVencido() === '16-30'"
            (click)="tramoVencido.set('16-30')"
          >
            16 a 30 días ({{ conteoTramos().t30 }})
          </button>
          <button
            type="button"
            class="chip-semaforo critico"
            [attr.aria-pressed]="tramoVencido() === '31+'"
            (click)="tramoVencido.set('31+')"
          >
            Más de 30 días ({{ conteoTramos().tMas }})
          </button>
        </div>
        <p role="status">{{ vencidasFiltradas().length }} notas vencidas mostradas</p>
        @if (tabla() && vencidasFiltradas().length) {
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
                  <th scope="col">Antigüedad</th>
                  <th scope="col" class="numero">Días de atraso</th>
                  <th scope="col" class="numero">Saldo</th>
                </tr>
              </thead>
              <tbody>
                @for (n of vencidasFiltradas(); track n.id) {
                  <tr>
                    <th scope="row">
                      <a
                        [routerLink]="['/cobranza/clientes', n.cliente_id]"
                        [queryParams]="{ moneda: moneda() }"
                        >{{ n.folio }}</a
                      >
                    </th>
                    <td>{{ n.cliente_nombre }}</td>
                    <td>{{ fecha(n.fecha_vencimiento) }}</td>
                    <td>
                      <span
                        class="etiqueta-semaforo"
                        [class.advertencia]="n.dias_vencidos <= 15"
                        [class.peligro]="n.dias_vencidos > 15 && n.dias_vencidos <= 30"
                        [class.critico]="n.dias_vencidos > 30"
                      >
                        {{ tramoEtiqueta(n.dias_vencidos) }}
                      </span>
                    </td>
                    <td class="numero">{{ n.dias_vencidos }}</td>
                    <td class="numero">{{ importe(n.saldo) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else if (!tabla() && vencidasFiltradas().length) {
          <ion-list aria-label="Notas vencidas">
            @for (n of vencidasFiltradas(); track n.id) {
              <ion-item
                [routerLink]="['/cobranza/clientes', n.cliente_id]"
                [queryParams]="{ moneda: moneda() }"
                [detail]="true"
                ><ion-label
                  ><h2>{{ n.folio }} · {{ n.cliente_nombre }}</h2>
                  <p class="vencido">
                    <span
                      class="etiqueta-semaforo"
                      [class.advertencia]="n.dias_vencidos <= 15"
                      [class.peligro]="n.dias_vencidos > 15 && n.dias_vencidos <= 30"
                      [class.critico]="n.dias_vencidos > 30"
                    >
                      {{ tramoEtiqueta(n.dias_vencidos) }}
                    </span>
                    · Vence {{ fecha(n.fecha_vencimiento) }} ({{ n.dias_vencidos }} días)
                  </p></ion-label
                ><span slot="end" class="numero">{{ importe(n.saldo) }}</span></ion-item
              >
            }
          </ion-list>
        }
        @if (!vencidasFiltradas().length && !error()) {
          <p>No hay notas vencidas con estos filtros.</p>
        }
      }
      @if (resumen() && (cursores().length > 1 || siguiente())) {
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
  >`,
})
export class CobranzaPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly router = inject(Router);
  private readonly modales = inject(ModalFormularioService);
  readonly q = signal('');
  readonly vista = signal<'clientes' | 'vencidas'>('clientes');
  readonly cursores = signal<Array<string | null>>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly resumen = signal<CobranzaResumen | null>(null);
  readonly clientes = signal<CobranzaResumen['datos']>([]);
  readonly vencidas = signal<CobranzaVencidas['datos']>([]);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  readonly monedas = MONEDAS_NEGOCIO;
  private readonly elegida = signal<MonedaNegocio | null>(null);
  readonly moneda = computed(() => this.elegida() ?? this.acceso.moneda());
  readonly importe = (valor: string) => formatearImporteAgregado(valor, this.moneda());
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
  readonly soloLocal = computed(() => !this.red.enLinea() || this.acceso.sesion() === null);
  readonly puedeExportar = computed(() =>
    this.acceso.permite({ permiso: 'datos.exportar', consulta: true }),
  );
  readonly filtroEstadoCliente = signal<'todos' | 'vencido' | 'corriente' | 'favor'>('todos');
  readonly tramoVencido = signal<'todos' | '1-15' | '16-30' | '31+'>('todos');
  async abrirModalPago() {
    if (this.soloLocal()) {
      await this.router.navigate(['/cobranza/pagos/nuevo'], {
        queryParams: { moneda: this.moneda() },
      });
      return;
    }
    if (await this.modales.abrirPago(undefined, this.moneda())) this.actualizar();
  }
  readonly orden = signal<'nombre' | 'saldo' | 'saldo_vencido'>('nombre');
  readonly descendente = signal(false);
  readonly conteoClientes = computed(() => {
    let vencido = 0;
    let corriente = 0;
    let favor = 0;
    for (const c of this.clientes()) {
      const est = this.estadoCliente(c);
      if (est === 'vencido') vencido++;
      else if (est === 'favor') favor++;
      else corriente++;
    }
    return { vencido, corriente, favor };
  });
  readonly ordenados = computed(() => {
    const f = this.filtroEstadoCliente();
    const filtrados =
      f === 'todos' ? this.clientes() : this.clientes().filter((c) => this.estadoCliente(c) === f);
    return [...filtrados].sort(
      (a, b) =>
        (this.orden() === 'nombre'
          ? a.nombre.localeCompare(b.nombre, 'es-MX')
          : compararImportesAgregados(a[this.orden()], b[this.orden()])) *
          (this.descendente() ? -1 : 1) || a.id.localeCompare(b.id),
    );
  });
  readonly conteoTramos = computed(() => {
    let t15 = 0;
    let t30 = 0;
    let tMas = 0;
    for (const n of this.vencidas()) {
      if (n.dias_vencidos <= 15) t15++;
      else if (n.dias_vencidos <= 30) t30++;
      else tMas++;
    }
    return { t15, t30, tMas };
  });
  readonly vencidasFiltradas = computed(() => {
    const tramo = this.tramoVencido();
    if (tramo === 'todos') return this.vencidas();
    if (tramo === '1-15') return this.vencidas().filter((n) => n.dias_vencidos <= 15);
    if (tramo === '16-30') {
      return this.vencidas().filter((n) => n.dias_vencidos > 15 && n.dias_vencidos <= 30);
    }
    return this.vencidas().filter((n) => n.dias_vencidos > 30);
  });
  constructor() {
    addIcons({ downloadOutline });
    effect(() => {
      this.soloLocal();
      this.moneda();
      this.cursores.set([null]);
    });
    effect((limpiar) => {
      this.revision();
      const local = this.soloLocal(),
        moneda = this.moneda(),
        q = this.q(),
        vista = this.vista(),
        cursor = this.cursores().at(-1);
      if (local) this.acceso.local();
      else this.sync.descargaAplicada();
      this.error.set('');
      this.resumen.set(null);
      this.clientes.set([]);
      this.vencidas.set([]);
      this.siguiente.set(null);
      this.cargando.set(true);
      const params = { limit: 50, moneda, ...(q ? { q } : {}), ...(cursor ? { cursor } : {}) };
      const consulta = local
        ? observarCobranzaLocal(this.dispositivo, (c) => c.resumen(params, vista))
        : forkJoin({
            resumen: this.api.request('GET', '/cobranza/resumen', cobranzaResumenSchema, {
              silenciosa: true,
              params: vista === 'clientes' ? params : { limit: 50, moneda, ...(q ? { q } : {}) },
            }),
            vencidas:
              vista === 'vencidas'
                ? this.api.request('GET', '/cobranza/vencidas', cobranzaVencidasSchema, {
                    silenciosa: true,
                    params,
                  })
                : of(null),
          }).pipe(
            map(({ resumen, vencidas }) => ({
              resumen,
              vencidas: vencidas?.datos ?? [],
              siguiente: vencidas ? vencidas.siguiente_cursor : resumen.siguiente_cursor,
            })),
          );
      const s = consulta.subscribe({
        next: (d) => {
          this.resumen.set(d?.resumen ?? null);
          this.clientes.set(d?.resumen.datos ?? []);
          this.vencidas.set(d?.vencidas ?? []);
          this.siguiente.set(d?.siguiente ?? null);
          this.error.set(d ? '' : 'Sincroniza para descargar el resumen de Cobros.');
          this.cargando.set(false);
        },
        error: (e: unknown) => {
          this.error.set(
            e instanceof ApiError
              ? e.message
              : 'No se pudo consultar la cobranza. Vuelve a intentar.',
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
  seleccionarMoneda(valor: unknown) {
    const moneda = monedaNegocioSchema.safeParse(valor);
    if (moneda.success) this.elegida.set(moneda.data);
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
  estadoCliente(c: CobranzaResumen['datos'][number]): 'vencido' | 'favor' | 'corriente' {
    if (this.positivo(c.saldo_vencido) || c.notas_vencidas > 0) return 'vencido';
    if (c.saldo.startsWith('-')) return 'favor';
    return 'corriente';
  }
  etiquetaEstadoCliente(c: CobranzaResumen['datos'][number]): string {
    const est = this.estadoCliente(c);
    if (est === 'vencido') return 'Con vencido';
    if (est === 'favor') return 'Saldo a favor';
    return 'Al corriente';
  }
  tramoEtiqueta(dias: number): string {
    if (dias <= 15) return '1 a 15 días';
    if (dias <= 30) return '16 a 30 días';
    return 'Más de 30 días';
  }
  exportarCsv() {
    if (this.vista() === 'clientes') {
      const lista = this.ordenados();
      if (lista.length === 0) return;
      descargarCsv(
        'cobranza-saldos',
        ['Cliente', 'Estado', 'Saldo', 'Saldo vencido', 'Notas con saldo', 'Notas vencidas'],
        lista.map((c) => [
          c.nombre,
          this.etiquetaEstadoCliente(c),
          c.saldo,
          c.saldo_vencido,
          c.notas_pendientes,
          c.notas_vencidas,
        ]),
      );
      return;
    }
    const notas = this.vencidasFiltradas();
    if (notas.length === 0) return;
    descargarCsv(
      'cobranza-vencidas',
      ['Folio', 'Cliente', 'Vencimiento', 'Tramo', 'Días de atraso', 'Saldo'],
      notas.map((n) => [
        n.folio,
        n.cliente_nombre,
        n.fecha_vencimiento,
        this.tramoEtiqueta(n.dias_vencidos),
        n.dias_vencidos,
        n.saldo,
      ]),
    );
  }
}
