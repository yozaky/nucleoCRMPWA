import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, IonButton, IonTextarea, IonAlert } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { pagoDetalleSchema, formatearImporte, type PagoDetalle } from 'shared';
import { fechaCobranza } from './presentacion-cobranza.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-pago',
  imports: [RouterLink, IonContent, IonButton, IonTextarea, IonAlert, EsqueletoListaComponent],
  styleUrl: './cobranza.css',
  template: ` <ion-content
    ><main>
      <a routerLink="/cobranza/pagos">Volver a pagos</a>
      <h1>Detalle de pago</h1>
      @if (recuperado()) {
        <p role="status">Se recuperó un recibo que ya estaba registrado para este intento.</p>
      }
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      }
      @if (datos(); as d) {
        <h2>{{ d.pago.folio_recibo }}</h2>
        <p class="estado" [class.cancelado]="d.pago.estado === 'cancelado'">
          {{ d.pago.estado === 'aplicado' ? 'Aplicado' : 'Cancelado' }}
        </p>
        <dl class="datos">
          <dt>Cliente</dt>
          <dd>{{ d.pago.cliente_nombre }}</dd>
          <dt>Fecha</dt>
          <dd>{{ fecha(d.pago.fecha_pago) }}</dd>
          <dt>Método</dt>
          <dd>{{ d.pago.metodo_clave }}</dd>
          <dt>Monto</dt>
          <dd class="numero">{{ importe(d.pago.monto) }}</dd>
          <dt>Aplicado a notas</dt>
          <dd class="numero">{{ importe(d.pago.monto_aplicado) }}</dd>
          <dt>Saldo a favor sin aplicar</dt>
          <dd class="numero">{{ importe(d.pago.sin_aplicar) }}</dd>
          <dt>Referencia</dt>
          <dd>{{ d.pago.referencia || 'Sin referencia' }}</dd>
        </dl>
        <h2>Aplicaciones{{ d.pago.estado === 'cancelado' ? ' históricas' : '' }}</h2>
        <a [routerLink]="['/cobranza/clientes', d.pago.cliente_id]"
          >Consultar estado de cuenta del cliente</a
        >
        @if (!d.aplicaciones.length) {
          <p>Este pago no tiene aplicaciones a notas.</p>
        }
        @for (a of d.aplicaciones; track a.id) {
          <p>{{ a.nota_folio }}: {{ importe(a.monto_aplicado) }}</p>
        }
        @if (d.pago.estado === 'cancelado') {
          <p>Motivo: {{ d.pago.motivo_cancelacion }}</p>
        }
        @if (cancelarPermitido() && d.pago.estado === 'aplicado') {
          <section aria-labelledby="cancelar-pago">
            <h2 id="cancelar-pago">Cancelar pago</h2>
            <p class="ayuda">
              Se restaurarán los saldos de las notas y se conservará el historial.
            </p>
            <ion-textarea
              label="Motivo de cancelación"
              labelPlacement="stacked"
              fill="outline"
              [rows]="2"
              [maxlength]="1000"
              [value]="motivo()"
              [disabled]="ocupado()"
              (ionInput)="motivo.set($event.detail.value ?? '')"
            />
            <div class="acciones">
              <ion-button
                fill="outline"
                color="danger"
                [disabled]="ocupado() || !motivo().trim()"
                (click)="confirmacion.set(true)"
                >Cancelar pago</ion-button
              >
            </div>
          </section>
        }
      }
      <div class="acciones">
        <ion-button fill="outline" [disabled]="ocupado()" (click)="actualizar()"
          >Actualizar pago</ion-button
        >
      </div>
      <ion-alert
        [isOpen]="confirmacion()"
        header="Cancelar pago"
        message="Se quitarán los abonos de este pago y su saldo a favor. Se conservarán el recibo y el motivo."
        [buttons]="botones"
        (didDismiss)="confirmacion.set(false)"
      /></main
  ></ion-content>`,
})
export class PagoPage {
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly parametros = toSignal(this.ruta.paramMap, {
    initialValue: this.ruta.snapshot.paramMap,
  });
  private readonly consulta = toSignal(this.ruta.queryParamMap, {
    initialValue: this.ruta.snapshot.queryParamMap,
  });
  readonly recuperado = computed(() => this.consulta().get('recuperado') === '1');
  private readonly revision = signal(0);
  readonly datos = signal<PagoDetalle | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly ocupado = signal(false);
  readonly motivo = signal('');
  private contextoMotivo = '';
  readonly confirmacion = signal(false);
  readonly importe = formatearImporte;
  readonly fecha = fechaCobranza;
  readonly cancelarPermitido = computed(
    () =>
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'cobranza.cancelar', capacidad: 'ventas', escritura: true }),
  );
  readonly botones = [
    { text: 'Volver', role: 'cancel' },
    {
      text: 'Cancelar pago',
      role: 'confirm',
      handler: () => {
        void this.cancelar();
      },
    },
  ];
  constructor() {
    effect((limpiar) => {
      this.revision();
      const sesion = this.acceso.sesion(),
        red = this.red.enLinea(),
        id = this.parametros().get('id');
      const contexto = [
        sesion?.perfil.usuario.id,
        sesion?.perfil.empresa.id,
        sesion?.perfil.membresia.id,
        id,
      ].join(':');
      if (contexto !== this.contextoMotivo) {
        this.contextoMotivo = contexto;
        this.motivo.set('');
        this.confirmacion.set(false);
      }
      this.datos.set(null);
      this.error.set('');
      if (!sesion || !red || !id) {
        this.cargando.set(false);
        this.error.set('Conéctate a internet para consultar este pago.');
        return;
      }
      this.cargando.set(true);
      const s = this.api
        .request('GET', '/pagos/' + id, pagoDetalleSchema, { silenciosa: true })
        .subscribe({
          next: (d) => {
            this.datos.set(d);
            this.cargando.set(false);
          },
          error: (e: unknown) => {
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo consultar el pago. Vuelve a intentar.',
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
  async cancelar() {
    const d = this.datos(),
      sesion = this.acceso.sesion();
    if (!d || !sesion || this.ocupado() || !this.cancelarPermitido()) return;
    this.ocupado.set(true);
    this.error.set('');
    try {
      const r = await firstValueFrom(
        this.api.request('POST', '/pagos/' + d.pago.id + '/cancelar', pagoDetalleSchema, {
          body: { version: d.pago.version, motivo_cancelacion: this.motivo() },
          silenciosa: true,
        }),
      );
      if (this.acceso.sesion() === sesion && this.parametros().get('id') === d.pago.id) {
        this.sync.sincronizarAhora();
        this.datos.set(r);
        this.motivo.set('');
      }
    } catch (e) {
      if (this.acceso.sesion() === sesion && this.parametros().get('id') === d.pago.id)
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se confirmó la cancelación. Actualiza el pago antes de volver a intentar.',
        );
    } finally {
      this.ocupado.set(false);
    }
  }
}
