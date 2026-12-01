import { Component, computed, effect, inject, isDevMode, signal } from '@angular/core';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { ScrollingModule } from '@angular/cdk/scrolling';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { formatearCantidad } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { PreparacionCrm } from '../../core/preparacion-crm.js';
import { IntencionInventario } from '../../data/intencion-inventario.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import {
  ExistenciasLocales,
  type ExistenciaLocal,
  type OrdenExistencias,
  type PaginaExistencias,
} from '../../data/existencias-locales.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';
import { MiniaturaProductoComponent } from '../../shared/miniatura-producto.component.js';
import { ResurtidoModalComponent } from './resurtido-modal.component.js';
@Component({
  selector: 'nu-existencias',
  imports: [
    ScrollingModule,
    RouterLink,
    IonButton,
    IonContent,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    MiniaturaProductoComponent,
    ResurtidoModalComponent,
  ],
  templateUrl: './existencias.page.html',
  styleUrls: ['./inventario.css', '../../shared/galeria-catalogo.css'],
})
export class ExistenciasPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly presentacion = signal<'galeria' | 'lista'>('galeria');
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly recursos = inject(PreparacionCrm);
  readonly red = inject(RedService);
  readonly sync = inject(SyncService);
  private readonly modales = inject(ModalFormularioService);
  readonly busqueda = signal('');
  readonly alertas = signal(false);
  readonly resurtidoAbierto = signal(false);
  readonly almacen = signal<string | null>(null);
  readonly orden = signal<OrdenExistencias>('nombre-asc');
  readonly cursores = signal<readonly (ExistenciaLocal | null)[]>([null]);
  readonly pagina = signal<PaginaExistencias | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  readonly permitido = computed(() =>
    this.acceso.permite({ permiso: 'inventario.ver', capacidad: 'inventario', consulta: true }),
  );
  /** Solo existe el enlace si hay una captura guardada de este ámbito. */
  readonly capturaPendiente = signal(false);
  private readonly revisionCaptura = signal(0);
  readonly puedeMover = computed(
    () =>
      this.red.enLinea() &&
      this.acceso.permite({
        permiso: 'inventario.mover',
        capacidad: 'inventario',
        escritura: true,
      }),
  );
  readonly formatear = formatearCantidad;
  ionViewWillEnter() {
    this.revisionCaptura.update((n) => n + 1);
  }
  constructor() {
    effect(() => {
      if (!isDevMode() && this.red.enLinea() && this.permitido())
        void this.recursos.preparar().catch(() => {});
    });
    effect((limpiar) => {
      let vigente = true;
      limpiar(() => {
        vigente = false;
      });
      const sesion = this.acceso.sesion();
      this.revisionCaptura();
      this.capturaPendiente.set(false);
      const usuarioId = sesion?.perfil.usuario.id ?? this.acceso.local()?.usuario.id;
      const empresaId = sesion?.perfil.empresa.id ?? this.acceso.local()?.empresa.id;
      if (!usuarioId || !empresaId) {
        this.capturaPendiente.set(false);
        return;
      }
      void this.dispositivo
        .abrir()
        .then((datos) => {
          const ambito = datos.actual();
          if (!vigente) return;
          if (
            !ambito ||
            ambito.contexto.usuario_id !== usuarioId ||
            ambito.contexto.empresa_id !== empresaId
          ) {
            this.capturaPendiente.set(false);
            return;
          }
          return new IntencionInventario(datos.base, ambito.contexto)
            .leer()
            .then((i) => {
              if (vigente) this.capturaPendiente.set(!!i);
            })
            .catch(() => {
              if (vigente) this.capturaPendiente.set(false);
            });
        })
        .catch(() => {
          if (vigente) this.capturaPendiente.set(false);
        });
    });
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      this.revision();
      const consulta = {
        almacen_id: this.almacen(),
        busqueda: this.busqueda(),
        orden: this.orden(),
        despues: this.cursores().at(-1) ?? null,
        solo_alertas: this.alertas(),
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
            'No se pudo leer el inventario guardado. Actualiza tu acceso y vuelve a intentar.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          retirar = new ExistenciasLocales(datos, this.acceso).observar(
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
  cambiarPresentacion(e: CustomEvent<{ value?: unknown }>) {
    if (e.detail.value === 'galeria' || e.detail.value === 'lista')
      this.presentacion.set(e.detail.value);
  }
  agregarImagen(id: string) {
    if (this.puedeMover()) void this.modales.abrirProducto(id, true);
  }
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.busqueda.set(e.detail.value ?? '');
    this.cursores.set([null]);
  }
  elegirAlmacen(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (typeof v === 'string' && this.pagina()?.almacenes.some((a) => a.id === v)) {
      this.almacen.set(v);
      this.cursores.set([null]);
    }
  }
  elegirOrden(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (
      v === 'nombre-asc' ||
      v === 'nombre-desc' ||
      v === 'cantidad-asc' ||
      v === 'cantidad-desc'
    ) {
      this.orden.set(v);
      this.cursores.set([null]);
    }
  }
  ordenar(campo: 'nombre' | 'cantidad') {
    this.orden.set(this.orden() === `${campo}-asc` ? `${campo}-desc` : `${campo}-asc`);
    this.cursores.set([null]);
  }
  avanzar() {
    const f = this.pagina()?.siguiente;
    if (f) this.cursores.update((c) => [...c, f]);
  }
  retroceder() {
    this.cursores.update((c) => (c.length > 1 ? c.slice(0, -1) : c));
  }
  quitarFiltros() {
    this.busqueda.set('');
    this.cursores.set([null]);
  }
  cambiarVista(e: CustomEvent<{ value?: unknown }>) {
    if (e.detail.value === 'todas' || e.detail.value === 'alertas') {
      this.alertas.set(e.detail.value === 'alertas');
      this.cursores.set([null]);
    }
  }
  actualizar() {
    this.sync.sincronizarAhora();
    this.revision.update((r) => r + 1);
  }
  async abrirMovimiento(evento?: Event) {
    evento?.preventDefault();
    await this.modales.abrirMovimiento();
    this.revisionCaptura.update((n) => n + 1);
    this.revision.update((r) => r + 1);
  }
  barraAncho(f: ExistenciaLocal): string {
    const cantidad = Number(f.cantidad ?? 0);
    const minimo = Number(f.stock_minimo ?? 0);
    const referencia = Math.max(cantidad, minimo * 2, 1);
    const pct = Math.min(100, Math.max(0, (cantidad / referencia) * 100));
    return pct.toFixed(1) + '%';
  }
}
