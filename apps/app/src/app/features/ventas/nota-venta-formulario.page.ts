import type { ClienteOpcion } from './cotizacion-cabecera.component.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { adoptarNotaVentaAutorizada } from './nota-venta-adopcion.js';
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
import { ReactiveFormsModule } from '@angular/forms';
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { IonAlert, IonButton, IonContent } from '@ionic/angular';
import { notaVentaCrearEntradaSchema, type NotaVentaDetalle } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { ClienteNotasVenta, ESCRITURA_NOTAS_VENTA } from './cliente-notas-venta.js';
import { crearCabeceraNota } from './cabecera-nota.js';
import {
  crearPartidaBorrador,
  crearPartidasBorrador,
  entradaPartidas,
} from './partidas-borrador.js';
import { NotaVentaCabeceraComponent } from './nota-venta-cabecera.component.js';
import { CotizacionPartidasComponent } from './cotizacion-partidas.component.js';
import { SelectorProductoCotizacionComponent } from './selector-producto-cotizacion.component.js';
import { partidaDesdeProducto, type ProductoParaCotizar } from './producto-cotizacion.js';
@Component({
  selector: 'nu-nota-venta-formulario',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonContent,
    IonAlert,
    NotaVentaCabeceraComponent,
    CotizacionPartidasComponent,
    SelectorProductoCotizacionComponent,
  ],
  providers: [ClienteNotasVenta],
  templateUrl: './nota-venta-formulario.page.html',
  styleUrl: './ventas.css',
})
export class NotaVentaFormularioPage {
  readonly origen = computed(
    () => !!(this.anterior()?.nota_venta.pedido_id || this.anterior()?.nota_venta.cotizacion_id),
  );
  readonly confirmarSalida = signal(false);
  private salida: Promise<boolean> | null = null;
  private resolverSalida: ((valor: boolean) => void) | null = null;
  private descartado = false;
  readonly botonesSalida = [
    { text: 'Seguir editando', role: 'cancel', handler: () => this.terminarSalida(false) },
    {
      text: 'Descartar captura y salir',
      role: 'destructive',
      handler: () => this.terminarSalida(true),
    },
  ];
  readonly id = input<string | null>(null);
  readonly anterior = signal<NotaVentaDetalle | null>(null);
  readonly cargando = signal(false);
  readonly cargaFallida = signal(false);
  readonly conflicto = signal(false);
  readonly confirmarRecarga = signal(false);
  readonly botonesRecarga = [
    { text: 'Conservar captura', role: 'cancel' },
    {
      text: 'Recargar y descartar captura',
      role: 'confirm',
      handler: () => {
        const id = this.id();
        if (id) void this.cargar(id);
      },
    },
  ];
  private revisionCarga = 0;
  private readonly cliente = inject(ClienteNotasVenta);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly acceso = inject(AccesoService);
  private readonly router = inject(Router);
  readonly red = inject(RedService);
  readonly formulario = crearCabeceraNota();
  readonly partidas = crearPartidasBorrador();
  readonly clientes = signal<readonly ClienteOpcion[]>([]);
  readonly cargandoClientes = signal(false);
  readonly errorClientes = signal('');
  readonly productos = signal<readonly ProductoParaCotizar[]>([]);
  readonly cargandoProductos = signal(false);
  readonly errorProductos = signal('');
  readonly selectorAbierto = signal(false);
  readonly siguienteProducto = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly guardado = signal<string | null>(null);
  readonly error = signal('');
  readonly indeterminado = signal(false);
  readonly permiso = computed(() => this.acceso.permite(ESCRITURA_NOTAS_VENTA));
  private revisionClientes = 0;
  private revisionProductos = 0;
  private destruido = false;
  private busquedaProducto = '';
  constructor() {
    const ventana = inject(DOCUMENT).defaultView;
    const antesDeCerrar = (e: BeforeUnloadEvent) => {
      if (!this.guardado() && (this.formulario.dirty || this.partidas.dirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    ventana?.addEventListener('beforeunload', antesDeCerrar);
    const zona = this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'America/Mexico_City';
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
    this.formulario.controls.fecha_emision.setValue(
      `${parte('year')}-${parte('month')}-${parte('day')}`,
    );
    effect(() => {
      const bloquear =
        this.guardando() ||
        !this.permiso() ||
        !!this.guardado() ||
        this.indeterminado() ||
        this.cargando() ||
        this.cargaFallida();
      if (bloquear) {
        this.formulario.disable({ emitEvent: false });
        this.partidas.disable({ emitEvent: false });
      } else {
        this.formulario.enable({ emitEvent: false });
        if (this.origen()) {
          this.formulario.controls.cliente_id.disable({ emitEvent: false });
          this.partidas.disable({ emitEvent: false });
        } else this.partidas.enable({ emitEvent: false });
      }
    });
    inject(DestroyRef).onDestroy(() => {
      ventana?.removeEventListener('beforeunload', antesDeCerrar);
      this.terminarSalida(false);
      this.destruido = true;
      this.revisionClientes++;
      this.revisionProductos++;
      this.revisionCarga++;
    });
    void this.buscarClientes('');
    effect(() => {
      const id = this.id();
      if (id)
        untracked(() => {
          void this.cargar(id);
        });
    });
  }
  async cargar(id: string) {
    this.descartado = false;
    const revision = ++this.revisionCarga;
    this.cargando.set(true);
    this.cargaFallida.set(false);
    this.error.set('');
    try {
      const d = await this.cliente.consultar(id);
      if (this.destruido || revision !== this.revisionCarga) return;
      if (
        d.nota_venta.estado !== 'borrador' ||
        d.nota_venta.creado_por !== this.acceso.sesion()?.perfil.membresia.id
      )
        throw new ApiError(403, 'SIN_PERMISO', 'Solo puedes editar tus propios borradores.');
      this.anterior.set(d);
      this.clientes.update((c) => [
        { id: d.nota_venta.cliente_id, nombre: d.cliente_nombre },
        ...c.filter((c) => c.id !== d.nota_venta.cliente_id),
      ]);
      const f = d.nota_venta;
      this.formulario.reset({
        cliente_id: f.cliente_id,
        fecha_emision: f.fecha_emision,
        condicion_pago: f.condicion_pago,
        notas: f.notas ?? '',
      });
      this.partidas.clear();
      for (const p of d.partidas) this.partidas.push(crearPartidaBorrador(p));
      this.partidas.markAsPristine();
      this.conflicto.set(false);
      this.indeterminado.set(false);
    } catch (e) {
      if (!this.destruido && revision === this.revisionCarga) {
        this.cargaFallida.set(true);
        this.error.set(
          e instanceof ApiError ? e.message : 'No se pudo abrir el borrador. Revisa el enlace.',
        );
      }
    } finally {
      if (!this.destruido && revision === this.revisionCarga) this.cargando.set(false);
    }
  }
  ionViewWillEnter() {
    if (!this.descartado) return;
    this.descartado = false;
    const id = this.id();
    if (id) {
      void this.cargar(id);
      return;
    }
    const fecha = this.formulario.controls.fecha_emision.value;
    this.formulario.reset({
      cliente_id: '',
      fecha_emision: fecha,
      condicion_pago: 'contado',
      notas: '',
    });
    this.partidas.clear();
    this.partidas.push(crearPartidaBorrador());
    this.partidas.markAsPristine();
    this.error.set('');
    this.indeterminado.set(false);
    this.conflicto.set(false);
  }
  puedeSalir(): boolean | Promise<boolean> {
    if (this.guardado()) return true;
    if (this.guardando()) return false;
    if (!this.formulario.dirty && !this.partidas.dirty) return true;
    if (!this.salida) {
      this.salida = new Promise<boolean>((resolver) => {
        this.resolverSalida = resolver;
      });
      this.confirmarSalida.set(true);
    }
    return this.salida;
  }
  terminarSalida(valor: boolean) {
    if (valor) {
      this.descartado = true;
      this.formulario.markAsPristine();
      this.partidas.markAsPristine();
    }
    const resolver = this.resolverSalida;
    this.resolverSalida = null;
    this.salida = null;
    this.confirmarSalida.set(false);
    resolver?.(valor);
  }
  reintentarCarga() {
    const id = this.id();
    if (id) void this.cargar(id);
  }
  async buscarClientes(q: string) {
    const revision = ++this.revisionClientes;
    this.cargandoClientes.set(true);
    this.errorClientes.set('');
    try {
      const filas = await this.cliente.clientes(q);
      if (revision !== this.revisionClientes || this.destruido) return;
      const actual = this.clientes().find(
        (c) => c.id === this.formulario.controls.cliente_id.value,
      );
      this.clientes.set(
        actual && !filas.some((c) => c.id === actual.id) ? [actual, ...filas] : filas,
      );
    } catch (e) {
      if (revision === this.revisionClientes && !this.destruido)
        this.errorClientes.set(
          e instanceof ApiError ? e.message : 'No se pudieron buscar los clientes.',
        );
    } finally {
      if (revision === this.revisionClientes && !this.destruido) this.cargandoClientes.set(false);
    }
  }
  abrirProductos() {
    if (!this.permiso() || this.guardando() || this.origen()) return;
    this.selectorAbierto.set(true);
    void this.buscarProductos('');
  }
  async buscarProductos(q: string, cursor: string | null = null) {
    const revision = ++this.revisionProductos;
    this.busquedaProducto = q;
    this.cargandoProductos.set(true);
    this.errorProductos.set('');
    this.productos.set([]);
    this.siguienteProducto.set(null);
    try {
      const r = await this.cliente.productos(q, cursor);
      if (revision !== this.revisionProductos || this.destruido) return;
      this.productos.set(r.datos);
      this.siguienteProducto.set(r.siguiente_cursor);
    } catch (e) {
      if (revision === this.revisionProductos && !this.destruido)
        this.errorProductos.set(
          e instanceof ApiError ? e.message : 'No se pudo buscar el catálogo.',
        );
    } finally {
      if (revision === this.revisionProductos && !this.destruido) this.cargandoProductos.set(false);
    }
  }
  masProductos() {
    void this.buscarProductos(this.busquedaProducto, this.siguienteProducto());
  }
  reintentarProductos() {
    void this.buscarProductos(this.busquedaProducto);
  }
  agregarProducto(p: ProductoParaCotizar) {
    if (!this.permiso() || this.guardando() || this.origen() || this.partidas.length >= 100) return;
    if (
      this.partidas.length === 1 &&
      !this.partidas.at(0).controls.descripcion.value.trim() &&
      !this.partidas.at(0).dirty
    )
      this.partidas.clear();
    this.partidas.push(crearPartidaBorrador(partidaDesdeProducto(p)));
    this.partidas.markAsDirty();
    this.selectorAbierto.set(false);
  }
  async guardar() {
    if (
      this.guardando() ||
      this.guardado() ||
      this.indeterminado() ||
      this.conflicto() ||
      this.cargando() ||
      this.cargaFallida() ||
      (this.id() && !this.anterior())
    )
      return;
    this.error.set('');
    this.formulario.markAllAsTouched();
    this.partidas.markAllAsTouched();
    if (!this.red.enLinea()) {
      this.error.set('Conéctate para guardar. Tu captura sigue en este formulario.');
      return;
    }
    if (!this.permiso()) {
      this.error.set('Tu cuenta no permite guardar notas de venta.');
      return;
    }
    const cabecera = this.formulario.getRawValue();
    const e = notaVentaCrearEntradaSchema.safeParse({
      ...cabecera,
      notas: cabecera.notas.trim() || null,
      partidas: entradaPartidas(this.partidas),
    });
    if (this.formulario.invalid || this.partidas.invalid || !e.success) {
      this.error.set('Revisa el cliente, las fechas y las partidas antes de guardar.');
      return;
    }
    this.guardando.set(true);
    const referencia = this.acceso.sesion();
    let respondida = false;
    try {
      const anterior = this.anterior();
      const d = anterior
        ? await this.cliente.actualizar(anterior.nota_venta.id, {
            ...(this.origen()
              ? {
                  fecha_emision: e.data.fecha_emision,
                  condicion_pago: e.data.condicion_pago,
                  notas: e.data.notas,
                }
              : e.data),
            version: anterior.nota_venta.version,
          })
        : await this.cliente.crear(e.data);
      respondida = true;
      if (this.destruido) return;
      await adoptarNotaVentaAutorizada(
        this.dispositivo,
        this.acceso,
        d,
        referencia,
        () => !this.destruido,
      );
      this.guardado.set(d.nota_venta.id);
      this.formulario.markAsPristine();
      this.partidas.markAsPristine();
      await this.router.navigate(['/ventas/notas-venta', d.nota_venta.id], { replaceUrl: true });
    } catch (e) {
      if (this.destruido) return;
      const incierto = respondida || (e instanceof ApiError && (e.status === 0 || e.status >= 500));
      this.indeterminado.set(incierto);
      this.conflicto.set(
        e instanceof ApiError && (e.code === 'VERSION_CONFLICT' || e.code === 'ESTADO_INVALIDO'),
      );
      this.error.set(
        incierto
          ? 'No se pudo confirmar el guardado. Revisa la nota en la lista antes de intentar de nuevo.'
          : e instanceof ApiError
            ? e.message
            : 'No se pudo guardar. Revisa los datos y vuelve a intentar.',
      );
    } finally {
      if (!this.destruido) this.guardando.set(false);
    }
  }
}
