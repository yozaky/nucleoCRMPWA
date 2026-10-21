import { BotonPdfComponent } from './boton-pdf.component.js';
import { ConvertirNotaComponent } from './convertir-nota.component.js';
import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonAlert, IonButton, IonContent } from '@ionic/angular';
import type { CotizacionDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import {
  ClienteCotizaciones,
  ESCRITURA_COTIZACIONES,
  type AccionCotizacion,
} from './cliente-cotizaciones.js';
import { CotizacionDetalleComponent } from './cotizacion-detalle.component.js';
@Component({
  selector: 'nu-cotizacion',
  imports: [
    BotonPdfComponent,
    ConvertirNotaComponent,
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    EsqueletoListaComponent,
    CotizacionDetalleComponent,
  ],
  providers: [ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/cotizaciones">Volver a cotizaciones</a>
      @if (errorAccion()) {
        <p role="alert">{{ errorAccion() }}</p>
      }
      @if (mensaje()) {
        <p role="status">{{ mensaje() }}</p>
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
        <div class="acciones">
          <nu-boton-pdf
            [referencia]="d.cotizacion.id + ':' + d.cotizacion.version"
            [cargar]="cargarPdf"
            [deshabilitado]="procesando()"
          />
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
              [routerLink]="['/ventas/cotizaciones', d.cotizacion.id, 'editar']"
              >Editar borrador</ion-button
            >
            <ion-button fill="outline" [disabled]="procesando()" (click)="accion.set('enviar')"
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
        @if (procesando()) {
          <p role="status">Actualizando estado…</p>
        }

        @if (d.nota_venta_id) {
          <div class="acciones">
            <a [routerLink]="['/ventas/notas-venta', d.nota_venta_id]">Consultar nota de venta</a>
          </div>
        } @else if (convertibleNota()) {
          <nu-convertir-nota
            [deshabilitado]="procesando() || conversionIncierta()"
            (convertir)="crearNota($event)"
          />
        }
        <nu-cotizacion-detalle
          [cabecera]="d.cotizacion"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
        />
        <div class="acciones">
          <a [routerLink]="['/clientes', d.cotizacion.cliente_id]">Consultar cliente</a
          ><ion-button fill="outline" [disabled]="procesando()" (click)="recargar()"
            >Actualizar cotización</ion-button
          >
        </div>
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
        message="Se creará un pedido confirmado con las partidas y los precios acordados. La cotización quedará convertida."
        [buttons]="botonesPedido"
        (didDismiss)="confirmarPedido.set(false)"
      /></main
  ></ion-content>`,
  styleUrl: './ventas.css',
})
export class CotizacionPage {
  readonly cargarPdf = () => {
    const d = this.datos();
    if (!d)
      throw new ApiError(404, 'NO_ENCONTRADO', 'Actualiza la cotización antes de abrir el PDF.');
    return this.cliente.pdf(d.cotizacion.id, d.cotizacion.folio);
  };

  readonly convertibleNota = computed(
    () =>
      this.datos()?.cotizacion.estado === 'aceptada' &&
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
    this.procesando.set(true);
    this.errorAccion.set('');
    try {
      const n = await this.cliente.convertirNota(d.cotizacion.id, d.cotizacion.version, condicion);
      if (!this.destruido && this.id() === d.cotizacion.id) {
        this.conversionIncierta.set(true);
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
      this.datos()?.cotizacion.creado_por === this.acceso.sesion()?.perfil.membresia.id &&
      this.acceso.permite(ESCRITURA_COTIZACIONES) &&
      this.red.enLinea(),
  );
  readonly id = input.required<string>();
  private readonly cliente = inject(ClienteCotizaciones);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly datos = signal<CotizacionDetalle | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
    effect((limpiar) => {
      const id = this.id();
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      this.red.enLinea();
      let vigente = true;
      this.datos.set(null);
      this.cargando.set(true);
      this.error.set('');
      void Promise.resolve()
        .then(() => this.cliente.consultar(id))
        .then((d) => {
          if (vigente) this.datos.set(d);
        })
        .catch((e) => {
          if (vigente)
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo abrir la cotización. Revisa el enlace o vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente) this.cargando.set(false);
        });
      limpiar(() => {
        vigente = false;
      });
    });
  }
  ionViewWillEnter() {
    this.recargar();
  }
  recargar() {
    this.conversionIncierta.set(false);
    this.revision.update((n) => n + 1);
  }
  async aplicarAccion() {
    const accion = this.accion(),
      d = this.datos();
    if (!accion || !d || this.procesando()) return;
    this.procesando.set(true);
    this.errorAccion.set('');
    this.mensaje.set('');
    try {
      const final = await this.cliente.cambiarEstado(d.cotizacion.id, accion, d.cotizacion.version);
      if (!this.destruido && this.id() === final.cotizacion.id) {
        this.datos.set(final);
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
