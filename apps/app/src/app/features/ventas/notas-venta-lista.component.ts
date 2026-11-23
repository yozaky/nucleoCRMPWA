import { Component, computed, inject, input, output, signal } from '@angular/core';
import { EstadoLocalComponent } from '../../shared/estado-local.component.js';
import {
  IonButton,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { ESTADOS_NOTA_VENTA, compararImportes } from 'shared';
import { EstadoEtiquetaComponent } from '../../shared/estado-etiqueta.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import {
  fechaDocumento,
  type NotaVentaFila,
  type FiltroNotasVenta,
} from './presentacion-ventas.js';

import { VistaTabla } from '../../shared/vista-tabla.js';
@Component({
  selector: 'nu-notas-venta-lista',
  imports: [
    EstadoLocalComponent,
    IonButton,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    EstadoEtiquetaComponent,
    ImporteComponent,
    EsqueletoListaComponent,
  ],
  templateUrl: './notas-venta-lista.component.html',
  styleUrl: './cotizaciones-lista.component.css',
})
export class NotasVentaListaComponent {
  readonly tabla = inject(VistaTabla).visible;
  readonly filas = input.required<readonly NotaVentaFila[]>();
  readonly pendientes = input<readonly string[]>([]);
  readonly revisar = input<readonly string[]>([]);
  readonly filtro = input<FiltroNotasVenta>({ q: '', estado: '' });
  readonly cargando = input(false);
  readonly error = input('');
  readonly disponible = input(true);
  readonly hayAnterior = input(false);
  readonly haySiguiente = input(false);
  readonly filtros = output<FiltroNotasVenta>();
  readonly abrir = output<string>();
  readonly avanzar = output<void>();
  readonly retroceder = output<void>();
  readonly reintentar = output<void>();
  readonly estados = ESTADOS_NOTA_VENTA;
  readonly fecha = fechaDocumento;
  /** Sin filtros activos: el vacío puede ser "aún sin descargar", no "sin registros". */
  readonly sinFiltros = computed(() => !this.filtro().q && !this.filtro().estado);
  readonly sinDescargar = computed(() => !this.disponible() && this.sinFiltros());
  readonly orden = signal<'folio' | 'cliente_nombre' | 'total' | 'saldo'>('folio');
  readonly descendente = signal(false);
  readonly ordenadas = computed(() =>
    [...this.filas()].sort((a, b) => {
      const campo = this.orden();
      const valor =
        campo === 'total' || campo === 'saldo'
          ? compararImportes(a[campo], b[campo])
          : a[campo].localeCompare(b[campo], 'es-MX', { numeric: true, sensitivity: 'base' });
      return (this.descendente() ? -valor : valor) || a.id.localeCompare(b.id);
    }),
  );
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.filtros.emit({ ...this.filtro(), q: e.detail.value ?? '' });
  }
  estado(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (v === '' || this.estados.some((x) => x === v))
      this.filtros.emit({ ...this.filtro(), estado: v as FiltroNotasVenta['estado'] });
  }
  ordenar(campo: 'folio' | 'cliente_nombre' | 'total' | 'saldo') {
    this.descendente.set(this.orden() === campo ? !this.descendente() : false);
    this.orden.set(campo);
  }
  direccion(campo: 'folio' | 'cliente_nombre' | 'total' | 'saldo') {
    return this.orden() === campo ? (this.descendente() ? 'descending' : 'ascending') : 'none';
  }
}
