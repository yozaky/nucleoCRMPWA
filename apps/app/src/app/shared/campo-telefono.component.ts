import { Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonModal,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

export interface PaisPrefijo {
  readonly codigo: string;
  readonly lada: string;
  readonly nombre: string;
}

export const PAISES_DISPONIBLES: readonly PaisPrefijo[] = [
  { codigo: 'MX', lada: '+52', nombre: 'México' },
  { codigo: 'US', lada: '+1', nombre: 'Estados Unidos / Canadá' },
  { codigo: 'CO', lada: '+57', nombre: 'Colombia' },
  { codigo: 'ES', lada: '+34', nombre: 'España' },
  { codigo: 'AR', lada: '+54', nombre: 'Argentina' },
  { codigo: 'CL', lada: '+56', nombre: 'Chile' },
  { codigo: 'PE', lada: '+51', nombre: 'Perú' },
  { codigo: 'GT', lada: '+502', nombre: 'Guatemala' },
  { codigo: 'CR', lada: '+506', nombre: 'Costa Rica' },
  { codigo: 'EC', lada: '+593', nombre: 'Ecuador' },
  { codigo: 'PA', lada: '+507', nombre: 'Panamá' },
  { codigo: 'DO', lada: '+1809', nombre: 'República Dominicana' },
  { codigo: 'SV', lada: '+503', nombre: 'El Salvador' },
  { codigo: 'HN', lada: '+504', nombre: 'Honduras' },
  { codigo: 'NI', lada: '+505', nombre: 'Nicaragua' },
  { codigo: 'BO', lada: '+591', nombre: 'Bolivia' },
  { codigo: 'PY', lada: '+595', nombre: 'Paraguay' },
  { codigo: 'UY', lada: '+598', nombre: 'Uruguay' },
  { codigo: 'VE', lada: '+58', nombre: 'Venezuela' },
  { codigo: 'BR', lada: '+55', nombre: 'Brasil' },
  { codigo: 'DE', lada: '+49', nombre: 'Alemania' },
  { codigo: 'FR', lada: '+33', nombre: 'Francia' },
  { codigo: 'GB', lada: '+44', nombre: 'Reino Unido' },
  { codigo: 'IT', lada: '+39', nombre: 'Italia' },
  { codigo: 'OTRO', lada: '+', nombre: 'Otro prefijo internacional' },
] as const;

@Component({
  selector: 'nu-campo-telefono',
  imports: [
    FormsModule,
    IonInput,
    IonModal,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonSearchbar,
    IonList,
    IonItem,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CampoTelefonoComponent),
      multi: true,
    },
  ],
  styles: `
    :host {
      display: block;
    }

    .contenedor-fila {
      display: flex;
      gap: var(--nu-space-8);
      align-items: flex-start;
    }

    .grupo-lada {
      display: flex;
      flex-direction: column;
      flex: 0 0 120px;
    }

    .etiqueta-lada {
      font-size: var(--nu-text-xs);
      font-weight: 500;
      color: var(--nu-text-muted);
      margin-bottom: var(--nu-space-4);
    }

    .boton-selector-pais {
      height: var(--nu-space-48);
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--nu-space-6);
      padding: 0 var(--nu-space-12);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-sm);
      background-color: var(--nu-surface);
      color: var(--nu-text);
      font-size: var(--nu-text-sm);
      font-weight: 500;
      cursor: pointer;
      box-sizing: border-box;
      transition: border-color 150ms ease-out;
    }

    .boton-selector-pais:focus-visible {
      outline: 2px solid var(--nu-primary);
      outline-offset: 1px;
    }

    .codigo-badge {
      display: inline-block;
      font-size: var(--nu-text-xs);
      font-weight: 600;
      color: var(--nu-text-muted);
      background-color: var(--nu-surface-2);
      padding: 2px 6px;
      border-radius: var(--nu-radius-sm);
    }

    .lada-texto {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }

    .grupo-numero {
      flex: 1 1 auto;
      min-width: 0;
    }

    .lista-paises {
      background: transparent;
    }

    .pais-item {
      cursor: pointer;
      --padding-start: var(--nu-space-16);
      --padding-end: var(--nu-space-16);
    }

    .pais-item-contenido {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      gap: var(--nu-space-12);
    }

    .pais-datos {
      display: flex;
      align-items: center;
      gap: var(--nu-space-8);
      min-width: 0;
    }

    .pais-nombre {
      font-size: var(--nu-text-sm);
      color: var(--nu-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .pais-lada-check {
      display: flex;
      align-items: center;
      gap: var(--nu-space-8);
      flex-shrink: 0;
    }

    .pais-lada {
      font-size: var(--nu-text-sm);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--nu-text-muted);
    }

    .icono-check {
      color: var(--nu-primary);
      font-size: 18px;
    }

    .estado-vacio {
      padding: var(--nu-space-32) var(--nu-space-16);
      text-align: center;
      color: var(--nu-text-muted);
      font-size: var(--nu-text-sm);
    }
  `,
  template: `
    <div class="contenedor-fila">
      <div class="grupo-lada">
        <label class="etiqueta-lada" [id]="idLada">LADA</label>
        <button
          type="button"
          class="boton-selector-pais"
          [attr.aria-labelledby]="idLada"
          aria-haspopup="dialog"
          [disabled]="deshabilitado()"
          (click)="abrirModalPaises()"
        >
          <span class="codigo-badge">{{ paisSeleccionado()?.codigo ?? 'MX' }}</span>
          <span class="lada-texto">{{ claveLada() }}</span>
          <ion-icon name="chevron-down-outline" aria-hidden="true" />
        </button>
      </div>

      <div class="grupo-numero">
        <ion-input
          [label]="etiqueta()"
          labelPlacement="stacked"
          fill="outline"
          type="tel"
          inputmode="tel"
          autocomplete="tel-national"
          [placeholder]="placeholder()"
          [helperText]="ayuda()"
          [errorText]="error()"
          [maxlength]="25"
          [value]="numeroLocal()"
          [disabled]="deshabilitado()"
          (ionInput)="cambiarNumero($any($event.target).value)"
          (ionBlur)="alTocar()"
        />
      </div>
    </div>

    <ion-modal
      [isOpen]="modalAbierto()"
      (didDismiss)="cerrarModalPaises()"
      [breakpoints]="[0, 0.6, 0.9]"
      [initialBreakpoint]="0.6"
    >
      <ng-template>
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>Seleccionar clave de país</ion-title>
            <ion-buttons slot="end">
              <ion-button (click)="cerrarModalPaises()" aria-label="Cerrar selector de país">
                <ion-icon name="close-outline" slot="icon-only" aria-hidden="true" />
              </ion-button>
            </ion-buttons>
          </ion-toolbar>
          <ion-toolbar>
            <ion-searchbar
              [value]="busqueda()"
              (ionInput)="actualizarBusqueda($any($event.target).value)"
              placeholder="Buscar país o clave..."
              [debounce]="150"
              inputmode="search"
              aria-label="Buscar país o clave de teléfono"
            />
          </ion-toolbar>
        </ion-header>

        <ion-content class="ion-padding-vertical">
          <ion-list class="lista-paises" lines="full">
            @for (p of paisesFiltrados(); track p.codigo) {
              <ion-item class="pais-item" button [detail]="false" (click)="seleccionarPais(p)">
                <div class="pais-item-contenido">
                  <div class="pais-datos">
                    <span class="codigo-badge">{{ p.codigo }}</span>
                    <span class="pais-nombre">{{ p.nombre }}</span>
                  </div>
                  <div class="pais-lada-check">
                    <span class="pais-lada">{{ p.lada }}</span>
                    @if (p.lada === claveLada()) {
                      <ion-icon
                        name="checkmark-outline"
                        class="icono-check"
                        aria-label="Seleccionado"
                      />
                    }
                  </div>
                </div>
              </ion-item>
            } @empty {
              <div class="estado-vacio">
                No se encontraron países que coincidan con la búsqueda.
              </div>
            }
          </ion-list>
        </ion-content>
      </ng-template>
    </ion-modal>
  `,
})
export class CampoTelefonoComponent implements ControlValueAccessor {
  readonly etiqueta = input<string>('Teléfono');
  readonly placeholder = input<string>('10 dígitos, ej. 55 1234 5678');
  readonly ayuda = input<string>('Selecciona la clave de país y captura los dígitos.');
  readonly error = input<string>('Revisa los dígitos y la clave de país.');

