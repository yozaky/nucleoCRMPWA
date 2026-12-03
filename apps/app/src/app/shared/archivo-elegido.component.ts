import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudUploadOutline } from 'ionicons/icons';

/** Selección de archivo con control propio: oculta el input nativo en inglés. */
@Component({
  selector: 'nu-archivo-elegido',
  standalone: true,
  imports: [IonIcon],
  host: { '[attr.id]': 'null' },
  template: `
    <label [for]="id()">{{ etiqueta() }}</label>
    <div class="fila">
      <button
        type="button"
        class="boton"
        [disabled]="deshabilitado()"
        (click)="abrir()"
        [attr.aria-describedby]="ayudaId() || null"
      >
        <ion-icon name="cloud-upload-outline" aria-hidden="true" />
        {{ nombreArchivo() ? 'Elegir otro archivo' : 'Elegir archivo' }}
      </button>
      <span class="nombre" role="status">{{ nombreArchivo() || 'Ningún archivo elegido' }}</span>
      @if (nombreArchivo() && !deshabilitado()) {
        <button type="button" class="quitar" (click)="quitar()">
          Quitar<span class="sr-only"> el archivo elegido</span>
        </button>
      }
    </div>
    <input
      #entrada
      type="file"
      class="sr-only"
      [id]="id()"
      [accept]="aceptar()"
      [disabled]="deshabilitado()"
      (change)="elegir(entrada)"
      tabindex="-1"
    />
  `,
  styles: `
    label {
      display: block;
      margin-block-end: 8px;
      font-size: 14px;
    }
    .fila {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    .boton {
      display: inline-flex;
      align-items: center;
      gap: var(--nu-space-8);
      min-height: var(--nu-touch-min);
      padding: 8px 16px;
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-etiqueta);
      background: var(--nu-surface-2);
      color: var(--nu-text);
      font: inherit;
      font-weight: 500;
      cursor: pointer;
    }
    .boton ion-icon {
      flex: 0 0 auto;
      font-size: var(--nu-font-20);
      color: var(--nu-primary);
    }
    .boton:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .boton:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 2px;
    }
    .nombre {
      font-size: 14px;
      color: var(--nu-text-muted);
      overflow-wrap: anywhere;
    }
    .quitar {
      border: none;
      background: none;
      min-block-size: var(--nu-touch-min);
      padding: 8px;
      color: var(--nu-danger);
      font: inherit;
      cursor: pointer;
    }
    .quitar:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 2px;
    }
  `,
})
export class ArchivoElegidoComponent {
  readonly id = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly aceptar = input('');
  readonly deshabilitado = input(false);
  readonly ayudaId = input('');
  readonly nombreArchivo = signal('');
  readonly elegido = output<File | null>();
  private readonly entrada = viewChild.required<ElementRef<HTMLInputElement>>('entrada');

  constructor() {
    addIcons({ cloudUploadOutline });
  }

  abrir(): void {
    this.entrada().nativeElement.click();
  }

  elegir(entrada: HTMLInputElement): void {
    const archivo = entrada.files?.[0] ?? null;
    this.nombreArchivo.set(archivo?.name ?? '');
    this.elegido.emit(archivo);
  }

  quitar(): void {
    this.nombreArchivo.set('');
    this.entrada().nativeElement.value = '';
    this.elegido.emit(null);
  }
}
