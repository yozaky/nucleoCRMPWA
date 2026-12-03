import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonToggle,
} from '@ionic/angular';
import { FORMULARIO_MODAL } from '../../shared/modal-formulario.service.js';
import { productoCrearSchema, type ProductoRespuesta } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { ACCESO_CATALOGO, EditorProductos } from '../../data/editor-productos.js';
import { validarCampo } from '../acceso/formulario-acceso.js';
import { ImagenProductoComponent } from './imagen-producto.component.js';
import { SelectorCategoriaComponent } from './selector-categoria.component.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';

const texto = (esquema?: { safeParse(v: unknown): { success: boolean } }) =>
  new FormControl('', {
    nonNullable: true,
    validators: esquema
      ? validarCampo({
          safeParse: (v) => esquema.safeParse(typeof v === 'string' ? v.trim() || null : v),
        })
      : [],
  });
@Component({
  selector: 'nu-producto-formulario',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonToggle,
    ImagenProductoComponent,
    SelectorCategoriaComponent,
    CampoComponent,
    ControlCampoDirective,
  ],
  templateUrl: './producto-formulario.page.html',
  styleUrls: ['./catalogo.css', './producto-formulario.page.css'],
})
export class ProductoFormularioPage {
  private readonly acceso = inject(AccesoService);
  readonly moneda = this.acceso.moneda;
  private readonly api = inject(ApiClient);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  readonly red = inject(RedService);
  readonly modalCtx = inject(FORMULARIO_MODAL, { optional: true });
  readonly soloImagen = this.modalCtx?.parametros?.['seccion'] === 'imagen';
  readonly id = this.modalCtx
    ? (this.modalCtx.id ?? null)
    : (inject(ActivatedRoute, { optional: true })?.snapshot.paramMap.get('id') ?? null);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly guardado = signal<ProductoRespuesta | null>(null);
  readonly productoImagen = signal<ProductoRespuesta | null>(null);
  readonly imagenPendiente = signal(false);
  readonly imagenOcupada = signal(false);
  private readonly imagen = viewChild(ImagenProductoComponent);
  readonly error = signal('');
  readonly eliminado = signal(false);
  readonly eliminando = signal(false);
  readonly confirmarEliminacion = signal(false);
  readonly botonesEliminar = [
    { text: 'Conservar producto', role: 'cancel' },
    { text: 'Eliminar producto', role: 'destructive' },
  ];
  readonly opciones = signal<Awaited<ReturnType<EditorProductos['opciones']>> | null>(null);
  readonly costos = computed(() => this.acceso.permite({ permiso: 'costos.ver' }));
  readonly editable = computed(() => this.red.enLinea() && this.acceso.permite(ACCESO_CATALOGO));
  readonly puedeGuardar = computed(() => {
    const opciones = this.opciones();
    return (
      !!opciones?.unidades.length &&
      !!opciones.impuestos.length &&
      this.editable() &&
      !this.guardando() &&
      !this.eliminando() &&
      !this.imagenOcupada()
    );
  });
  readonly confirmarDescarte = signal(false);
  readonly botonesDescarte = [
    { text: 'Seguir editando', role: 'cancel' },
    { text: 'Descartar cambios', role: 'destructive' },
  ];
  private resolver: ((v: boolean) => void) | null = null;
  private salida: Promise<boolean> | null = null;
  private destruido = false;
  private revision = 0;
  private editor: EditorProductos | null = null;
  private anterior: ProductoRespuesta | null = null;
  readonly identificacion = [
    { clave: 'sku', etiqueta: 'SKU' },
    { clave: 'codigo_barras', etiqueta: 'Código de barras' },
    { clave: 'descripcion', etiqueta: 'Descripción' },
  ] as const;
  readonly detallesAbiertos = signal(false);
  readonly ayudas: Readonly<
    Partial<Record<'precio_venta' | 'costo' | 'stock_minimo', { texto: string; ejemplo: string }>>
  > = {
    precio_venta: {
      texto: 'Es el precio de una unidad. Indica abajo si ese precio ya incluye IVA.',
      ejemplo:
        'Si cobras 116.00 con IVA incluido, capta 116.00 y activa la opción de IVA incluido.',
    },
    costo: {
      texto: 'Es lo que le cuesta a tu negocio una unidad del producto.',
      ejemplo: 'Si pagaste 200.00 por cuatro piezas iguales, el costo unitario es 50.00.',
    },
    stock_minimo: {
      texto:
        'Cuando controlas inventario, este valor sirve de referencia para el aviso de existencias bajas.',
      ejemplo: 'Si quieres un aviso cuando queden menos de cinco piezas, escribe 5.',
    },
  };
  readonly formulario = new FormGroup({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(productoCrearSchema.shape.nombre),
    }),
    sku: texto(productoCrearSchema.shape.sku),
    codigo_barras: texto(productoCrearSchema.shape.codigo_barras),
    descripcion: texto(productoCrearSchema.shape.descripcion),
    precio_venta: new FormControl('0.00', {
      nonNullable: true,
      validators: validarCampo(productoCrearSchema.shape.precio_venta),
    }),
    costo: texto(productoCrearSchema.shape.costo),
    stock_minimo: texto(productoCrearSchema.shape.stock_minimo),
    tipo: new FormControl<'producto' | 'servicio'>('producto', { nonNullable: true }),
    unidad_id: texto(),
    impuesto_id: texto(),
    categoria_id: texto(),
    precio_incluye_iva: new FormControl(true, { nonNullable: true }),
    controla_inventario: new FormControl(false, { nonNullable: true }),
    activo: new FormControl(true, { nonNullable: true }),
  });
  constructor() {
    if (this.modalCtx) {
      this.modalCtx.puedeSalir = () => this.puedeSalir();
      void this.abrir();
    }
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.revision++;
      this.resolver?.(false);
    });
  }
  ionViewWillEnter() {
    void this.abrir();
  }
  private async abrir() {
    const revision = ++this.revision;
    this.cargando.set(true);
    this.error.set('');
    this.guardado.set(null);
    this.eliminado.set(false);
    this.opciones.set(null);
    this.productoImagen.set(null);
    this.editor = null;
    this.anterior = null;
    try {
      const datos = await this.dispositivo.abrir();
      const editor = new EditorProductos(datos, this.acceso, this.api, this.red.enLinea);
      const opciones = await editor.opciones();
      const p = this.id ? await editor.cargar(this.id) : null;
      if (revision !== this.revision || this.destruido) return;
      this.editor = editor;
      this.anterior = p;
      this.productoImagen.set(p);
      this.opciones.set(opciones);
      this.formulario.reset({
        nombre: p?.nombre ?? '',
        sku: p?.sku ?? '',
        codigo_barras: p?.codigo_barras ?? '',
        descripcion: p?.descripcion ?? '',
        precio_venta: p?.precio_venta ?? '0.00',
        costo: p?.costo ?? '',
        stock_minimo: p?.stock_minimo ?? '',
        tipo: p?.tipo ?? 'producto',
        unidad_id:
          p?.unidad_id ??
          opciones.unidades.find((u) => u.clave_sat === 'H87')?.id ??
          opciones.unidades[0]?.id ??
          '',
        impuesto_id:
          p?.impuesto_id ??
          opciones.impuestos.find((i) => i.clave === 'iva_16')?.id ??
          opciones.impuestos[0]?.id ??
          '',
        categoria_id: p?.categoria_id ?? '',
        precio_incluye_iva: p?.precio_incluye_iva ?? true,
        controla_inventario: p?.controla_inventario ?? false,
        activo: p?.activo ?? true,
      });
    } catch (e) {
      if (revision === this.revision && !this.destruido)
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo abrir el formulario. Conéctate, sincroniza el catálogo y vuelve a Productos.',
        );
    } finally {
      if (revision === this.revision && !this.destruido) this.cargando.set(false);
    }
  }
  async guardar() {
    if (
      !this.editor ||
      this.guardando() ||
      this.eliminando() ||
      this.guardado() ||
      !this.editable()
    )
      return;
    this.formulario.markAllAsTouched();
    this.error.set('');
    const v = this.formulario.getRawValue();
    const entrada = productoCrearSchema.safeParse({
      ...v,
      nombre: v.nombre.trim(),
      sku: v.sku.trim() || null,
      codigo_barras: v.codigo_barras.trim() || null,
      descripcion: v.descripcion.trim() || null,
      categoria_id: v.categoria_id || null,
      costo: this.costos() ? v.costo || null : undefined,
      stock_minimo: v.stock_minimo || null,
      controla_inventario: v.tipo === 'producto' && v.controla_inventario,
    });
    if (!entrada.success) {
      this.detallesAbiertos.set(true);
      for (const problema of entrada.error.issues) {
        const c = this.formulario.get(String(problema.path[0]));
        c?.setErrors({ contrato: true });
      }
      this.error.set('Revisa los campos marcados. Usa punto decimal en precios y cantidades.');
      return;
    }
    this.guardando.set(true);
    this.formulario.disable({ emitEvent: false });
    const revision = this.revision;
    try {
      const p = await this.editor.guardar(entrada.data, this.anterior);
      if (revision !== this.revision || this.destruido) return;
      this.formulario.markAsPristine();
      this.guardado.set(p);
      this.productoImagen.set(p);
      if (!this.id && this.imagenPendiente()) await this.imagen()?.subir(p);
      if (revision !== this.revision || this.destruido) return;
      this.sync.sincronizarAhora();
      if (this.modalCtx && !this.imagenPendiente()) {
        await this.modalCtx.cerrar(true, 'Producto guardado.');
        return;
      }
    } catch (e) {
      if (!this.destruido && revision === this.revision)
        this.error.set(
          e instanceof ApiError && e.code === 'VERSION_CONFLICT'
            ? 'Otra persona modificó este producto. Vuelve a Productos y ábrelo de nuevo antes de guardar.'
            : e instanceof ApiError
              ? e.message
              : e instanceof Error
                ? e.message
                : 'No se pudo guardar. Revisa el catálogo antes de repetir.',
        );
    } finally {
      this.guardando.set(false);
      this.formulario.enable({ emitEvent: false });
    }
  }
  async eliminar(e: CustomEvent<{ role?: string }>) {
    this.confirmarEliminacion.set(false);
    const producto = this.productoImagen();
    if (
      e.detail.role !== 'destructive' ||
      !producto ||
      !this.editor ||
      !this.editable() ||
      this.eliminando() ||
      this.guardando() ||
      this.imagenOcupada()
    )
      return;
    const revision = this.revision;
    this.eliminando.set(true);
    this.error.set('');
    this.formulario.disable({ emitEvent: false });
    try {
      await this.editor.eliminar(producto);
      if (this.destruido || revision !== this.revision) return;
      this.formulario.markAsPristine();
      this.imagenPendiente.set(false);
      this.productoImagen.set(null);
      this.eliminado.set(true);
      this.sync.sincronizarAhora();
      if (this.modalCtx) {
        await this.modalCtx.cerrar(true, 'Producto eliminado.');
        return;
      }
    } catch (error) {
      if (this.destruido || revision !== this.revision) return;
      this.error.set(error instanceof Error ? error.message : 'No se pudo eliminar el producto.');
    } finally {
      if (!this.destruido && revision === this.revision) {
        this.eliminando.set(false);
        this.formulario.enable({ emitEvent: false });
      }
    }
  }
  puedeSalir(): Promise<boolean> {
    if (this.guardando() || this.eliminando() || this.imagenOcupada())
      return Promise.resolve(false);
    if ((!this.formulario.dirty || this.guardado()) && !this.imagenPendiente())
      return Promise.resolve(true);
    this.salida ??= new Promise((resolve) => {
      this.resolver = resolve;
      this.confirmarDescarte.set(true);
    });
    return this.salida;
  }
  imagenGuardada(p: ProductoRespuesta) {
    this.anterior = p;
    this.productoImagen.set(p);
    if (this.guardado()) this.guardado.set(p);
    if (this.soloImagen || (!this.id && this.guardado() && !this.guardando()))
      void this.modalCtx?.cerrar(true, 'Imagen guardada.');
  }
  seleccionarCategoria(id: string) {
    this.formulario.controls.categoria_id.setValue(id);
    this.formulario.markAsDirty();
  }
  cerrarDescarte(e: CustomEvent<{ role?: string }>) {
    this.confirmarDescarte.set(false);
    this.resolver?.(e.detail.role === 'destructive');
    this.resolver = null;
    this.salida = null;
  }
}
