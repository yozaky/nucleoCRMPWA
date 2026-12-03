import { ModalDocumentoService } from './modal-documento.service.js';
import { adoptarNotaVentaAutorizada } from './nota-venta-adopcion.js';
import { BotonComprobanteVisualComponent } from './boton-comprobante-visual.component.js';
import { BotonPdfComponent } from './boton-pdf.component.js';
import { BotonTextoWhatsappComponent } from './boton-texto-whatsapp.component.js';
import type { DatosComprobanteVisual } from './comprobante-visual.js';
import { WhatsappCotizacionComponent } from './whatsapp-cotizacion.component.js';
import { ConvertirNotaComponent } from './convertir-nota.component.js';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonAlert, IonButton, IonContent } from '@ionic/angular';
import type { CotizacionDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { CotizacionesLocales } from '../../data/cotizaciones-locales.js';
import { DescargasLocales } from '../../data/descargas-locales.js';
import { permiteCotizarLocal } from './acceso-cotizaciones.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import {
  ClienteCotizaciones,
  ESCRITURA_COTIZACIONES,
  type AccionCotizacion,
} from './cliente-cotizaciones.js';
import { CotizacionDetalleComponent } from './cotizacion-detalle.component.js';
import { DuplicarDocumentoService } from '../panel/duplicar-documento.service.js';
@Component({
  selector: 'nu-cotizacion',
  imports: [
    WhatsappCotizacionComponent,
    BotonComprobanteVisualComponent,
    BotonPdfComponent,
    BotonTextoWhatsappComponent,
    ConvertirNotaComponent,
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    EsqueletoListaComponent,
    CotizacionDetalleComponent,
  ],
  providers: [ModalDocumentoService, ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas vista-cotizacion">
      <a class="volver" routerLink="/ventas/cotizaciones">Volver a cotizaciones</a>
      @if (errorAccion()) {
        <p role="alert">{{ errorAccion() }}</p>
      }
      @if (mensaje()) {
        <p role="status">{{ mensaje() }}</p>
      }
      @if (pdfPreparado()) {
        <p class="ayuda" role="status">PDF disponible sin conexión.</p>
      }
      @if (conversionIncierta()) {
        <p role="status">
          Actualiza la cotización y revisa pedidos o notas de venta antes de volver a convertir.
        </p>
      }
      @if (cargando()) {
        <h1>Cotización</h1>
        <nu-esqueleto-lista [filas]="5" />
      } @else if (error()) {
        <h1>Cotización</h1>
        <p role="alert">{{ error() }}</p>
        <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
      } @else if (datos(); as d) {
        @if (procesando()) {
          <p role="status">Actualizando estado…</p>
        }
        @if (revisar()) {
          <p role="status">
            Tu propuesta se conserva. Revisa el motivo antes de volver a capturar.
          </p>
          <a routerLink="/sincronizacion">Revisar cambios pendientes</a>
        }
        <nu-cotizacion-detalle
          [cabecera]="d.cotizacion"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
          [pendiente]="pendiente()"
          [revisar]="revisar()"
          [folioLocal]="folioLocal()"
        >
          <div class="acciones-principales" cotizacion-estado>
            @if (convertible()) {
              <ion-button
                [disabled]="procesando() || conversionIncierta()"
                (click)="confirmarPedido.set(true)"
                >Crear pedido</ion-button
              >
            }
            @if (editar()) {
              <ion-button
                [disabled]="procesando()"
                (click)="formularios.abrir('cotizacion', d.cotizacion.id)"
                >Editar borrador</ion-button
              >
              <ion-button
                fill="outline"
                [disabled]="procesando() || !oficialEnLinea()"
                (click)="accion.set('enviar')"
                >Marcar enviada</ion-button
              >
            }
            @if (resolver()) {
              <ion-button [disabled]="procesando()" (click)="accion.set('aceptar')"
                >Registrar aceptación</ion-button
              >
              <ion-button
                fill="outline"
                color="danger"
                [disabled]="procesando()"
                (click)="accion.set('rechazar')"
                >Registrar rechazo</ion-button
              >
            }
          </div>
          <div
            class="acciones-compartir"
            cotizacion-compartir
            role="group"
            aria-label="Compartir cotización"
          >
            <nu-boton-pdf
              [referencia]="d.cotizacion.id + ':' + d.cotizacion.version"
              [cargar]="cargarPdf"
              [local]="pdfLocal()"
              [deshabilitado]="procesando() || (pendiente() && !pdfLocal())"
            />
            <nu-whatsapp-cotizacion
              [id]="d.cotizacion.id"
              [version]="d.cotizacion.version"
              [clienteId]="d.cotizacion.cliente_id"
              [folio]="d.cotizacion.folio"
              [deshabilitado]="procesando() || !oficialEnLinea() || conversionIncierta()"
            />
            @if (comprobanteVisual(); as cv) {
              <nu-boton-comprobante-visual [datos]="cv" [deshabilitado]="procesando()" />
              <nu-boton-texto-whatsapp [datos]="cv" [deshabilitado]="procesando()" />
            }
          </div>
          <nav
            class="acciones-secundarias"
            cotizacion-acciones
            aria-label="Consultar cotización y cliente"
          >
            @if (pdfLocal()) {
              <p class="ayuda">
                El PDF usa el borrador guardado en este dispositivo y se identifica como copia
                local.
              </p>
            }
            @if (d.nota_venta_id) {
              <div>
                <a [routerLink]="['/ventas/notas-venta', d.nota_venta_id]"
                  >Consultar nota de venta</a
                >
              </div>
            } @else if (convertibleNota()) {
              <nu-convertir-nota
                [deshabilitado]="procesando() || conversionIncierta()"
                (convertir)="crearNota($event)"
              />
            }
            <a [routerLink]="['/clientes', d.cotizacion.cliente_id]">Consultar cliente</a>
            <ion-button fill="clear" [disabled]="procesando()" (click)="recargar()">
              Actualizar cotización
            </ion-button>
            <ion-button fill="clear" [disabled]="procesando()" (click)="duplicarCotizacion(d)">
              Duplicar cotización
            </ion-button>
          </nav>
        </nu-cotizacion-detalle>
      }
      <ion-alert
        [isOpen]="!!accion()"
        [header]="tituloAccion()"
        [message]="textoAccion()"
        [buttons]="botonesEstado()"
        (didDismiss)="accion.set(null)"
      />
      <ion-alert
        [isOpen]="confirmarPedido()"
        header="Crear pedido"
        message="Se creará un pedido confirmado con los productos y los precios acordados. La cotización quedará convertida."
        [buttons]="botonesPedido"
        (didDismiss)="confirmarPedido.set(false)"
      /></main
  ></ion-content>`,
  styleUrls: ['./ventas.css', './cotizacion.page.css'],
})
export class CotizacionPage {
  readonly formularios = inject(ModalDocumentoService);
  private readonly duplicarSvc = inject(DuplicarDocumentoService);
  readonly pdfPreparado = signal(false);
  readonly comprobanteVisual = computed<DatosComprobanteVisual | null>(() => {
    const d = this.datos();
    if (!d) return null;
    const c = d.cotizacion;
    const estados: Record<string, string> = {
      borrador: 'Borrador',
      enviada: 'Enviada',
      aceptada: 'Aceptada',
      rechazada: 'Rechazada',
      convertida: 'Convertida',
      vencida: 'Vencida',
    };
    return {
      tipo: 'Cotización',
      negocio: this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'Núcleo',
      folio: c.folio,
      moneda: c.moneda,
      fecha: c.fecha_emision,
      cliente: d.cliente_nombre,
      estadoTexto: estados[c.estado] ?? c.estado,
      subtotal: c.subtotal,
      impuestos: c.impuestos_total,
      total: c.total,
      partidas: d.partidas,
    };
  });
  readonly pdfLocal = computed(
    () =>
      this.datos()?.cotizacion.estado === 'borrador' &&
      (this.pendiente() || this.folioLocal() || !this.red.enLinea() || !this.acceso.sesion()),
  );
  readonly cargarPdf = async () => {
    const d = this.datos();
    if (!d)
      throw new ApiError(404, 'NO_ENCONTRADO', 'Actualiza la cotización antes de abrir el PDF.');
    if (!this.pdfLocal()) return this.cliente.pdf(d.cotizacion.id, d.cotizacion.folio);
    const datos = await this.dispositivo.abrir(),
      lector = new CotizacionesLocales(datos, this.acceso);
    const antes = await lector.cargar(d.cotizacion.id);
    if (!antes) throw new ApiError(404, 'NO_ENCONTRADO', 'El borrador ya no está disponible.');
    const captura = await lector.capturaPdf(d.cotizacion.id),
      motor = await import('./pdf-local.js');
    const archivo = await motor.generarPdfLocal(captura);
    const actual = await lector.cargar(d.cotizacion.id);
    await lector.empresaPdf();
    if (
      !actual ||
      actual.revision_local !== antes.revision_local ||
      this.id() !== d.cotizacion.id ||
      this.destruido
    )
      throw new ApiError(409, 'VERSION_CONFLICT', 'El borrador cambió. Vuelve a generar el PDF.');
    return archivo;
  };

  readonly convertibleNota = computed(
    () =>
      this.datos()?.cotizacion.estado === 'aceptada' &&
      this.oficialEnLinea() &&
      !this.datos()?.nota_venta_id &&
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true }) &&
      this.escrituraParaNota(),
  );
  private escrituraParaNota() {
    return this.acceso.permite({ permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true });
  }
  async crearNota(condicion: 'contado' | 'credito') {
    const d = this.datos();
    if (!d || !this.convertibleNota() || this.procesando() || this.conversionIncierta()) return;
    const referencia = this.acceso.sesion();
    this.procesando.set(true);
    this.errorAccion.set('');
    try {
      const n = await this.cliente.convertirNota(d.cotizacion.id, d.cotizacion.version, condicion);
      if (!this.destruido && this.id() === d.cotizacion.id) {
        this.conversionIncierta.set(true);
        await adoptarNotaVentaAutorizada(
          this.dispositivo,
          this.acceso,
          n,
          referencia,
          () => !this.destruido && this.id() === d.cotizacion.id,
        );
        await this.router.navigate(['/ventas/notas-venta', n.nota_venta.id]);
      }
    } catch (e) {
      if (!this.destruido) {
        this.conversionIncierta.set(true);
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

  private readonly router = inject(Router);
  readonly confirmarPedido = signal(false);
  readonly conversionIncierta = signal(false);
  readonly convertible = computed(
    () =>
      this.datos()?.cotizacion.estado === 'aceptada' &&
      this.oficialEnLinea() &&
      this.acceso.permite(ESCRITURA_COTIZACIONES) &&
      this.red.enLinea(),
  );
  readonly botonesPedido = [
    { text: 'Volver', role: 'cancel' },
    {
      text: 'Crear pedido',
      role: 'confirm',
      handler: () => {
        void this.crearPedido();
      },
    },
  ];
  async crearPedido() {
    const d = this.datos();
    if (!d || !this.convertible() || this.procesando() || this.conversionIncierta()) return;
    this.procesando.set(true);
    this.errorAccion.set('');
    try {
      const final = await this.cliente.convertirPedido(d.cotizacion.id, d.cotizacion.version);
      if (!this.destruido && this.id() === d.cotizacion.id) {
        this.conversionIncierta.set(true);
        await this.router.navigate(['/ventas/pedidos', final.pedido.id]);
      }
    } catch (e) {
      if (!this.destruido) {
        this.conversionIncierta.set(true);
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo confirmar la conversión. Actualiza la cotización y revisa pedidos.',
        );
      }
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
  readonly accion = signal<AccionCotizacion | null>(null);
  readonly procesando = signal(false);
  readonly errorAccion = signal('');
  readonly mensaje = signal('');
  private destruido = false;
  readonly resolver = computed(
    () =>
      this.datos()?.cotizacion.estado === 'enviada' &&
      this.oficialEnLinea() &&
      this.acceso.permite(ESCRITURA_COTIZACIONES) &&
      this.red.enLinea(),
  );
  readonly tituloAccion = computed(() =>
    this.accion() === 'enviar'
      ? 'Marcar cotización enviada'
      : this.accion() === 'aceptar'
        ? 'Registrar aceptación'
        : 'Registrar rechazo',
  );
  readonly textoAccion = computed(() =>
    this.accion() === 'enviar'
      ? 'La cotización dejará de poder editarse. Compártela con tu cliente por el medio que elijas.'
      : this.accion() === 'aceptar'
        ? 'Registra que el cliente aceptó esta cotización.'
        : 'La cotización quedará rechazada y conservará sus partidas.',
  );
  readonly botonesEstado = computed(() => [
    { text: 'Volver', role: 'cancel' },
    {
      text: this.accion() === 'enviar' ? 'Marcar enviada' : this.tituloAccion(),
      role: this.accion() === 'rechazar' ? 'destructive' : 'confirm',
      handler: () => {
        void this.aplicarAccion();
      },
    },
  ]);
  readonly editar = computed(
    () =>
      this.datos()?.cotizacion.estado === 'borrador' &&
      this.datos()?.cotizacion.creado_por ===
        (this.acceso.sesion()?.perfil ?? this.acceso.local())?.membresia.id &&
      permiteCotizarLocal(this.acceso) &&
      !this.revisar(),
  );
  readonly id = input.required<string>();
  private readonly cliente = inject(ClienteCotizaciones);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  readonly pendiente = signal(false);
  readonly revisar = signal(false);
  readonly folioLocal = signal(false);
  readonly oficialEnLinea = computed(
    () => this.red.enLinea() && !this.pendiente() && !this.revisar() && !this.folioLocal(),
  );
  readonly datos = signal<CotizacionDetalle | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  private referenciaMostrada:
    ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']> | undefined;
  private idMostrado: string | null = null;
  constructor() {
    effect((limpiar) => {
      let vigente = true;
      limpiar(() => {
        vigente = false;
      });
      if (
        this.datos()?.cotizacion.estado !== 'borrador' ||
        !this.acceso.permite({ capacidad: 'cotizacion_pdf', consulta: true })
      ) {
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
          retirar = new CotizacionesLocales(d, this.acceso).observar(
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
                  : 'La cotización no está disponible en este dispositivo. Sincroniza para actualizarla.',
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
    this.conversionIncierta.set(false);
    this.revision.update((n) => n + 1);
    this.sync.sincronizarAhora();
  }
  duplicarCotizacion(d: CotizacionDetalle): void {
    const condiciones = d.cotizacion.condiciones;
    void this.duplicarSvc.duplicar({
      tipo: 'cotizacion',
      clienteId: d.cotizacion.cliente_id,
      clienteNombre: d.cliente_nombre,
      partidas: d.partidas.map((p) => ({
        producto_id: p.producto_id ?? '',
        descripcion: p.descripcion,
        cantidad: p.cantidad,
        precio_unitario: p.precio_unitario,
        descuento_porcentaje: p.descuento_pct ?? '0.00',
        unidad: p.unidad ?? '',
      })),
      ...(condiciones ? { notas: condiciones } : {}),
    });
  }
  private async adoptar(final: CotizacionDetalle, referencia: ReturnType<AccesoService['sesion']>) {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    const comprobar = () => {
      if (
        !referencia ||
        referencia !== this.acceso.sesion() ||
        !ambito ||
        !datos.vigente(ambito) ||
        this.destruido ||
        this.id() !== final.cotizacion.id
      )
        throw new Error('El acceso cambió. Vuelve a abrir la cotización.');
    };
    comprobar();
    await datos.base.transaction('rw', datos.base.tables, async () => {
      comprobar();
      await new DescargasLocales(datos.base, ambito!.contexto).adoptarCotizacion({
        ...final.cotizacion,
        cliente_nombre: final.cliente_nombre,
        partidas: final.partidas,
        nota_venta_id: final.nota_venta_id,
      });
      comprobar();
    });
    this.sync.sincronizarAhora();
  }
  async aplicarAccion() {
    const accion = this.accion(),
      d = this.datos();
    if (
      !accion ||
      !d ||
      this.procesando() ||
      !this.oficialEnLinea() ||
      !(accion === 'enviar' ? this.editar() : this.resolver())
    )
      return;
    const referencia = this.acceso.sesion();
    this.procesando.set(true);
    this.errorAccion.set('');
    this.mensaje.set('');
    try {
      const final = await this.cliente.cambiarEstado(d.cotizacion.id, accion, d.cotizacion.version);
      if (!this.destruido && this.id() === final.cotizacion.id) {
        await this.adoptar(final, referencia);
        this.mensaje.set('Estado actualizado.');
      }
    } catch (e) {
      if (!this.destruido) {
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo confirmar el cambio. Actualiza la cotización antes de volver a intentar.',
        );
        if (e instanceof ApiError && e.status === 409) this.recargar();
      }
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
}
