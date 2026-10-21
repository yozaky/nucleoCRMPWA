import { BotonPdfComponent } from './boton-pdf.component.js';
import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { crearId, type NotaVentaDetalle } from 'shared';
import { SyncService } from '../../core/sync.service.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ClienteNotasVenta, ESCRITURA_NOTAS_VENTA } from './cliente-notas-venta.js';
import { NotaVentaDetalleComponent } from './nota-venta-detalle.component.js';
import { NotaVentaAccionesComponent } from './nota-venta-acciones.component.js';
@Component({
  selector: 'nu-nota-venta',
  imports: [
    BotonPdfComponent,
    RouterLink,
    IonButton,
    IonContent,
    EsqueletoListaComponent,
    NotaVentaDetalleComponent,
    NotaVentaAccionesComponent,
  ],
  providers: [ClienteNotasVenta],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/notas-venta">Volver a notas de venta</a>
      @if (errorAccion()) {
        <p role="alert">{{ errorAccion() }}</p>
      }
      @if (requiereActualizar()) {
        <p role="status">Actualiza la nota antes de volver a intentar.</p>
      }
      @if (cargando()) {
        <h1>Nota de venta</h1>
        <nu-esqueleto-lista [filas]="5" />
      } @else if (error()) {
        <h1>Nota de venta</h1>
        <p role="alert">{{ error() }}</p>
        <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
      } @else if (datos(); as d) {
        <div class="acciones">
          <nu-boton-pdf
            [referencia]="d.nota_venta.id + ':' + d.nota_venta.version"
            [cargar]="cargarPdf"
            [deshabilitado]="procesando()"
          />
        </div>
        @if (editar() && !reintento() && !requiereActualizar()) {
          <div class="acciones">
            <ion-button
              fill="outline"
              [disabled]="procesando() || reintento() || requiereActualizar()"
              [routerLink]="['/ventas/notas-venta', d.nota_venta.id, 'editar']"
              >Editar borrador</ion-button
            >
          </div>
        }
        <nu-nota-venta-detalle
          [cabecera]="d.nota_venta"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
        />
        <nu-nota-venta-acciones
          [puedeEmitir]="editar()"
          [puedeCancelar]="puedeCancelar()"
          [ocupado]="procesando()"
          [bloqueado]="requiereActualizar()"
          [reintento]="reintento()"
          (emitir)="operar('emitir')"
          (cancelar)="operar('cancelar', $event)"
        />
        <div class="acciones">
          <a [routerLink]="['/clientes', d.nota_venta.cliente_id]">Consultar cliente</a>
          @if (verOrigen() && d.nota_venta.pedido_id) {
            <a [routerLink]="['/ventas/pedidos', d.nota_venta.pedido_id]"
              >Consultar pedido de origen</a
            >
          }
          @if (verOrigen() && d.nota_venta.cotizacion_id) {
            <a [routerLink]="['/ventas/cotizaciones', d.nota_venta.cotizacion_id]"
              >Consultar cotización de origen</a
            >
          }
          <ion-button fill="outline" [disabled]="procesando()" (click)="recargar()"
            >Actualizar nota</ion-button
          >
        </div>
      }
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class NotaVentaPage {
  readonly cargarPdf = () => {
    const d = this.datos();
    if (!d)
      throw new ApiError(404, 'NO_ENCONTRADO', 'Actualiza la nota de venta antes de abrir el PDF.');
    return this.cliente.pdf(d.nota_venta.id, d.nota_venta.folio);
  };

  private readonly sync = inject(SyncService);
  private destruido = false;
  private emision: { id: string; version: number; clave: string } | null = null;
  readonly procesando = signal(false);
  readonly reintento = signal(false);
  readonly requiereActualizar = signal(false);
  readonly errorAccion = signal('');
  readonly editar = computed(
    () =>
      this.acceso.permite(ESCRITURA_NOTAS_VENTA) &&
      this.red.enLinea() &&
      this.datos()?.nota_venta.estado === 'borrador' &&
      this.datos()?.nota_venta.creado_por === this.acceso.sesion()?.perfil.membresia.id,
  );
  readonly puedeCancelar = computed(
    () =>
      this.acceso.permite(ESCRITURA_NOTAS_VENTA) &&
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'ventas.cancelar' }) &&
      this.datos()?.nota_venta.estado === 'emitida' &&
      /^0(?:\.0+)?$/.test(this.datos()?.nota_venta.total_pagado ?? ''),
  );
  readonly id = input.required<string>();
  private readonly cliente = inject(ClienteNotasVenta);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly datos = signal<NotaVentaDetalle | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  verOrigen() {
    return this.acceso.sesion()?.perfil.membresia.rol !== 'caja_almacen';
  }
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
          if (vigente) {
            this.datos.set(d);
            this.requiereActualizar.set(false);
            if (
              d.nota_venta.estado !== 'borrador' ||
              this.emision?.id !== id ||
              this.emision.version !== d.nota_venta.version
            ) {
              this.emision = null;
              this.reintento.set(false);
            }
          }
        })
        .catch((e) => {
          if (vigente)
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo abrir la nota. Revisa el enlace o vuelve a intentar.',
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
    this.errorAccion.set('');
    this.revision.update((n) => n + 1);
  }
  async operar(accion: 'emitir' | 'cancelar', motivo = '') {
    const d = this.datos(),
      revision = this.revision();
    if (
      !d ||
      this.procesando() ||
      this.requiereActualizar() ||
      (accion === 'emitir' ? !this.editar() : !this.puedeCancelar())
    )
      return;
    if (accion === 'emitir' && !this.emision)
      this.emision = { id: d.nota_venta.id, version: d.nota_venta.version, clave: crearId() };
    this.procesando.set(true);
    this.errorAccion.set('');
    const vigente = () =>
      !this.destruido &&
      this.id() === d.nota_venta.id &&
      this.revision() === revision &&
      this.datos() === d;
    try {
      const e = this.emision;
      const final =
        accion === 'emitir' && e
          ? await this.cliente.emitir(e.id, e.version, e.clave)
          : await this.cliente.cancelar(d.nota_venta.id, d.nota_venta.version, motivo);
      if (vigente()) {
        this.datos.set(final);
        this.emision = null;
        this.reintento.set(false);
        this.sync.sincronizarAhora();
      }
    } catch (e) {
      if (vigente()) {
        const incierto = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
        if (accion === 'emitir' && incierto) this.reintento.set(true);
        else {
          this.requiereActualizar.set(true);
          this.reintento.set(false);
        }
        this.errorAccion.set(
          e instanceof ApiError ? e.message : 'No se pudo confirmar el cambio. Revisa la nota.',
        );
      }
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
}
