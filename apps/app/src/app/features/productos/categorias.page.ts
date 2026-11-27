import { Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ScrollingModule } from '@angular/cdk/scrolling';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  categoriaProductoSchema,
  categoriaProductoCrearSchema,
  categoriaProductoActualizarEntradaSchema,
  categoriaProductoEliminarSchema,
  type CategoriaProducto,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { ACCESO_CATALOGO, EditorProductos } from '../../data/editor-productos.js';
import { CategoriasLocales } from '../../data/categorias-locales.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { MotionEntradaDirective, MotionModalDirective } from '../../shared/motion-ui.js';
import { validarCampo } from '../acceso/formulario-acceso.js';
import { SelectorCategoriaComponent } from './selector-categoria.component.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
@Component({
  selector: 'nu-categorias',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ScrollingModule,
    IonAlert,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonModal,
    SelectorCategoriaComponent,
    CampoComponent,
    ControlCampoDirective,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    MotionModalDirective,
  ],
  templateUrl: './categorias.page.html',
  styleUrls: ['./catalogo.css', './categorias.page.css'],
})
export class CategoriasPage {
  private readonly acceso = inject(AccesoService);
  private readonly api = inject(ApiClient);
  private readonly datos = inject(DatosDispositivoService);
  private readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  readonly editar = computed(() => this.red.enLinea() && this.acceso.permite(ACCESO_CATALOGO));
  readonly categorias = signal<readonly CategoriaProducto[]>([]);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly ocupado = signal(false);
  readonly abierta = signal(false);
  private readonly modal = viewChild<IonModal>('modalCategoria');
  readonly puedeCerrarModal = async (_datos?: unknown, rol?: string) =>
    rol === 'guardado' || (await this.puedeSalir());
  readonly nombres = computed(() => new Map(this.categorias().map((c) => [c.id, c.nombre])));
  nombrePadre(c: CategoriaProducto) {
    return c.padre_id
      ? (this.nombres().get(c.padre_id) ?? 'Categoría superior')
      : 'Categoría principal';
  }
  readonly actual = signal<CategoriaProducto | null>(null);
  readonly borrando = signal<CategoriaProducto | null>(null);
  readonly busqueda = signal('');
  readonly pagina = signal(0);
  readonly filtradas = computed(() => {
    const q = this.busqueda().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
    return this.categorias().filter((c) =>
      c.nombre.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX').includes(q),
    );
  });
  readonly filas = computed(() =>
    this.filtradas().slice(this.pagina() * 50, this.pagina() * 50 + 50),
  );
  readonly altoLista = computed(() => Math.min(4, this.filas().length) * 88);
  readonly formulario = new FormGroup({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(categoriaProductoCrearSchema.shape.nombre),
    }),
    padre_id: new FormControl('', { nonNullable: true }),
  });
  readonly descarte = signal(false);
  readonly botonesDescarte = [
    { text: 'Seguir editando', role: 'cancel' },
    { text: 'Descartar cambios', role: 'destructive' },
  ];
  readonly botonesEliminar = [
    { text: 'Conservar categoría', role: 'cancel' },
    { text: 'Eliminar categoría', role: 'destructive' },
  ];
  private resolver: ((v: boolean) => void) | null = null;
  private salida: Promise<boolean> | null = null;
  private destruido = false;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.resolver?.(false);
    });
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      let vigente = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
      this.categorias.set([]);
      this.cargando.set(true);
      void this.datos
        .abrir()
        .then((d) => {
          if (vigente)
            retirar = new CategoriasLocales(d, this.acceso).observar(
              (f) => {
                if (vigente) {
                  this.categorias.set(f);
                  this.cargando.set(false);
                  this.pagina.set(0);
                }
              },
              () => {
                if (vigente) {
                  this.error.set(
                    'No se pudieron leer las categorías. Revisa tu acceso y sincroniza.',
                  );
                  this.cargando.set(false);
                }
              },
            );
        })
        .catch(() => {
          if (vigente) {
            this.error.set('No se pudo abrir el catálogo local. Vuelve a iniciar sesión.');
            this.cargando.set(false);
          }
        });
    });
  }
  async abrir(c: CategoriaProducto | null) {
    if (!this.editar() || this.ocupado()) return;
    if (this.formulario.dirty && !(await this.puedeSalir())) return;
    this.actual.set(c);
    this.formulario.reset({ nombre: c?.nombre ?? '', padre_id: c?.padre_id ?? '' });
    this.abierta.set(true);
    this.error.set('');
    this.mensaje.set('');
  }
  seleccionar(v: string) {
    this.formulario.controls.padre_id.setValue(v);
    this.formulario.markAsDirty();
  }
  cerrarFormulario() {
    return this.modal()?.dismiss(undefined, 'cancel');
  }
  alCerrarFormulario() {
    this.formulario.markAsPristine();
    this.abierta.set(false);
  }
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.busqueda.set(e.detail.value ?? '');
    this.pagina.set(0);
  }
  async guardar() {
    if (!this.editar() || this.ocupado()) return;
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) return;
    const a = this.actual();
    const v = this.formulario.getRawValue();
    const entrada = { nombre: v.nombre.trim(), padre_id: v.padre_id || null };
    const contrato = a
      ? categoriaProductoActualizarEntradaSchema.safeParse({ ...entrada, version: a.version })
      : categoriaProductoCrearSchema.safeParse(entrada);
    if (!contrato.success) {
      this.error.set('Revisa el nombre y la categoría madre.');
      return;
    }
    await this.ejecutar(
      a ? 'PATCH' : 'POST',
      a ? `/categorias/${a.id}` : '/categorias',
      contrato.data,
      'Categoría guardada.',
    );
  }
  async eliminar(e: CustomEvent<{ role?: string }>) {
    const c = this.borrando();
    this.borrando.set(null);
    if (c && e.detail.role === 'destructive')
      await this.ejecutar(
        'DELETE',
        `/categorias/${c.id}`,
        categoriaProductoEliminarSchema.parse({ version: c.version }),
        'Categoría eliminada.',
      );
  }
  private async ejecutar(
    m: 'POST' | 'PATCH' | 'DELETE',
    ruta: string,
    body: unknown,
    mensaje: string,
  ) {
    if (this.ocupado() || !this.editar()) return;
    this.ocupado.set(true);
    this.error.set('');
    this.formulario.disable({ emitEvent: false });
    try {
      const d = await this.datos.abrir();
      const editor = new EditorProductos(d, this.acceso, this.api, this.red.enLinea);
      await editor.comprobar();
      const c = await firstValueFrom(
        this.api.request(m, ruta, categoriaProductoSchema, { body, silenciosa: true }),
      );
      await editor.comprobar();
      if (c.empresa_id !== d.actual()?.contexto.empresa_id)
        throw new Error('La categoría no corresponde a esta empresa.');
      if (this.destruido) return;
      this.formulario.markAsPristine();
      if (this.abierta()) await this.modal()?.dismiss(undefined, 'guardado');
      this.mensaje.set(mensaje);
      this.sync.sincronizarAhora();
    } catch (e) {
      if (!this.destruido)
        this.error.set(
          e instanceof ApiError && e.code === 'VERSION_CONFLICT'
            ? 'La categoría cambió. Vuelve a abrirla desde la lista para usar la versión actual.'
            : e instanceof ApiError
              ? e.message
              : 'No se pudo guardar. Revisa tu conexión y acceso antes de repetir.',
        );
    } finally {
      if (!this.destruido) {
        this.ocupado.set(false);
        this.formulario.enable({ emitEvent: false });
      }
    }
  }
  puedeSalir(): Promise<boolean> {
    if (this.ocupado()) return Promise.resolve(false);
    if (!this.formulario.dirty) return Promise.resolve(true);
    this.salida ??= new Promise((r) => {
      this.resolver = r;
      this.descarte.set(true);
    });
    return this.salida;
  }
  cerrarDescarte(e: CustomEvent<{ role?: string }>) {
    this.descarte.set(false);
    this.resolver?.(e.detail.role === 'destructive');
    this.resolver = null;
    this.salida = null;
  }
}
