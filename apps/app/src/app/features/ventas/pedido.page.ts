import { BotonPdfComponent } from './boton-pdf.component.js';
import { ConvertirNotaComponent } from './convertir-nota.component.js';
import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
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
  providers: [ClientePedidos, ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/pedidos">Volver a pedidos</a>
      @if (errorAccion()) {
        <p role="alert">{{ errorAccion() }}</p>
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
            [deshabilitado]="procesando()"
          />
          @if (editar()) {
            <ion-button
              [disabled]="procesando() || incierto()"
              [routerLink]="['/ventas/pedidos', d.pedido.id, 'editar']"
              >Editar borrador</ion-button
            >
            <ion-button
              fill="outline"
              [disabled]="procesando() || incierto()"
              (click)="accion.set('confirmar')"
              >Confirmar pedido</ion-button
            >
          }
        </div>
        @if (!escritura()) {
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
        />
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
            : 'El pedido quedará cancelado y conservará sus partidas y el motivo.'
        "
        [buttons]="botonesAccion()"
        (didDismiss)="accion.set(null)"
      /></main
  ></ion-content>`,
  styleUrl: './ventas.css',
})
export class PedidoPage {
  readonly cargarPdf = () => {
    const d = this.datos();
    if (!d) throw new ApiError(404, 'NO_ENCONTRADO', 'Actualiza el pedido antes de abrir el PDF.');
    return this.cliente.pdf(d.pedido.id, d.pedido.folio);
  };

  private readonly router = inject(Router);
  readonly convertibleNota = computed(
    () =>
      ['confirmado', 'parcial', 'surtido'].includes(this.datos()?.pedido.estado ?? '') &&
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
    if (!d || !this.convertibleNota() || this.procesando() || this.incierto()) return;
    this.procesando.set(true);
    this.errorAccion.set('');
    try {
      const n = await this.cliente.convertirNota(d.pedido.id, d.pedido.version, condicion);
      if (!this.destruido && this.id() === d.pedido.id) {
        this.incierto.set(true);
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
  readonly editar = computed(
    () =>
      this.escritura() &&
      this.red.enLinea() &&
      this.datos()?.pedido.estado === 'borrador' &&
      this.datos()?.pedido.creado_por === this.acceso.sesion()?.perfil.membresia.id,
  );
  readonly puedeSurtir = computed(
    () =>
      this.escritura() &&
      this.red.enLinea() &&
      ['confirmado', 'parcial'].includes(this.datos()?.pedido.estado ?? ''),
  );
  readonly puedeCancelar = computed(
    () =>
      this.escritura() &&
      this.red.enLinea() &&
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
  readonly datos = signal<PedidoDetalle | null>(null);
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
      void this.cliente
        .consultar(id)
        .then((d) => {
          if (vigente) this.datos.set(d);
        })
        .catch((e) => {
          if (vigente)
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo abrir el pedido. Revisa el enlace o vuelve a intentar.',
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
    if (this.procesando()) return;
    this.incierto.set(false);
    this.errorAccion.set('');
    this.motivo.set('');
    this.revision.update((n) => n + 1);
  }
  async operar(accion: 'confirmar' | 'cancelar' | 'surtir', partidas: SurtidoCaptura[] = []) {
    const d = this.datos(),
      revision = this.revision();
    if (!d || this.procesando() || this.incierto()) return;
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
        this.datos.set(f);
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
