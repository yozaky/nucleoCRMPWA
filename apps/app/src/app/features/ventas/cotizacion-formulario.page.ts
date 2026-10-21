import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { cotizacionCrearEntradaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { ClienteCotizaciones, ESCRITURA_COTIZACIONES } from './cliente-cotizaciones.js';
import { crearCabeceraBorrador } from './cabecera-borrador.js';
import {
  crearPartidaBorrador,
  crearPartidasBorrador,
  entradaPartidas,
} from './partidas-borrador.js';
import {
  CotizacionCabeceraComponent,
  type ClienteOpcion,
} from './cotizacion-cabecera.component.js';
import { CotizacionPartidasComponent } from './cotizacion-partidas.component.js';
import { SelectorProductoCotizacionComponent } from './selector-producto-cotizacion.component.js';
import { partidaDesdeProducto, type ProductoParaCotizar } from './producto-cotizacion.js';
@Component({
  selector: 'nu-cotizacion-formulario',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonContent,
    CotizacionCabeceraComponent,
    CotizacionPartidasComponent,
    SelectorProductoCotizacionComponent,
  ],
  providers: [ClienteCotizaciones],
  templateUrl: './cotizacion-formulario.page.html',
  styleUrl: './ventas.css',
})
export class CotizacionFormularioPage {
  private readonly cliente = inject(ClienteCotizaciones);
  private readonly acceso = inject(AccesoService);
  private readonly router = inject(Router);
  readonly red = inject(RedService);
  readonly formulario = crearCabeceraBorrador();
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
  readonly permiso = computed(() => this.acceso.permite(ESCRITURA_COTIZACIONES));
  private revisionClientes = 0;
  private revisionProductos = 0;
  private destruido = false;
  private busquedaProducto = '';
  constructor() {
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
        this.guardando() || !this.permiso() || !!this.guardado() || this.indeterminado();
      if (bloquear) {
        this.formulario.disable({ emitEvent: false });
        this.partidas.disable({ emitEvent: false });
      } else {
        this.formulario.enable({ emitEvent: false });
        this.partidas.enable({ emitEvent: false });
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.revisionClientes++;
      this.revisionProductos++;
    });
    void this.buscarClientes('');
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
    if (!this.permiso() || this.guardando()) return;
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
    if (!this.permiso() || this.guardando() || this.partidas.length >= 100) return;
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
    if (this.guardando() || this.guardado() || this.indeterminado()) return;
    this.error.set('');
    this.formulario.markAllAsTouched();
    this.partidas.markAllAsTouched();
    if (!this.red.enLinea()) {
      this.error.set('Conéctate para guardar. Tu captura sigue en este formulario.');
      return;
    }
    if (!this.permiso()) {
      this.error.set('Tu cuenta no permite guardar cotizaciones.');
      return;
    }
    const cabecera = this.formulario.getRawValue();
    const e = cotizacionCrearEntradaSchema.safeParse({
      ...cabecera,
      vigencia_hasta: cabecera.vigencia_hasta || null,
      condiciones: cabecera.condiciones.trim() || null,
      notas_internas: cabecera.notas_internas.trim() || null,
      partidas: entradaPartidas(this.partidas),
    });
    if (this.formulario.invalid || this.partidas.invalid || !e.success) {
      this.error.set('Revisa el cliente, las fechas y las partidas antes de guardar.');
      return;
    }
    this.guardando.set(true);
    try {
      const d = await this.cliente.crear(e.data);
      if (this.destruido) return;
      this.guardado.set(d.cotizacion.id);
      this.formulario.markAsPristine();
      this.partidas.markAsPristine();
      await this.router.navigate(['/ventas/cotizaciones', d.cotizacion.id], { replaceUrl: true });
    } catch (e) {
      if (this.destruido) return;
      const incierto = e instanceof ApiError && (e.status === 0 || e.status >= 500);
      this.indeterminado.set(incierto);
      this.error.set(
        incierto
          ? 'No se pudo confirmar el guardado. Revisa la lista de cotizaciones antes de volver a crearla.'
          : e instanceof ApiError
            ? e.message
            : 'No se pudo guardar. Revisa los datos y vuelve a intentar.',
      );
    } finally {
      if (!this.destruido) this.guardando.set(false);
    }
  }
}