  readonly idLada = `lada-label-${Math.random().toString(36).substring(2, 9)}`;

  readonly claveLada = signal<string>('+52');
  readonly numeroLocal = signal<string>('');
  readonly deshabilitado = signal<boolean>(false);
  readonly modalAbierto = signal<boolean>(false);
  readonly busqueda = signal<string>('');

  readonly paises = PAISES_DISPONIBLES;

  readonly paisSeleccionado = computed(() => {
    const lada = this.claveLada();
    return this.paises.find((p) => p.lada === lada) ?? this.paises[0];
  });

  readonly paisesFiltrados = computed(() => {
    const termino = this.busqueda().trim().toLowerCase();
    if (!termino) {
      return this.paises;
    }
    const sinMas = termino.replace(/^\+/, '');
    return this.paises.filter(
      (p) =>
        p.nombre.toLowerCase().includes(termino) ||
        p.codigo.toLowerCase().includes(termino) ||
        p.lada.toLowerCase().includes(termino) ||
        p.lada.replace(/^\+/, '').includes(sinMas),
    );
  });

  private onChange: (valor: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(valor: string | null): void {
    if (!valor) {
      this.numeroLocal.set('');
      return;
    }
    const texto = String(valor).trim();
    if (!texto) {
      this.numeroLocal.set('');
      return;
    }
    // Si viene con prefijo internacional
    if (texto.startsWith('+')) {
      const coincidencia = this.paises.find((p) => p.lada !== '+' && texto.startsWith(p.lada));
      if (coincidencia) {
        this.claveLada.set(coincidencia.lada);
        this.numeroLocal.set(texto.slice(coincidencia.lada.length).trim());
        return;
      }
    }
    this.numeroLocal.set(texto);
  }

  registerOnChange(fn: (valor: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(estaDeshabilitado: boolean): void {
    this.deshabilitado.set(estaDeshabilitado);
  }

  abrirModalPaises(): void {
    if (this.deshabilitado()) return;
    this.busqueda.set('');
    this.modalAbierto.set(true);
  }

  cerrarModalPaises(): void {
    this.modalAbierto.set(false);
  }

  actualizarBusqueda(texto: string | null | undefined): void {
    this.busqueda.set(texto ?? '');
  }

  seleccionarPais(pais: PaisPrefijo): void {
    this.claveLada.set(pais.lada);
    this.cerrarModalPaises();
    this.emitir();
  }

  cambiarNumero(nuevoNumero: string | null | undefined): void {
    this.numeroLocal.set(nuevoNumero ?? '');
    this.emitir();
  }

  alTocar(): void {
    this.onTouched();
  }

  private emitir(): void {
    const num = this.numeroLocal().trim();
    if (!num) {
      this.onChange('');
      return;
    }
    const lada = this.claveLada();
    if (num.startsWith('+')) {
      this.onChange(num);
    } else {
      this.onChange(`${lada} ${num}`.trim());
    }
  }
}
