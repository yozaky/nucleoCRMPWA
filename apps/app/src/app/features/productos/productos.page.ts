import { Component, computed, effect, inject, isDevMode, signal } from '@angular/core';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { calculatorOutline, downloadOutline } from 'ionicons/icons';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { PreparacionCrm } from '../../core/preparacion-crm.js';
import { RedService } from '../../core/red.service.js';
import { ACCESO_CATALOGO } from '../../data/editor-productos.js';
import {
  ListaProductos,
  type ProductoLista,
  type ConsultaProductos,
  type OrdenProductos,
  type PaginaProductos,
} from '../../data/lista-productos.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { descargarCsv } from '../../shared/exportar-csv.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';
import { MiniaturaProductoComponent } from '../../shared/miniatura-producto.component.js';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { CalculadoraPrecioComponent } from './calculadora-precio.component.js';

@Component({
  selector: 'nu-productos',
  imports: [
    ScrollingModule,
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    ImporteComponent,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    CalculadoraPrecioComponent,
    MiniaturaProductoComponent,
  ],
  templateUrl: './productos.page.html',
  styleUrls: ['./catalogo.css', './productos.page.css', '../../shared/galeria-catalogo.css'],
})
export class ProductosPage {
  private readonly acceso = inject(AccesoService);
  readonly moneda = this.acceso.moneda;
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly recursos = inject(PreparacionCrm);
  private readonly red = inject(RedService);
  readonly modales = inject(ModalFormularioService);
  readonly tabla = inject(VistaTabla).visible;
  readonly presentacion = signal<'galeria' | 'lista'>('galeria');
  readonly busqueda = signal('');
  readonly activo = signal<ConsultaProductos['activo']>('');
  readonly tipo = signal<ConsultaProductos['tipo']>('');
  readonly orden = signal<OrdenProductos>('nombre-asc');
  readonly cursores = signal<readonly (ProductoLista | null)[]>([null]);
  readonly pagina = signal<PaginaProductos | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly calculadoraAbierta = signal(false);
  readonly costos = computed(() => this.acceso.permite({ permiso: 'costos.ver', consulta: true }));
  readonly editar = computed(() => this.red.enLinea() && this.acceso.permite(ACCESO_CATALOGO));
  readonly puedeExportar = computed(() =>
    this.acceso.permite({ permiso: 'datos.exportar', consulta: true }),
  );
  readonly resumen = computed(() => {
    const total = this.pagina()?.total ?? 0;
    return `${total} ${total === 1 ? 'producto encontrado' : 'productos encontrados'}`;
  });
  constructor() {
    addIcons({ calculatorOutline, downloadOutline });
    effect(() => {
      if (
        !isDevMode() &&
        this.red.enLinea() &&
        this.acceso.permite({
          permiso: 'inventario.ver',
          algunaCapacidad: ['crm', 'ventas', 'inventario'],
          consulta: true,
        })
      )
        void this.recursos.preparar().catch(() => {});
    });
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      const consulta = {
        busqueda: this.busqueda(),
        activo: this.activo(),
        tipo: this.tipo(),
        orden: this.orden(),
        despues: this.cursores().at(-1) ?? null,
      };
      this.pagina.set(null);
      this.cargando.set(true);
      this.error.set('');
      let vigente = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
      const fallar = () => {
        if (vigente) {
          this.pagina.set(null);
          this.cargando.set(false);
          this.error.set(
            'No se pudieron leer los productos guardados. Revisa tu acceso y vuelve a abrir Productos.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          retirar = new ListaProductos(datos, this.acceso).observar(
            consulta,
            (p) => {
              if (vigente) {
                this.pagina.set(p);
                this.cargando.set(false);
              }
            },
            fallar,
          );
        })
        .catch(fallar);
    });
  }
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.busqueda.set(e.detail.value ?? '');
    this.cursores.set([null]);
  }
  filtrarEstado(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (v === '' || v === 'activo' || v === 'inactivo') {
      this.activo.set(v);
      this.cursores.set([null]);
    }
  }
  filtrarTipo(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (v === '' || v === 'producto' || v === 'servicio') {
      this.tipo.set(v);
      this.cursores.set([null]);
    }
  }
  cambiarOrden(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (v === 'nombre-asc' || v === 'nombre-desc' || v === 'precio-asc' || v === 'precio-desc') {
      this.orden.set(v);
      this.cursores.set([null]);
    }
  }
  ordenar(campo: 'nombre' | 'precio') {
    this.orden.set(this.orden() === `${campo}-asc` ? `${campo}-desc` : `${campo}-asc`);
    this.cursores.set([null]);
  }
  avanzar() {
    const siguiente = this.pagina()?.siguiente;
    if (siguiente) this.cursores.update((c) => [...c, siguiente]);
  }
  retroceder() {
    this.cursores.update((c) => (c.length > 1 ? c.slice(0, -1) : c));
  }
  limpiarFiltros() {
    this.busqueda.set('');
    this.activo.set('');
    this.tipo.set('');
    this.cursores.set([null]);
  }
  abrirEdicion(evento: Event, id: string) {
    evento.preventDefault();
    void this.modales.abrirProducto(id);
  }
  cambiarPresentacion(e: CustomEvent<{ value?: unknown }>) {
    if (e.detail.value === 'galeria' || e.detail.value === 'lista')
      this.presentacion.set(e.detail.value);
  }
  exportarCsv() {
    const filas = this.pagina()?.filas ?? [];
    if (filas.length === 0) return;
    const incluirCosto = this.costos();
    const encabezados = [
      'Nombre',
      'SKU',
      'Código de barras',
      'Tipo',
      'Estado',
      'Precio',
      'Incluye IVA',
      ...(incluirCosto ? ['Costo'] : []),
    ];
    descargarCsv(
      'productos',
      encabezados,
      filas.map((p) => [
        p.nombre,
        p.sku ?? '',
        p.codigo_barras ?? '',
        p.tipo === 'servicio' ? 'Servicio' : 'Producto',
        p.activo ? 'Activo' : 'Inactivo',
        p.precio,
        p.incluye_iva ? 'Sí' : 'No',
        ...(incluirCosto ? [p.costo ?? ''] : []),
      ]),
    );
  }
}
