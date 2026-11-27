import { Component, computed, input, output, signal } from '@angular/core';
import { IonButton, IonDatetime, IonIcon, IonModal } from '@ionic/angular';

function normalizarMinuto(valor: string): string {
  const limpio = valor.trim();
  if (!limpio) return '';
  const coincidencia = limpio.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return coincidencia?.[1] ?? '';
}

function formatoActualLocal(): string {
  const ahora = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${ahora.getFullYear()}-${pad(ahora.getMonth() + 1)}-${pad(ahora.getDate())}T${pad(ahora.getHours())}:${pad(ahora.getMinutes())}`;
}

@Component({
  selector: 'nu-fecha-hora-campo',
  standalone: true,
  imports: [IonButton, IonDatetime, IonIcon, IonModal],
  template: `
    <div class="campo-fecha" [class.deshabilitado]="deshabilitado()">
      <span class="etiqueta-campo">{{ etiqueta() }}</span>
      <div class="fila-control">
        <button
          type="button"
          class="disparador"
          [disabled]="deshabilitado()"
          [attr.aria-describedby]="ariaDescribedby() || null"
          [attr.aria-label]="etiqueta() + ': ' + textoMostrado()"
          (click)="abrir()"
        >
          <span class="valor-texto" [class.vacio]="!valor()">{{ textoMostrado() }}</span>
          <ion-icon name="calendar-outline" class="icono-cal" aria-hidden="true" />
        </button>
        @if (valor() && !deshabilitado()) {
          <button
            type="button"
            class="boton-limpiar"
            [attr.aria-label]="'Limpiar ' + etiqueta().toLowerCase()"
            (click)="limpiarDirecto()"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        }
      </div>
    </div>

    <ion-modal
      class="nu-modal-fecha-hora"
      [isOpen]="abierto()"
      [backdropDismiss]="true"
      (didDismiss)="alCerrarModal()"
    >
      <ng-template>
        <div class="contenedor-selector">
          <header class="cabecera-selector">
            <div>
              <p class="sub-selector">Fecha y hora</p>
              <h3 class="titulo-selector">{{ etiqueta() }}</h3>
            </div>
            <button
              type="button"
              class="nu-modal-cerrar"
              aria-label="Cerrar selector de fecha"
              (click)="abierto.set(false)"
            >
              <ion-icon name="close-outline" aria-hidden="true" />
            </button>
          </header>

          <ion-datetime
            presentation="date-time"
            locale="es-MX"
            hourCycle="h12"
            [preferWheel]="false"
            [showDefaultButtons]="false"
            [value]="borrador()"
            (ionChange)="alCambiarDatetime($event)"
          />

          <footer class="pie-selector">
            <ion-button type="button" fill="clear" (click)="limpiarYConfirmar()">
              Borrar
            </ion-button>
            <div class="pie-derecha">
              <ion-button type="button" fill="outline" (click)="elegirHoy()">Hoy</ion-button>
              <ion-button type="button" (click)="confirmar()">Listo</ion-button>
            </div>
          </footer>
        </div>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .campo-fecha {
      display: grid;
      gap: 6px;
      padding: 10px 14px;
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-surface-2);
      transition:
        border-color var(--oui-t2) var(--oui-emph),
        background var(--oui-t2) var(--oui-emph);
    }
    .campo-fecha:focus-within {
      border-color: var(--nu-primary);
      background: var(--nu-surface);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--nu-primary) 16%, transparent);
    }
    .campo-fecha.deshabilitado {
      opacity: 0.6;
    }
    .etiqueta-campo {
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
      line-height: 1.2;
    }
    .fila-control {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 32px;
    }
    .disparador {
      flex: 1;
      min-width: 0;
      min-height: 36px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--nu-text);
      font: inherit;
      font-size: var(--nu-font-16);
      text-align: left;
      cursor: pointer;
    }
    .disparador:disabled {
      cursor: not-allowed;
    }
    .valor-texto {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .valor-texto.vacio {
      color: var(--nu-text-muted);
    }
    .icono-cal {
      inline-size: 20px;
      block-size: 20px;
      color: var(--nu-text-muted);
      flex-shrink: 0;
    }
    .boton-limpiar {
      display: inline-grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--nu-text-muted);
      cursor: pointer;
      flex-shrink: 0;
    }
    .boton-limpiar:hover {
      background: color-mix(in srgb, var(--nu-danger) 12%, transparent);
      color: var(--nu-danger);
    }
    .contenedor-selector {
      display: flex;
      flex-direction: column;
      background: var(--nu-surface);
      color: var(--nu-text);
      border-radius: var(--oui-r);
      overflow: hidden;
    }
    .cabecera-selector {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px 12px;
      border-bottom: 1px solid var(--nu-borde-suave);
    }
    .sub-selector {
      margin: 0;
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
      font-weight: var(--nu-font-medium);
    }
    .titulo-selector {
      margin: 2px 0 0;
      font-size: var(--nu-font-18);
      font-weight: var(--nu-font-semibold);
    }
    ion-datetime {
      --background: var(--nu-surface);
      --background-rgb: 255, 255, 255;
      --title-color: var(--nu-text);
      --wheel-highlight-background: var(--nu-primary-soft);
      --wheel-fade-background-rgb: 255, 255, 255;
      margin-inline: auto;
      max-width: 100%;
    }
    .pie-selector {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 16px 16px;
      border-top: 1px solid var(--nu-borde-suave);
    }
    .pie-derecha {
      display: flex;
      align-items: center;
      gap: 8px;
    }
  `,
})
export class FechaHoraCampoComponent {
  readonly etiqueta = input.required<string>();
  readonly valor = input('');
  readonly deshabilitado = input(false);
  readonly ariaDescribedby = input('');
  readonly valorChange = output<string>();
  readonly salir = output<void>();

  readonly abierto = signal(false);
  readonly borrador = signal('');

  readonly textoMostrado = computed(() => {
    const limpio = normalizarMinuto(this.valor());
    if (!limpio) return 'Elegir fecha y hora';
    const fecha = new Date(`${limpio}:00`);
    if (Number.isNaN(fecha.getTime())) return limpio;
    return new Intl.DateTimeFormat('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(fecha);
  });

  abrir(): void {
    if (this.deshabilitado()) return;
    this.borrador.set(normalizarMinuto(this.valor()) || formatoActualLocal());
    this.abierto.set(true);
  }

  alCambiarDatetime(evento: CustomEvent<{ value?: string | string[] | null }>): void {
    const raw = evento.detail.value;
    const texto = Array.isArray(raw) ? raw[0] : raw;
    if (typeof texto === 'string') {
      const normalizado = normalizarMinuto(texto);
      if (normalizado) this.borrador.set(normalizado);
    }
  }

  elegirHoy(): void {
    this.borrador.set(formatoActualLocal());
  }

  confirmar(): void {
    const final = normalizarMinuto(this.borrador());
    this.valorChange.emit(final);
    this.abierto.set(false);
    this.salir.emit();
  }

  limpiarYConfirmar(): void {
    this.borrador.set('');
    this.valorChange.emit('');
    this.abierto.set(false);
    this.salir.emit();
  }

  limpiarDirecto(): void {
    this.valorChange.emit('');
    this.salir.emit();
  }

  alCerrarModal(): void {
    this.abierto.set(false);
    this.salir.emit();
  }
}
