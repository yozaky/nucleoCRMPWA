import { Component, computed, input, output, signal } from '@angular/core';
import { IonInput, IonSelect, IonSelectOption } from '@ionic/angular';
@Component({
  selector: 'nu-selector-categoria',
  imports: [IonInput, IonSelect, IonSelectOption],
  template: `<ion-input
      [label]="'Buscar ' + etiqueta().toLocaleLowerCase('es-MX')"
      labelPlacement="stacked"
      fill="outline"
      type="search"
      [disabled]="deshabilitado()"
      (ionInput)="buscar($event)"
    />
    <ion-select
      [label]="etiqueta()"
      labelPlacement="stacked"
      fill="outline"
      interface="popover"
      [helperText]="ayuda() || undefined"
      [value]="valor()"
      [disabled]="deshabilitado()"
      (ionChange)="cambiar($event)"
      ><ion-select-option value="">Sin categoría</ion-select-option>
      @for (c of visibles(); track c.id) {
        <ion-select-option [value]="c.id">{{ c.nombre }}</ion-select-option>
      }
    </ion-select>
    @if (coincidencias().length > 50) {
      <p>Se muestran 50 coincidencias. Afina la búsqueda para encontrar otra categoría.</p>
    }`,
  styles: `
    :host {
      display: grid;
      gap: var(--nu-space-12);
      min-width: 0;
    }
    ion-select,
    ion-input {
      min-width: 0;
      min-height: 48px;
    }
    p {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
  `,
})
export class SelectorCategoriaComponent {
  readonly categorias = input.required<readonly { id: string; nombre: string }[]>();
  readonly etiqueta = input('Categoría');
  readonly ayuda = input('');
  readonly valor = input('');
  readonly excluir = input('');
  readonly deshabilitado = input(false);
  readonly seleccion = output<string>();
  readonly busqueda = signal('');
  readonly coincidencias = computed(() => {
    const normalizar = (t: string) =>
      t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-MX');
    const q = normalizar(this.busqueda().trim());
    return this.categorias().filter(
      (c) => c.id !== this.excluir() && normalizar(c.nombre).includes(q),
    );
  });
  readonly visibles = computed(() => {
    const filas = this.coincidencias().slice(0, 50);
    const actual = this.categorias().find((c) => c.id === this.valor() && c.id !== this.excluir());
    if (actual && !filas.some((c) => c.id === actual.id)) filas.unshift(actual);
    return filas;
  });
  buscar(e: CustomEvent<{ value?: string | null }>) {
    this.busqueda.set(e.detail.value ?? '');
  }
  cambiar(e: CustomEvent<{ value?: unknown }>) {
    const v = e.detail.value;
    if (
      typeof v === 'string' &&
      (v === '' || this.categorias().some((c) => c.id === v && c.id !== this.excluir()))
    )
      this.seleccion.emit(v);
  }
}
