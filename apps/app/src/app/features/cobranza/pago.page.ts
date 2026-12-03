import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, IonButton, IonIcon, IonTextarea, IonAlert } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { pagoDetalleSchema, formatearImporte, type PagoDetalle } from 'shared';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { PagosLocales } from '../../data/pagos-locales.js';
import { DescargasLocales } from '../../data/descargas-locales.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ComprobanteDescargaComponent } from './comprobante-descarga.component.js';
@Component({
  selector: 'nu-pago',
  imports: [
    RouterLink,
    IonContent,
    IonButton,
    IonIcon,
    IonTextarea,
    IonAlert,
    EsqueletoListaComponent,
    ComprobanteDescargaComponent,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
    ><main>
      <a class="volver" routerLink="/cobranza/pagos">
        <ion-icon name="chevron-back-outline" aria-hidden="true" />
        <span>{{ textos.volver }}</span>
      </a>
      <header class="cabecera-cobranza">
        <div>
          <h1>{{ textos.detalle }}</h1>
          <p class="ayuda subtitulo">
            Recibo guardado en este dispositivo. Sincroniza para comprobar su estado actual.
          </p>
        </div>
        <div class="acciones">
          <ion-button fill="outline" [disabled]="ocupado()" (click)="actualizar()">
            <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
            {{ textos.actualizar }}
          </ion-button>
        </div>
      </header>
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
        @if (pendiente()) {
          <p role="status">
            {{ revisar() ? 'Pendiente por revisar' : 'Pendiente de enviar' }}. El servidor
            confirmará este cobro y los saldos.
          </p>
          <p><a routerLink="/sincronizacion">Revisar cambios pendientes</a></p>
        }
        <h2>{{ d.pago.folio_recibo }}</h2>
        <p
          class="estado"
          [class.cancelado]="d.pago.estado === 'cancelado'"
          [style.color]="pendiente() ? 'var(--nu-text-muted)' : null"
        >
          {{
            pendiente() ? 'Captura local' : d.pago.estado === 'aplicado' ? 'Aplicado' : 'Cancelado'
          }}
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
          <dt>{{ pendiente() ? 'Por aplicar a notas' : 'Aplicado a notas' }}</dt>
          <dd class="numero">{{ importe(d.pago.monto_aplicado) }}</dd>
          <dt>
            {{ pendiente() ? 'Por confirmar como saldo a favor' : 'Saldo a favor sin aplicar' }}
          </dt>
          <dd class="numero">{{ importe(d.pago.sin_aplicar) }}</dd>
          <dt>Referencia</dt>
          <dd>{{ d.pago.referencia || 'Sin referencia' }}</dd>
        </dl>
        @if (!pendiente() && d.pago.comprobante_archivo_id; as archivo) {
          <nu-comprobante-descarga
            [pagoId]="d.pago.id"
            [archivoId]="archivo"
            [activa]="visible()"
            [visita]="visita()"
          />
        }
        <h2>Aplicaciones{{ d.pago.estado === 'cancelado' ? ' históricas' : '' }}</h2>
        @if (puedeConsultarCuenta()) {
          <a
            [routerLink]="['/cobranza/clientes', d.pago.cliente_id]"
            [queryParams]="{ moneda: d.pago.moneda ?? 'MXN' }"
            >Consultar estado de cuenta del cliente</a
          >
        }
        @if (!d.aplicaciones.length) {
          <p>Este cobro no tiene aplicaciones a notas.</p>
        }
        @for (a of d.aplicaciones; track a.id) {
          <p>{{ a.nota_folio }}: {{ importe(a.monto_aplicado) }}</p>
        }
        @if (d.pago.estado === 'cancelado') {
          <p>Motivo: {{ d.pago.motivo_cancelacion }}</p>
        }
        @if (cancelarPermitido() && d.pago.estado === 'aplicado') {
          <section aria-labelledby="cancelar-pago">
            <h2 id="cancelar-pago">{{ textos.cancelar }}</h2>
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
                >{{ textos.cancelar }}</ion-button
              >
            </div>
          </section>
        }
      }
      <ion-alert
        [isOpen]="confirmacion()"
        [header]="textos.cancelar"
        message="Se quitarán los abonos de este cobro y su saldo a favor. Se conservarán el recibo y el motivo."
        [buttons]="botones"
        (didDismiss)="confirmacion.set(false)"
      /></main
  ></ion-content>`,
})
export class PagoPage {
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  readonly puedeConsultarCuenta = computed(
    () =>
      this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true }) &&
      this.acceso.permite({ permiso: 'clientes.ver', consulta: true }),
  );
  readonly visible = signal(true);
  readonly visita = signal(0);
  ionViewWillLeave() {
    this.visita.update((v) => v + 1);
    this.visible.set(false);
  }
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  private readonly dispositivo = inject(DatosDispositivoService);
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
  readonly pendiente = signal(false);
  readonly revisar = signal(false);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly ocupado = signal(false);
  readonly motivo = signal('');
  private contextoMotivo = '';
  readonly confirmacion = signal(false);
  readonly importe = (valor: string) => formatearImporte(valor, this.datos()?.pago.moneda);
  readonly fecha = fechaCobranza;
  readonly cancelarPermitido = computed(
    () =>
      this.red.enLinea() &&
      !this.pendiente() &&
      this.acceso.permite({ permiso: 'cobranza.cancelar', capacidad: 'ventas', escritura: true }),
  );
  readonly botones = [
    { text: 'Volver', role: 'cancel' },
    {
      text: this.textos.cancelar,
      role: 'confirm',
      handler: () => {
        void this.cancelar();
      },
    },
  ];
  constructor() {
    effect((limpiar) => {
      this.revision();
      const sesion = this.acceso.sesion()?.perfil ?? this.acceso.local(),
        id = this.parametros().get('id');
      const contexto = [sesion?.usuario.id, sesion?.empresa.id, sesion?.membresia.id, id].join(':');
      if (contexto !== this.contextoMotivo) {
        this.contextoMotivo = contexto;
        this.motivo.set('');
        this.confirmacion.set(false);
      }
      this.datos.set(null);
      this.pendiente.set(false);
      this.revisar.set(false);
      this.error.set('');
      this.cargando.set(true);
      if (!sesion || !id) {
        this.cargando.set(false);
        this.error.set('No se pudo comprobar tu acceso a este recibo.');
        return;
      }
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      const fallo = () => {
        if (vivo) {
          this.datos.set(null);
          this.cargando.set(false);
          this.error.set(
            'No se pudo abrir el recibo guardado. Revisa tu acceso y vuelve a sincronizar.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vivo) return;
          retirar = new PagosLocales(datos, this.acceso).observar(
            id,
            (d) => {
              if (!vivo) return;
              this.datos.set(d);
              this.pendiente.set(d?.pendiente ?? false);
              this.revisar.set(d?.revisar ?? false);
              this.cargando.set(false);
              this.error.set(
                d
                  ? ''
                  : 'El recibo no está guardado en este dispositivo. Sincroniza para consultar los cobros disponibles.',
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
    this.visita.update((v) => v + 1);
    this.visible.set(true);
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
        const datos = await this.dispositivo.abrir(),
          ambito = datos.actual();
        if (!ambito || this.acceso.sesion() !== sesion) return;
        await new DescargasLocales(datos.base, ambito.contexto).adoptarPago({
          ...r.pago,
          aplicaciones: r.aplicaciones,
        });
        this.motivo.set('');
      }
    } catch (e) {
      if (this.acceso.sesion() === sesion && this.parametros().get('id') === d.pago.id)
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo actualizar el recibo guardado. Sincroniza antes de volver a intentar.',
        );
    } finally {
      this.ocupado.set(false);
    }
  }
}
