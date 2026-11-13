import {
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { IonIcon, IonInput } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';

/** Opción de cliente compatible con la lista que ya cargan las cabeceras de ventas. */
export interface ClienteOpcion {
  id: string;
  nombre: string;
}

let instancias = 0;

/** Campo único de cliente: busca y elige de la misma lista, con teclado y cierre al salir. */
@Component({
  selector: 'nu-selector-cliente',
  imports: [IonInput, IonIcon],
  template: `<div class="selector-cliente">
    <ion-input
      label="Cliente"
      labelPlacement="stacked"
      fill="outline"
      type="search"
      placeholder="Nombre o teléfono"
      autocomplete="off"
      [maxlength]="120"
      [debounce]="250"
      [disabled]="deshabilitado()"
      [value]="texto()"
      [attr.aria-controls]="idLista()"
      [attr.aria-expanded]="abierto()"
      aria-autocomplete="list"
      [attr.aria-activedescendant]="abierto() ? idOpcion(resaltado()) : null"
      (ionInput)="alEscribir($event)"
      (ionFocus)="alEnfocar()"
      (keydown)="alTeclar($event)"
    >
      <ion-icon slot="start" name="search-outline" aria-hidden="true" />
    </ion-input>
    @if (abierto() && !deshabilitado()) {
      <ul class="opciones" role="listbox" aria-label="Clientes encontrados" [id]="idLista()">
        @for (c of clientes(); track c.id; let i = $index) {
          <li
            role="option"
            [id]="idOpcion(i)"
            [class.resaltado]="i === resaltado()"
            [attr.aria-selected]="i === resaltado()"
            (click)="elegir(c)"
            (mouseenter)="resaltado.set(i)"
          >
            <span class="iniciales" aria-hidden="true">{{ iniciales(c.nombre) }}</span>
            <span class="nombre">{{ c.nombre }}</span>
          </li>
        }
      </ul>
    }
    @if (cargando()) {
      <p role="status">Buscando clientes…</p>
    } @else if (abierto() && !clientes().length) {
      <p class="ayuda">Sin resultados. Escribe nombre o teléfono para buscar de nuevo.</p>
    }
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
  </div>`,
  styles: `
    :host {
      display: block;
    }
    ion-input {
      min-width: 0;
      min-height: 48px;
      --border-radius: var(--nu-radius-control);
    }
    ion-input ion-icon[slot='start'] {
      color: var(--nu-text-muted);
      font-size: 20px;
    }
    .opciones {
      margin: var(--nu-space-4) 0 0;
      padding: 0;
      list-style: none;
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-surface);
      background: var(--nu-surface);
      max-height: 16rem;
      overflow-y: auto;
    }
    .opciones li {
      display: flex;
      align-items: center;
      gap: var(--nu-space-12);
      min-height: 44px;
      padding: 0 var(--nu-space-12);
      cursor: pointer;
      border-top: 1px solid var(--nu-border);
    }
    .opciones li:first-child {
      border-top: 0;
    }
    .opciones li.resaltado {
      background: var(--nu-primary-soft);
    }
    .iniciales {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-14);
      font-weight: 500;
      flex: none;
    }
    .opciones li.resaltado .iniciales {
      background: var(--nu-surface);
    }
    .nombre {
      min-width: 0;
    }
    p {
      margin: var(--nu-space-4) 0 0;
    }
    .ayuda {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
  `,
})
export class SelectorClienteComponent {
  readonly clientes = input.required<readonly ClienteOpcion[]>();
  readonly cargando = input(false);
  readonly error = input('');
  readonly deshabilitado = input(false);
  readonly seleccionadoId = input<string | null>(null);
  readonly buscar = output<string>();
  readonly seleccionar = output<string>();
  readonly abierto = signal(false);
  readonly resaltado = signal(0);
  readonly texto = signal('');
  private readonly instancia = ++instancias;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly seleccionado = computed(
    () => this.clientes().find((c) => c.id === this.seleccionadoId()) ?? null,
  );
  constructor() {
    addIcons({ searchOutline });
    // Sincroniza el texto visible con la selección mientras el usuario no está buscando.
    effect(() => {
      const s = this.seleccionado();
      this.clientes();
      if (!this.abierto()) this.texto.set(s?.nombre ?? '');
    });
  }
  idLista() {
    return `nu-clientes-lista-${this.instancia}`;
  }
  idOpcion(i: number) {
    return `${this.idLista()}-${i}`;
  }
  iniciales(nombre: string) {
    return (
      nombre
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('') || '?'
    );
  }
  alEnfocar() {
    if (!this.deshabilitado()) this.abierto.set(true);
  }
  alEscribir(e: CustomEvent<{ value?: string | null }>) {
    const v = e.detail.value ?? '';
    this.texto.set(v);
    this.resaltado.set(0);
    this.abierto.set(true);
    this.buscar.emit(v);
  }
  alTeclar(e: KeyboardEvent) {
    if (this.deshabilitado()) return;
    const total = this.clientes().length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.abierto()) {
        this.abierto.set(true);
        return;
      }
      if (!total) return;
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      this.resaltado.set((this.resaltado() + delta + total) % total);
    } else if (e.key === 'Enter') {
      const c = this.abierto() ? this.clientes()[this.resaltado()] : undefined;
      if (c) {
        e.preventDefault();
        this.elegir(c);
      }
    } else if (e.key === 'Escape') {
      this.cerrar();
    }
  }
  elegir(c: ClienteOpcion) {
    this.seleccionar.emit(c.id);
    this.cerrar();
    this.texto.set(c.nombre);
  }
  cerrar() {
    this.abierto.set(false);
    this.resaltado.set(0);
    const s = this.seleccionado();
    this.texto.set(s?.nombre ?? '');
  }
  @HostListener('document:mousedown', ['$event'])
  alPresionarFuera(e: MouseEvent) {
    if (this.abierto() && !(e.target instanceof Node && this.host.nativeElement.contains(e.target)))
      this.cerrar();
  }
}
