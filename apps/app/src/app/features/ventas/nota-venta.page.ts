import { ModalDocumentoService } from './modal-documento.service.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { NotasVentaLocales } from '../../data/notas-venta-locales.js';
import { RepositorioNotasVenta } from '../../data/repositorio-notas-venta.js';
import { permiteCobrarLocal } from '../cobranza/acceso-cobro-local.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { adoptarNotaVentaAutorizada } from './nota-venta-adopcion.js';
import { permiteCapturarNotaLocal } from './acceso-notas-venta.js';
import { BotonComprobanteVisualComponent } from './boton-comprobante-visual.component.js';
import { BotonPdfComponent } from './boton-pdf.component.js';
import { BotonTextoWhatsappComponent } from './boton-texto-whatsapp.component.js';
import type { DatosComprobanteVisual } from './comprobante-visual.js';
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
import { DuplicarDocumentoService } from '../panel/duplicar-documento.service.js';
@Component({
  selector: 'nu-nota-venta',
  imports: [
    BotonComprobanteVisualComponent,
    BotonPdfComponent,
    BotonTextoWhatsappComponent,
    RouterLink,
    IonButton,
    IonContent,
    EsqueletoListaComponent,
    NotaVentaDetalleComponent,
    NotaVentaAccionesComponent,
  ],
  providers: [ModalDocumentoService, ClienteNotasVenta],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas/notas-venta">Volver a notas de venta</a>
      @if (errorAccion()) {
        <p role="alert">{{ errorAccion() }}</p>
      }
      @if (pdfPreparado() && !revisar()) {
        <p class="ayuda" role="status">PDF disponible sin conexión.</p>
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
        @if (emisionPendiente()) {
          <p role="status">
            Emisión pendiente de enviar. El servidor confirmará el saldo y las existencias.
          </p>
        }
        <div class="acciones">
          <nu-boton-pdf
            [referencia]="
              d.nota_venta.id + ':' + d.nota_venta.version + ':' + revisionLocal() + ':' + revisar()
            "
            [cargar]="cargarPdf"
            [local]="pdfLocal()"
            [deshabilitado]="procesando() || revisar()"
          />
          @if (comprobanteVisual(); as cv) {
            <nu-boton-comprobante-visual [datos]="cv" [deshabilitado]="procesando() || revisar()" />
            <nu-boton-texto-whatsapp [datos]="cv" [deshabilitado]="procesando() || revisar()" />
          }
        </div>
        @if (editar() && !reintento() && !requiereActualizar()) {
          <div class="acciones">
            <ion-button
              fill="outline"
              [disabled]="procesando() || reintento() || requiereActualizar()"
              (click)="formularios.abrir('nota', d.nota_venta.id)"
              >Editar borrador</ion-button
            >
          </div>
        }
        <nu-nota-venta-detalle
          [cabecera]="d.nota_venta"
          [pendiente]="pendiente()"
          [revisar]="revisar()"
          [folioLocal]="folioLocal()"
          [partidas]="d.partidas"
          [clienteNombre]="d.cliente_nombre"
        />
        @if (revisar()) {
          <p><a routerLink="/sincronizacion">Revisar cambios pendientes</a></p>
        }
        <nu-nota-venta-acciones
          [(motivo)]="motivo"
          [puedeEmitir]="editar() && (!reintento() || oficialEnLinea())"
          [enCola]="!oficialEnLinea()"
          [puedeCancelar]="puedeCancelar()"
          [ocupado]="procesando()"
          [bloqueado]="requiereActualizar()"
          [reintento]="reintento()"
          (emitir)="operar('emitir')"
          (cancelar)="operar('cancelar', $event)"
        />
        <div class="acciones">
          <a [routerLink]="['/clientes', d.nota_venta.cliente_id]">Consultar cliente</a>
          @if (puedeCobrar() && (emisionPendiente() || d.nota_venta.estado === 'emitida')) {
            <a href="" (click)="registrarCobro($event, d.nota_venta.cliente_id)">{{
              textos.registrar
            }}</a>
          }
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
          <ion-button fill="outline" [disabled]="procesando()" (click)="duplicarNota(d)"
            >Duplicar nota de venta</ion-button
          >
        </div>
      }
    </main></ion-content
  >`,
  styleUrl: './ventas.css',
})
export class NotaVentaPage {
  readonly formularios = inject(ModalDocumentoService);
  private readonly modales = inject(ModalFormularioService);
  private readonly duplicarSvc = inject(DuplicarDocumentoService);
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  readonly pdfPreparado = signal(false);
  readonly revisionLocal = signal(0);
  readonly comprobanteVisual = computed<DatosComprobanteVisual | null>(() => {
    const d = this.datos();
    if (!d) return null;
    const n = d.nota_venta;
    return {
      tipo: 'Nota de venta',
      negocio: this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'Núcleo',
      folio: n.folio,
      moneda: n.moneda,
      fecha: n.fecha_emision,
      cliente: d.cliente_nombre,
      estadoTexto:
        n.estado === 'cancelada'
          ? 'Cancelada'
          : n.estado === 'borrador'
            ? 'Borrador'
            : n.estatus_cobro === 'pagada'
              ? 'Pagada'
              : 'Pendiente de cobro',
      subtotal: n.subtotal,
      impuestos: n.impuestos_total,
      total: n.total,
      saldo: n.estado === 'emitida' && parseFloat(n.saldo) > 0 ? n.saldo : null,
      partidas: d.partidas,
    };
  });
  readonly pdfLocal = computed(
    () =>
      !this.revisar() &&
      (this.pendiente() || this.folioLocal() || !this.red.enLinea() || !this.acceso.sesion()),
  );
  readonly cargarPdf = async () => {
    const d = this.datos();
    if (!d)
      throw new ApiError(404, 'NO_ENCONTRADO', 'Actualiza la nota de venta antes de abrir el PDF.');
    if (!this.pdfLocal()) return this.cliente.pdf(d.nota_venta.id, d.nota_venta.folio);
    const datos = await this.dispositivo.abrir(),
      lector = new NotasVentaLocales(datos, this.acceso);
    const antes = await lector.cargar(d.nota_venta.id);
    if (!antes) throw new ApiError(404, 'NO_ENCONTRADO', 'La nota ya no está disponible.');
    const captura = await lector.documentoPdf(d.nota_venta.id),
      motor = await import('./pdf-local.js');
    const archivo = await motor.generarPdfNotaVentaLocal(captura);
    const actual = await lector.cargar(d.nota_venta.id);
    await lector.empresaPdf();
    if (
      !actual ||
      actual.revision_local !== antes.revision_local ||
      this.id() !== d.nota_venta.id ||
      this.destruido
    )
      throw new ApiError(409, 'VERSION_CONFLICT', 'La nota cambió. Vuelve a generar el PDF.');
    return archivo;
  };

  private readonly sync = inject(SyncService);
  private destruido = false;
  private emision: { id: string; version: number; clave: string } | null = null;
  readonly procesando = signal(false);
  readonly reintento = signal(false);
  readonly requiereActualizar = signal(false);
  readonly errorAccion = signal('');
  readonly motivo = signal('');
  readonly editar = computed(
    () =>
      permiteCapturarNotaLocal(this.acceso) &&
      !this.emisionPendiente() &&
      !this.revisar() &&
      this.datos()?.nota_venta.estado === 'borrador' &&
      this.datos()?.nota_venta.creado_por ===
        (this.acceso.sesion()?.perfil ?? this.acceso.local())?.membresia.id,
  );
  readonly puedeCancelar = computed(
    () =>
      this.acceso.permite(ESCRITURA_NOTAS_VENTA) &&
      this.oficialEnLinea() &&
      this.acceso.permite({ permiso: 'ventas.cancelar' }) &&
      this.datos()?.nota_venta.estado === 'emitida' &&
      /^0(?:\.0+)?$/.test(this.datos()?.nota_venta.total_pagado ?? ''),
  );
  readonly id = input.required<string>();
  private readonly cliente = inject(ClienteNotasVenta);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly datos = signal<NotaVentaDetalle | null>(null, {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  private readonly dispositivo = inject(DatosDispositivoService);
  readonly pendiente = signal(false);
  readonly puedeCobrar = computed(() => permiteCobrarLocal(this.acceso));
  readonly emisionPendiente = signal(false);
  readonly revisar = signal(false);
  readonly folioLocal = signal(false);
  readonly oficialEnLinea = computed(
    () =>
      !!this.acceso.sesion() &&
      this.red.enLinea() &&
      !this.pendiente() &&
      !this.revisar() &&
      !this.folioLocal(),
  );
  private referenciaMostrada:
    ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']> | undefined;
  private idMostrado: string | null = null;
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  verOrigen() {
    return (this.acceso.sesion()?.perfil ?? this.acceso.local())?.membresia.rol !== 'caja_almacen';
  }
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
        this.motivo.set('');
        this.emision = null;
        this.reintento.set(false);
        this.requiereActualizar.set(false);
        this.datos.set(null);
        this.revisionLocal.set(0);
        this.pendiente.set(false);
        this.emisionPendiente.set(false);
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
          retirar = new NotasVentaLocales(d, this.acceso).observar(
            id,
            (f) => {
              if (!vigente) return;
              this.datos.set(f?.detalle ?? null);
              this.revisionLocal.set(f?.revision_local ?? 0);
              this.pendiente.set(f?.pendiente ?? false);
              this.emisionPendiente.set(f?.emision_pendiente ?? false);
              this.revisar.set(f?.revisar ?? false);
              this.folioLocal.set(f?.folio_local ?? false);
              this.cargando.set(false);
              this.error.set(
                f
                  ? ''
                  : 'La nota no está disponible en este dispositivo. Sincroniza para actualizarla.',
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
    if (this.requiereActualizar() || this.reintento()) {
      if (this.red.enLinea()) void this.recuperarEstado();
      return;
    }
    this.errorAccion.set('');
    this.revision.update((n) => n + 1);
    this.sync.sincronizarAhora();
  }
  duplicarNota(d: NotaVentaDetalle): void {
    const notas = d.nota_venta.notas;
    void this.duplicarSvc.duplicar({
      tipo: 'nota',
      clienteId: d.nota_venta.cliente_id,
      clienteNombre: d.cliente_nombre,
      partidas: d.partidas.map((p) => ({
        producto_id: p.producto_id ?? '',
        descripcion: p.descripcion,
        cantidad: p.cantidad,
        precio_unitario: p.precio_unitario,
        descuento_porcentaje: p.descuento_pct ?? '0.00',
        unidad: p.unidad ?? '',
      })),
      ...(notas ? { notas } : {}),
    });
  }
  async registrarCobro(evento: Event, clienteId: string) {
    evento.preventDefault();
    if (await this.modales.abrirPago(clienteId, this.datos()?.nota_venta.moneda)) this.recargar();
  }
  private async adoptar(final: NotaVentaDetalle, referencia: ReturnType<AccesoService['sesion']>) {
    await adoptarNotaVentaAutorizada(
      this.dispositivo,
      this.acceso,
      final,
      referencia,
      () => !this.destruido && this.id() === final.nota_venta.id,
    );
    this.sync.sincronizarAhora();
  }
  private async recuperarEstado() {
    const referencia = this.acceso.sesion();
    this.procesando.set(true);
    try {
      await this.adoptar(await this.cliente.consultar(this.id()), referencia);
      this.emision = null;
      this.reintento.set(false);
      this.requiereActualizar.set(false);
      this.errorAccion.set('');
    } catch (e) {
      if (!this.destruido)
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo comprobar el estado. Conéctate y vuelve a actualizar la nota.',
        );
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
  async operar(accion: 'emitir' | 'cancelar', motivo = '') {
    if (accion === 'emitir' && !this.oficialEnLinea() && !this.reintento()) {
      await this.emitirLocal();
      return;
    }
    const d = this.datos(),
      revision = this.revision();
    if (
      !d ||
      !this.oficialEnLinea() ||
      this.procesando() ||
      this.requiereActualizar() ||
      (accion === 'emitir' ? !this.editar() : !this.puedeCancelar())
    )
      return;
    const referencia = this.acceso.sesion();
    if (accion === 'emitir' && !this.emision)
      this.emision = { id: d.nota_venta.id, version: d.nota_venta.version, clave: crearId() };
    this.procesando.set(true);
    this.errorAccion.set('');
    const vigente = () =>
      !this.destruido &&
      this.id() === d.nota_venta.id &&
      this.revision() === revision &&
      this.acceso.sesion() === referencia;
    try {
      const e = this.emision;
      const final =
        accion === 'emitir' && e
          ? await this.cliente.emitir(e.id, e.version, e.clave)
          : await this.cliente.cancelar(d.nota_venta.id, d.nota_venta.version, motivo);
      if (vigente()) {
        await this.adoptar(final, referencia);
        this.motivo.set('');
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

  private async emitirLocal() {
    const id = this.id(),
      revisionLocal = this.revisionLocal(),
      referencia = this.acceso.sesion() ?? this.acceso.local();
    if (!referencia || !this.editar() || this.procesando() || this.requiereActualizar()) return;
    this.procesando.set(true);
    this.errorAccion.set('');
    const vigente = () =>
      !this.destruido &&
      this.id() === id &&
      (this.acceso.sesion() ?? this.acceso.local()) === referencia;
    try {
      const datos = await this.dispositivo.abrir(),
        ambito = datos.actual();
      if (!vigente() || !ambito) return;
      if (!vigente() || !datos.vigente(ambito)) return;
      await new RepositorioNotasVenta(datos.base, ambito.contexto).emitir(id, revisionLocal);
      if (vigente()) this.sync.sincronizarAhora();
    } catch (e) {
      if (vigente())
        this.errorAccion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo guardar la emisión en este dispositivo. Actualiza la nota y vuelve a intentar.',
        );
    } finally {
      if (!this.destruido) this.procesando.set(false);
    }
  }
}
