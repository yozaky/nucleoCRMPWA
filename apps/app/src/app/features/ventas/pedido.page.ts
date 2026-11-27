import { ModalDocumentoService } from './modal-documento.service.js';
import { adoptarNotaVentaAutorizada } from './nota-venta-adopcion.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { PedidosLocales } from '../../data/pedidos-locales.js';
import { DescargasLocales } from '../../data/descargas-locales.js';
import { permiteCotizarLocal } from './acceso-cotizaciones.js';
import { BotonPdfComponent } from './boton-pdf.component.js';
import { ConvertirNotaComponent } from './convertir-nota.component.js';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  untracked,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonAlert, IonButton, IonContent, IonTextarea } from '@ionic/angular';
import type { PedidoDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ClientePedidos, ESCRITURA_PEDIDOS } from './cliente-pedidos.js';
import { ClienteCotizaciones } from './cliente-cotizaciones.js';
import { PedidoDetalleComponent } from './pedido-detalle.component.js';
import { PedidoSurtidoComponent, type SurtidoCaptura } from './pedido-surtido.component.js';
@Component({
  selector: 'nu-pedido',
  imports: [
    BotonPdfComponent,
    ConvertirNotaComponent,
    RouterLink,
    IonAlert,
    IonTextarea,
    PedidoSurtidoComponent,
    IonButton,
    IonContent,
    EsqueletoListaComponent,
    PedidoDetalleComponent,
  ],
  providers: [ModalDocumentoService, ClientePedidos, ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/pedidos">Volver a pedidos</a>
      @if (errorAccion()) {
        <p role="alert">{{ errorAccion() }}</p>
      }
      @if (pdfPreparado() && !revisar()) {
        <p class="ayuda" role="status">PDF disponible sin conexión.</p>
      }
      @if (incierto()) {
        <p role="status">
          Actualiza el pedido antes de volver a intentar. Se conserva el estado que recibiste del
          servidor.
        </p>
      }
      @if (cargando()) {
        <h1>Pedido</h1>
        <nu-esqueleto-lista [filas]="5" />
      } @else if (error()) {
        <h1>Pedido</h1>
        <p role="alert">{{ error() }}</p>
        <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
      } @else if (datos(); as d) {
        <div class="acciones">
          <nu-boton-pdf
            [referencia]="d.pedido.id + ':' + d.pedido.version"
            [cargar]="cargarPdf"
            [local]="pdfLocal()"
            [deshabilitado]="procesando() || revisar() || (pdfLocal() && !pdfPreparado())"
          />
          @if (editar()) {
            <ion-button
              [disabled]="procesando() || incierto()"
              (click)="formularios.abrir('pedido', d.pedido.id)"
              >Editar borrador</ion-button
            >
            <ion-button
              fill="outline"
              [disabled]="procesando() || incierto() || !oficialEnLinea()"
              (click)="accion.set('confirmar')"
              >Confirmar pedido</ion-button
            >
          }
        </div>
        @if (!capturaPermitida()) {
          <p class="ayuda">Tu cuenta permite consultar pedidos, sin guardar cambios.</p>
        }

        @if (d.nota_venta_id) {
          <div class="acciones">
            <a [routerLink]="['/ventas/notas-venta', d.nota_venta_id]">Consultar nota de venta</a>
          </div>
        } @else if (convertibleNota()) {
          <nu-convertir-nota
            [deshabilitado]="procesando() || incierto()"
            (convertir)="crearNota($event)"
          />
        }
        <nu-pedido-detalle
          [cabecera]="d.pedido"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
          [pendiente]="pendiente()"
          [revisar]="revisar()"
          [folioLocal]="folioLocal()"
        />
        @if (revisar()) {
          <p role="status">
            Tu propuesta se conserva. Revisa el motivo antes de volver a capturar.
          </p>
          <a routerLink="/sincronizacion">Revisar cambios pendientes</a>
        }
        @if (puedeSurtir()) {
          <nu-pedido-surtido
            [partidas]="d.partidas"
            [deshabilitado]="procesando() || incierto()"
            (registrar)="operar('surtir', $event)"
          />
        }
        @if (puedeCancelar()) {
          <section aria-labelledby="cancelar-pedido">
            <h2 id="cancelar-pedido">Cancelar pedido</h2>
            <ion-textarea
              label="Motivo de cancelación"
              labelPlacement="stacked"
              fill="outline"
              [rows]="2"
              [maxlength]="1000"
              [value]="motivo()"
              [disabled]="procesando() || incierto()"
              (ionInput)="motivo.set($event.detail.value ?? '')"
            />
            <div class="acciones">
              <ion-button
                color="danger"
                fill="outline"
                [disabled]="procesando() || incierto() || !motivo().trim()"
                (click)="accion.set('cancelar')"
                >Cancelar pedido</ion-button
              >
            </div>
          </section>
        }
        @if (procesando()) {
          <p role="status">Guardando cambios…</p>
        }
        <div class="acciones">
          <a [routerLink]="['/clientes', d.pedido.cliente_id]">Consultar cliente</a
          ><ion-button fill="outline" [disabled]="procesando()" (click)="recargar()"
            >Actualizar pedido</ion-button
          >
        </div>
      }
      <ion-alert
        [isOpen]="!!accion()"
        [header]="accion() === 'confirmar' ? 'Confirmar pedido' : 'Cancelar pedido'"
        [message]="
          accion() === 'confirmar'
            ? 'El pedido dejará de poder editarse y podrás registrar surtidos.'
            : 'El pedido quedará cancelado y conservará sus productos y el motivo.'
        "
        [buttons]="botonesAccion()"
        (didDismiss)="accion.set(null)"
      /></main
  ></ion-content>`,
  styleUrl: './ventas.css',
})
export class PedidoPage {
  readonly formularios = inject(ModalDocumentoService);
  readonly pdfPreparado = signal(false);
  readonly pdfLocal = computed(
    () =>
      !this.revisar() &&
      (this.pendiente() || this.folioLocal() || !this.red.enLinea() || !this.acceso.sesion()),
  );
  readonly cargarPdf = async () => {
    const d = this.datos();
    if (!d) throw new ApiError(404, 'NO_ENCONTRADO', 'Actualiza el pedido antes de abrir el PDF.');
    if (!this.pdfLocal()) return this.cliente.pdf(d.pedido.id, d.pedido.folio);
    const datos = await this.dispositivo.abrir(),
      lector = new PedidosLocales(datos, this.acceso);
    const antes = await lector.cargar(d.pedido.id);
    if (!antes) throw new ApiError(404, 'NO_ENCONTRADO', 'El borrador ya no está disponible.');
    const captura = await lector.documentoPdf(d.pedido.id),
      motor = await import('./pdf-local.js');
    const archivo = await motor.generarPdfPedidoLocal(captura);
    const actual = await lector.cargar(d.pedido.id);
    await lector.empresaPdf();
    if (
      !actual ||
      actual.revision_local !== antes.revision_local ||
      this.id() !== d.pedido.id ||
      this.destruido
    )
      throw new ApiError(409, 'VERSION_CONFLICT', 'El borrador cambió. Vuelve a generar el PDF.');
    return archivo;
  };

  private readonly router = inject(Router);
  readonly convertibleNota = computed(
    () =>
      ['confirmado', 'parcial', 'surtido'].includes(this.datos()?.pedido.estado ?? '') &&
      !this.datos()?.nota_venta_id &&
      this.oficialEnLinea() &&
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true }) &&
      this.escrituraParaNota(),
  );
  private escrituraParaNota() {
    return this.acceso.permite({ permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true });
  }
  async crearNota(condicion: 'contado' | 'credito') {
    const d = this.datos();
    if (!d || !this.convertibleNota() || this.procesando() || this.incierto()) return;
    const referencia = this.acceso.sesion();
    this.procesando.set(true);
    this.errorAccion.set('');
    try {
      const n = await this.cliente.convertirNota(d.pedido.id, d.pedido.version, condicion);
      if (!this.destruido && this.id() === d.pedido.id) {
        await this.adoptar(await this.cliente.consultar(d.pedido.id), referencia);
        this.incierto.set(true);
        await adoptarNotaVentaAutorizada(
          this.dispositivo,
          this.acceso,
          n,
          referencia,
          () => !this.destruido && this.id() === d.pedido.id,
        );
        await this.router.navigate(['/ventas/notas-venta', n.nota_venta.id]);
      }
    } catch (e) {
      if (!this.destruido) {
        this.incierto.set(true);
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo confirmar la conversión. Actualiza el documento y revisa las notas de venta.',
        );
      }
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }

  readonly accion = signal<'confirmar' | 'cancelar' | null>(null);
  readonly procesando = signal(false);
  readonly incierto = signal(false);
  readonly errorAccion = signal('');
  readonly motivo = signal('');
  private destruido = false;
  readonly capturaPermitida = computed(() => permiteCotizarLocal(this.acceso));
  readonly editar = computed(
    () =>
      this.capturaPermitida() &&
      !this.revisar() &&
      this.datos()?.pedido.estado === 'borrador' &&
      this.datos()?.pedido.creado_por ===
        (this.acceso.sesion()?.perfil ?? this.acceso.local())?.membresia.id,
  );
  readonly puedeSurtir = computed(
    () =>
      this.escritura() &&
      this.oficialEnLinea() &&
      ['confirmado', 'parcial'].includes(this.datos()?.pedido.estado ?? ''),
  );
  readonly puedeCancelar = computed(
    () =>
      this.escritura() &&
      this.oficialEnLinea() &&
      this.acceso.permite({ permiso: 'ventas.cancelar' }) &&
      ['borrador', 'confirmado'].includes(this.datos()?.pedido.estado ?? '') &&
      this.datos()?.partidas.every((p) => /^0(?:\.0+)?$/.test(p.cantidad_surtida)),
  );
  readonly botonesAccion = computed(() => [
    { text: 'Volver', role: 'cancel' },
    {
      text: this.accion() === 'confirmar' ? 'Confirmar pedido' : 'Cancelar pedido',
      role: this.accion() === 'cancelar' ? 'destructive' : 'confirm',
      handler: () => {
        const a = this.accion();
        if (a) void this.operar(a);
      },
    },
  ]);
  readonly id = input.required<string>();
  private readonly cliente = inject(ClientePedidos);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly escritura = computed(() => this.acceso.permite(ESCRITURA_PEDIDOS));
  // Una descarga idéntica no debe reiniciar las cantidades que se están capturando.
  readonly datos = signal<PedidoDetalle | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  readonly pendiente = signal(false);
  readonly revisar = signal(false);
  readonly folioLocal = signal(false);
  readonly oficialEnLinea = computed(
    () => this.red.enLinea() && !this.pendiente() && !this.revisar() && !this.folioLocal(),
  );
  private referenciaMostrada:
    ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']> | undefined;
  private idMostrado: string | null = null;
  constructor() {
    effect((limpiar) => {
      let vigente = true;
      limpiar(() => {
        vigente = false;
      });
      if (!this.datos() || !this.acceso.permite({ capacidad: 'cotizacion_pdf', consulta: true })) {
        this.pdfPreparado.set(false);
        return;
      }
      if (this.pdfPreparado()) return;
      void import('./pdf-local.js')
        .then((m) => m.prepararPdfLocal())
        .then(() => {
          if (vigente) this.pdfPreparado.set(true);
        })
        .catch(() => {});
    });

    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
    effect((limpiar) => {
      const id = this.id();
      this.revision();
      const referencia = this.acceso.sesion() ?? this.acceso.local();
      this.red.enLinea();
      this.sync.resultado();
      let vigente = true;
      let retirar: (() => void) | undefined;
      const nueva = this.referenciaMostrada !== referencia || this.idMostrado !== id;
      this.referenciaMostrada = referencia;
      this.idMostrado = id;
      if (nueva) {
        this.datos.set(null);
        this.pendiente.set(false);
        this.revisar.set(false);
        this.folioLocal.set(false);
      }
      if (nueva || !untracked(() => this.datos())) this.cargando.set(true);
      this.error.set('');
      const fallo = () => {
        if (vigente) {
          this.datos.set(null);
          this.cargando.set(false);
          this.error.set(
            'No se pudo abrir la copia local. Revisa tu acceso y sincroniza de nuevo.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((d) => {
          if (!vigente) return;
          retirar = new PedidosLocales(d, this.acceso).observar(
            id,
            (f) => {
              if (!vigente) return;
              this.datos.set(f?.detalle ?? null);
              this.pendiente.set(f?.pendiente ?? false);
              this.revisar.set(f?.revisar ?? false);
              this.folioLocal.set(f?.folio_local ?? false);
              this.cargando.set(false);
              this.error.set(
                f
                  ? ''
                  : 'El pedido no está disponible en este dispositivo. Sincroniza para actualizarlo.',
              );
            },
            fallo,
          );
        })
        .catch(fallo);
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
    });
  }
  ionViewWillEnter() {
    this.recargar();
  }
  recargar() {
    if (this.procesando()) return;
    if (this.incierto()) {
      if (this.red.enLinea()) void this.recuperarEstado();
      return;
    }
    this.errorAccion.set('');
    this.motivo.set('');
    this.revision.update((n) => n + 1);
    this.sync.sincronizarAhora();
  }
  private async recuperarEstado() {
    const referencia = this.acceso.sesion();
    this.procesando.set(true);
    try {
      await this.adoptar(await this.cliente.consultar(this.id()), referencia);
      this.incierto.set(false);
      this.errorAccion.set('');
    } catch (e) {
      if (!this.destruido)
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo comprobar el estado. Conéctate y vuelve a actualizar el pedido.',
        );
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
  private async adoptar(final: PedidoDetalle, referencia: ReturnType<AccesoService['sesion']>) {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    const comprobar = () => {
      if (
        !referencia ||
        referencia !== this.acceso.sesion() ||
        !ambito ||
        !datos.vigente(ambito) ||
        this.destruido ||
        this.id() !== final.pedido.id
      )
        throw new Error('El acceso cambió. Vuelve a abrir el pedido.');
    };
    comprobar();
    await datos.base.transaction('rw', datos.base.tables, async () => {
      comprobar();
      await new DescargasLocales(datos.base, ambito!.contexto).adoptarPedido({
        ...final.pedido,
        cliente_nombre: final.cliente_nombre,
        partidas: final.partidas,
        nota_venta_id: final.nota_venta_id,
      });
      comprobar();
    });
    this.sync.sincronizarAhora();
  }
  async operar(accion: 'confirmar' | 'cancelar' | 'surtir', partidas: SurtidoCaptura[] = []) {
    const d = this.datos(),
      revision = this.revision();
    const permitida =
      accion === 'confirmar'
        ? this.editar()
        : accion === 'cancelar'
          ? this.puedeCancelar()
          : this.puedeSurtir();
    if (!d || !permitida || !this.oficialEnLinea() || this.procesando() || this.incierto()) return;
    const referencia = this.acceso.sesion();
    this.procesando.set(true);
    this.errorAccion.set('');
    try {
      const f =
        accion === 'confirmar'
          ? await this.cliente.confirmar(d.pedido.id, d.pedido.version)
          : accion === 'cancelar'
            ? await this.cliente.cancelar(d.pedido.id, d.pedido.version, this.motivo())
            : await this.cliente.surtir(d.pedido.id, d.pedido.version, partidas);
      if (!this.destruido && this.id() === f.pedido.id && revision === this.revision()) {
        await this.adoptar(f, referencia);
        this.motivo.set('');
      }
    } catch (e) {
      if (!this.destruido && this.id() === d.pedido.id) {
        this.incierto.set(true);
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo confirmar el cambio. Actualiza el pedido antes de intentar de nuevo.',
        );
      }
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
}
