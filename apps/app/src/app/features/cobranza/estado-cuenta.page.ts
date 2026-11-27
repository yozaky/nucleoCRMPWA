import { Component, computed, effect, inject, signal } from '@angular/core';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonList,
  IonItem,
  IonLabel,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  estadoCuentaRespuestaSchema,
  estadoCuentaConsultaSchema,
  formatearImporteAgregado,
  compararImportesAgregados,
  type EstadoCuentaRespuesta,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { EstadoEtiquetaComponent } from '../../shared/estado-etiqueta.component.js';
import { BotonPdfComponent } from '../ventas/boton-pdf.component.js';
import { validarPdf } from '../ventas/archivo-pdf.js';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
@Component({
  selector: 'nu-estado-cuenta',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonList,
    IonItem,
    IonLabel,
    EsqueletoListaComponent,
    EstadoEtiquetaComponent,
    BotonPdfComponent,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
    ><main>
      <a class="volver" routerLink="/cobranza">
        <ion-icon name="chevron-back-outline" aria-hidden="true" />
        <span>{{ textos.volver }}</span>
      </a>
      <header class="cabecera-cobranza">
        <div>
          <h1>Estado de cuenta</h1>
          @if (datos(); as d) {
            <p class="ayuda subtitulo">{{ d.cliente.nombre }}</p>
          }
        </div>
        <div class="acciones">
          <ion-button fill="outline" (click)="aplicar()">Aplicar fechas</ion-button>
          <ion-button fill="outline" (click)="actualizar()">
            <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
            Actualizar estado de cuenta
          </ion-button>
        </div>
      </header>
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      <div class="filtros">
        <ion-input
          label="Desde"
          labelPlacement="stacked"
          fill="outline"
          type="date"
          [value]="desde()"
          (ionInput)="desde.set($event.detail.value ?? '')"
        /><ion-input
          label="Hasta"
          labelPlacement="stacked"
          fill="outline"
          type="date"
          [value]="hasta()"
          (ionInput)="hasta.set($event.detail.value ?? '')"
        />
      </div>
      @if (cargando()) {
        <nu-esqueleto-lista />
      }
      @if (datos(); as d) {
        <h2>{{ d.cliente.nombre }}</h2>
        <p class="meta-corte">
          Saldo vigente al {{ fecha(d.fecha_corte) }} · {{ d.zona_horaria }}.
          @if (d.alcance === 'propios') {
            Solo se muestran tus documentos y cobros.
          }
        </p>
        <div class="resumen-cobranza resumen-tres">
          <div class="kpi-cobranza kpi-principal">
            <div class="kpi-top">
              <span class="kpi-label">Saldo de notas</span>
              <span class="kpi-icono" aria-hidden="true"><ion-icon name="wallet-outline" /></span>
            </div>
            <p class="kpi-valor numero">{{ importe(d.saldo_notas) }}</p>
          </div>
          <div class="kpi-cobranza">
            <div class="kpi-top">
              <span class="kpi-label">{{ textos.sinAplicar }}</span>
              <span class="kpi-icono" aria-hidden="true">
                <ion-icon name="checkmark-circle-outline" />
              </span>
            </div>
            <p class="kpi-valor numero">{{ importe(d.saldo_a_favor) }}</p>
          </div>
          <div class="kpi-cobranza">
            <div class="kpi-top">
              <span class="kpi-label">Saldo vigente</span>
              <span class="kpi-icono" aria-hidden="true"><ion-icon name="receipt-outline" /></span>
            </div>
            <p class="kpi-valor numero" [class.negativo]="d.saldo_actual.startsWith('-')">
              {{ importe(d.saldo_actual) }}
            </p>
          </div>
        </div>
        <p class="ayuda">
          Un saldo negativo representa saldo a favor. Las fechas filtran las filas y no cambian el
          saldo vigente.
        </p>
        <div class="acciones">
          @if (puedeCobrar()) {
            <ion-button (click)="registrarCobro(d.cliente.id)">{{ textos.registrar }}</ion-button>
          }
          <nu-boton-pdf
            etiqueta="Ver estado de cuenta PDF"
            [cargar]="cargarPdf"
            [referencia]="referenciaPdf()"
            [deshabilitado]="cargando()"
          />
        </div>
        <h2>Notas de venta emitidas</h2>
        <p role="status">{{ d.notas.length }} notas en esta página</p>
        @if (!tabla()) {
          <div class="movil">
            <ion-list>
              @for (n of notasOrdenadas(); track n.id) {
                <ion-item [routerLink]="['/ventas/notas-venta', n.id]" [detail]="true"
                  ><ion-label
                    ><h2>{{ n.folio }}</h2>
                    <p>
                      <nu-estado-etiqueta [estado]="n.estatus_cobro" /> · Vence
                      {{ fecha(n.fecha_vencimiento) }}
                    </p>
                    <p>
                      Total {{ importe(n.total) }} · Abonos {{ importe(n.total_pagado) }}
                    </p></ion-label
                  ><span slot="end" class="numero">{{ importe(n.saldo) }}</span></ion-item
                >
              }
            </ion-list>
          </div>
        } @else {
          <div
            class="escritorio"
            tabindex="0"
            role="region"
            aria-label="Notas de venta del cliente"
          >
            <table>
              <caption>
                Notas de esta página
              </caption>
              <thead>
                <tr>
                  <th [attr.aria-sort]="ordenNotas() === 'folio' ? 'ascending' : 'none'">
                    <button (click)="ordenNotas.set('folio')">Nota</button>
                  </th>
                  <th>Vencimiento</th>
                  <th>Estado de cobro</th>
                  <th class="numero">Total</th>
                  <th class="numero">Abonos</th>
                  <th
                    class="numero"
                    [attr.aria-sort]="ordenNotas() === 'saldo' ? 'ascending' : 'none'"
                  >
                    <button (click)="ordenNotas.set('saldo')">Saldo</button>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (n of notasOrdenadas(); track n.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/ventas/notas-venta', n.id]">{{ n.folio }}</a>
                    </td>
                    <td>{{ fecha(n.fecha_vencimiento) }}</td>
                    <td><nu-estado-etiqueta [estado]="n.estatus_cobro" /></td>
                    <td class="numero">{{ importe(n.total) }}</td>
                    <td class="numero">{{ importe(n.total_pagado) }}</td>
                    <td class="numero">{{ importe(n.saldo) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (!d.notas.length) {
          <p>No hay notas emitidas en este periodo.</p>
        }
        <div class="acciones">
          <ion-button
            fill="outline"
            [disabled]="cursoresNotas().length < 2"
            (click)="anterior('notas')"
            >Notas anteriores</ion-button
          ><ion-button fill="outline" [disabled]="!d.siguiente_notas" (click)="avanzar('notas')"
            >Siguientes notas</ion-button
          >
        </div>
        <h2>{{ textos.historial }}</h2>
        <p role="status">{{ d.pagos.length }} cobros en esta página</p>
        @if (!tabla()) {
          <div class="movil">
            <ion-list>
              @for (p of pagosOrdenados(); track p.id) {
                <ion-item [routerLink]="['/cobranza/pagos', p.id]" [detail]="true"
                  ><ion-label
                    ><h2>{{ p.folio_recibo }}</h2>
                    <p>
                      {{ p.estado === 'cancelado' ? 'Cancelado' : 'Aplicado' }} ·
                      {{ fecha(p.fecha_pago) }}
                    </p>
                    <p>Sin aplicar {{ importe(p.sin_aplicar) }}</p></ion-label
                  ><span slot="end" class="numero">{{ importe(p.monto) }}</span></ion-item
                >
              }
            </ion-list>
          </div>
        } @else {
          <div class="escritorio" tabindex="0" role="region" aria-label="Cobros del cliente">
            <table>
              <caption>
                Cobros de esta página
              </caption>
              <thead>
                <tr>
                  <th [attr.aria-sort]="ordenPagos() === 'folio_recibo' ? 'ascending' : 'none'">
                    <button (click)="ordenPagos.set('folio_recibo')">Recibo</button>
                  </th>
                  <th>Fecha</th>
                  <th>Estado</th>
                  <th
                    class="numero"
                    [attr.aria-sort]="ordenPagos() === 'monto' ? 'ascending' : 'none'"
                  >
                    <button (click)="ordenPagos.set('monto')">Monto</button>
                  </th>
                  <th class="numero">Sin aplicar</th>
                </tr>
              </thead>
              <tbody>
                @for (p of pagosOrdenados(); track p.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/cobranza/pagos', p.id]">{{ p.folio_recibo }}</a>
                    </td>
                    <td>{{ fecha(p.fecha_pago) }}</td>
                    <td>{{ p.estado === 'cancelado' ? 'Cancelado' : 'Aplicado' }}</td>
                    <td class="numero">{{ importe(p.monto) }}</td>
                    <td class="numero">{{ importe(p.sin_aplicar) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (!d.pagos.length) {
          <p>No hay cobros en este periodo.</p>
        }
        <div class="acciones">
          <ion-button
            fill="outline"
            [disabled]="cursoresPagos().length < 2"
            (click)="anterior('pagos')"
            >Cobros anteriores</ion-button
          ><ion-button fill="outline" [disabled]="!d.siguiente_pagos" (click)="avanzar('pagos')"
            >Siguientes cobros</ion-button
          >
        </div>
      }
    </main></ion-content
  >`,
})
export class EstadoCuentaPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly modales = inject(ModalFormularioService);
  private readonly parametros = toSignal(this.ruta.paramMap, {
    initialValue: this.ruta.snapshot.paramMap,
  });
  private readonly id = computed(() => this.parametros().get('id') ?? '');
  readonly datos = signal<EstadoCuentaRespuesta | null>(null);
  readonly error = signal('');
  readonly cargando = signal(true);
  readonly desde = signal('');
  readonly hasta = signal('');
  private readonly filtro = signal<Record<string, string>>({});
  readonly cursoresNotas = signal<Array<string | null>>([null]);
  readonly cursoresPagos = signal<Array<string | null>>([null]);
  private readonly revision = signal(0);
  readonly importe = formatearImporteAgregado;
  readonly fecha = fechaCobranza;
  readonly puedeCobrar = computed(
    () =>
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true }),
  );
  readonly ordenNotas = signal<'folio' | 'saldo'>('folio');
  readonly ordenPagos = signal<'folio_recibo' | 'monto'>('folio_recibo');
  readonly notasOrdenadas = computed(() =>
    [...(this.datos()?.notas ?? [])].sort((a, b) =>
      this.ordenNotas() === 'saldo'
        ? compararImportesAgregados(a.saldo, b.saldo)
        : a.folio.localeCompare(b.folio, 'es-MX', { numeric: true }),
    ),
  );
  readonly pagosOrdenados = computed(() =>
    [...(this.datos()?.pagos ?? [])].sort((a, b) =>
      this.ordenPagos() === 'monto'
        ? compararImportesAgregados(a.monto, b.monto)
        : a.folio_recibo.localeCompare(b.folio_recibo, 'es-MX', { numeric: true }),
    ),
  );
  readonly referenciaPdf = computed(() =>
    JSON.stringify([this.id(), this.filtro(), this.revision(), this.datos()?.saldo_actual]),
  );
  readonly cargarPdf = async () => {
    const sesion = this.acceso.sesion(),
      id = this.id(),
      referencia = this.referenciaPdf();
    if (!sesion || !this.datos())
      throw new ApiError(403, 'SIN_PERMISO', 'Actualiza el estado de cuenta antes de descargarlo.');
    const contenido = await firstValueFrom(
      this.api.blob('/clientes/' + id + '/estado-de-cuenta/pdf', this.filtro()),
    );
    if (this.acceso.sesion() !== sesion || this.referenciaPdf() !== referencia)
      throw new ApiError(
        403,
        'SIN_PERMISO',
        'El acceso o el periodo cambió. Abre el PDF de nuevo.',
      );
    await validarPdf(contenido);
    if (this.acceso.sesion() !== sesion || this.referenciaPdf() !== referencia)
      throw new ApiError(
        403,
        'SIN_PERMISO',
        'El acceso o el periodo cambió. Abre el PDF de nuevo.',
      );
    return {
      contenido,
      nombre: 'estado-cuenta-' + (this.datos()?.fecha_corte ?? 'cliente') + '.pdf',
    };
  };
  constructor() {
    effect(() => {
      this.id();
      this.cursoresNotas.set([null]);
      this.cursoresPagos.set([null]);
    });
    effect((limpiar) => {
      this.revision();
      const id = this.id(),
        sesion = this.acceso.sesion(),
        red = this.red.enLinea(),
        filtro = this.filtro(),
        cn = this.cursoresNotas().at(-1),
        cp = this.cursoresPagos().at(-1);
      this.datos.set(null);
      this.error.set('');
      if (!sesion || !red) {
        this.cargando.set(false);
        this.error.set('Conéctate a internet para consultar el estado de cuenta.');
        return;
      }
      this.cargando.set(true);
      const s = this.api
        .request('GET', '/clientes/' + id + '/estado-de-cuenta', estadoCuentaRespuestaSchema, {
          silenciosa: true,
          params: {
            limit: 50,
            ...filtro,
            ...(cn ? { cursor_notas: cn } : {}),
            ...(cp ? { cursor_pagos: cp } : {}),
          },
        })
        .subscribe({
          next: (d) => {
            this.datos.set(d);
            this.cargando.set(false);
          },
          error: (e: unknown) => {
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo consultar el estado de cuenta. Vuelve a intentar.',
            );
            this.cargando.set(false);
          },
        });
      limpiar(() => s.unsubscribe());
    });
  }
  aplicar() {
    const q = {
      limit: '50',
      ...(this.desde() ? { fecha_desde: this.desde() } : {}),
      ...(this.hasta() ? { fecha_hasta: this.hasta() } : {}),
    };
    const r = estadoCuentaConsultaSchema.safeParse(q);
    if (!r.success) {
      this.error.set('Revisa las fechas. La fecha final debe ser igual o posterior a la inicial.');
      return;
    }
    this.cursoresNotas.set([null]);
    this.cursoresPagos.set([null]);
    this.filtro.set({
      ...(r.data.fecha_desde ? { fecha_desde: r.data.fecha_desde } : {}),
      ...(r.data.fecha_hasta ? { fecha_hasta: r.data.fecha_hasta } : {}),
    });
  }
  actualizar() {
    this.revision.update((n) => n + 1);
  }
  async registrarCobro(clienteId: string) {
    if (await this.modales.abrirPago(clienteId)) this.actualizar();
  }
  ionViewWillEnter() {
    this.actualizar();
  }
  avanzar(tipo: 'notas' | 'pagos') {
    const d = this.datos(),
      c = tipo === 'notas' ? d?.siguiente_notas : d?.siguiente_pagos;
    if (c) (tipo === 'notas' ? this.cursoresNotas : this.cursoresPagos).update((v) => [...v, c]);
  }
  anterior(tipo: 'notas' | 'pagos') {
    const s = tipo === 'notas' ? this.cursoresNotas : this.cursoresPagos;
    if (s().length > 1) s.update((v) => v.slice(0, -1));
  }
}
