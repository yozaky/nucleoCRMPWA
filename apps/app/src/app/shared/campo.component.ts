import {
  Component,
  Directive,
  ElementRef,
  afterRenderEffect,
  computed,
  contentChild,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { IonIcon } from '@ionic/angular';

interface ControlConEntrada extends HTMLElement {
  getInputElement?: () => Promise<HTMLInputElement | HTMLTextAreaElement>;
  componentOnReady?: () => Promise<unknown>;
}

/** Identifica el control proyectado; no interviene en su valor ni validación. */
@Directive({ selector: '[nuControl]' })
export class ControlCampoDirective {
  readonly elemento = inject<ElementRef<ControlConEntrada>>(ElementRef);
}

let secuencia = 0;

@Component({
  selector: 'nu-campo',
  imports: [IonIcon],
  template: `
    <ng-content />
    <div class="pie-campo">
      <span [id]="marcaId">{{ obligatorio() ? 'Obligatorio' : 'Opcional' }}</span>
      @if (ayuda()) {
        <button
          #boton
          type="button"
          [attr.aria-label]="'Ayuda sobre ' + nombre()"
          [attr.aria-expanded]="abierta()"
          [attr.aria-controls]="ayudaId"
          (click)="abierta.set(!abierta())"
        >
          <ion-icon name="help-circle-outline" aria-hidden="true" />
        </button>
      }
    </div>
    @if (ayuda()) {
      <div [id]="ayudaId" class="ayuda-campo" role="note" [hidden]="!abierta()">
        <p>{{ ayuda() }}</p>
        @if (ejemplo()) {
          <p>Ejemplo: {{ ejemplo() }}</p>
        }
      </div>
    }
  `,
  host: { '(keydown.escape)': 'cerrar($event)' },
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .pie-campo {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--nu-space-8);
      min-height: var(--nu-space-24);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: var(--nu-touch-min);
      min-height: var(--nu-touch-min);
      padding: var(--nu-space-8);
      border: 1px solid var(--nu-borde-suave);
      border-radius: 999px;
      color: var(--nu-primary);
      background: var(--nu-surface);
      cursor: pointer;
      transition:
        background var(--oui-t2) var(--oui-emph),
        transform var(--oui-t1) var(--oui-emph);
    }
    button:hover {
      background: var(--nu-primary-soft);
    }
    button:focus-visible {
      outline: var(--nu-focus-width) solid var(--nu-primary);
      outline-offset: 2px;
    }
    ion-icon {
      width: 24px;
      height: 24px;
    }
    .ayuda-campo {
      padding: var(--nu-space-12) var(--nu-space-16);
      border-radius: var(--oui-rc);
      border-inline-start: 3px solid var(--nu-primary);
      background: var(--nu-primary-soft);
      color: var(--nu-text);
      font-size: var(--nu-font-14);
      overflow-wrap: anywhere;
    }
    .ayuda-campo[hidden] {
      display: none;
    }
    p {
      margin: 0;
    }
    p + p {
      margin-top: var(--nu-space-8);
    }
  `,
})
export class CampoComponent {
  readonly nombre = input.required<string>();
  readonly obligatorio = input(false);
  readonly ayuda = input('');
  readonly ejemplo = input('');
  readonly abierta = signal(false);
  readonly marcaId = `nu-campo-${++secuencia}-marca`;
  readonly ayudaId = `${this.marcaId}-ayuda`;
  private readonly control = contentChild.required(ControlCampoDirective);
  private readonly boton = viewChild<ElementRef<HTMLButtonElement>>('boton');
  private readonly descripciones = computed(() => [
    { id: this.marcaId, texto: this.obligatorio() ? 'Obligatorio' : 'Opcional' },
    ...(this.abierta() && this.ayuda()
      ? [
          {
            id: this.ayudaId,
            texto: `${this.ayuda()}${this.ejemplo() ? ' Ejemplo: ' + this.ejemplo() : ''}`,
          },
        ]
      : []),
  ]);

  constructor() {
    afterRenderEffect((limpiar) => {
      const elemento = this.control().elemento.nativeElement;
      const descripciones = this.descripciones();
      const ids = descripciones.map((descripcion) => descripcion.id);
      let vigente = true;
      let retirar = () => {};
      limpiar(() => {
        vigente = false;
        retirar();
      });
      void (async () => {
        const control = elemento.matches('ion-input, ion-textarea, ion-select')
          ? elemento
          : (elemento.querySelector<ControlConEntrada>('ion-input, ion-textarea, ion-select') ??
            elemento);
        await control.componentOnReady?.();
        const entrada = control.getInputElement
          ? await control.getInputElement()
          : control.matches('input, textarea, select, button')
            ? control
            : (control.shadowRoot?.querySelector<HTMLElement>('input, textarea, button') ??
              control.querySelector<HTMLElement>('input, textarea, select, button'));
        if (!vigente || !entrada) return;
        const raiz = entrada.getRootNode();
        // Los IDREF de ARIA no cruzan Shadow DOM. Solo se reflejan nuestras
        // descripciones, dentro de la raíz del botón nativo de ion-select.
        const reflejos =
          raiz instanceof ShadowRoot
            ? descripciones.map((descripcion) => {
                const reflejo = entrada.ownerDocument.createElement('span');
                reflejo.id = descripcion.id;
                reflejo.hidden = true;
                reflejo.textContent = descripcion.texto;
                return reflejo;
              })
            : [];
        const actualizar = (incluir: boolean) => {
          if (incluir)
            for (const reflejo of reflejos)
              if (reflejo.parentNode !== raiz) raiz.appendChild(reflejo);
          const anteriores = (entrada.getAttribute('aria-describedby') ?? '')
            .split(/\s+/)
            .filter((id) => id && id !== this.marcaId && id !== this.ayudaId);
          const valor = [...new Set([...anteriores, ...(incluir ? ids : [])])].join(' ');
          if (valor !== (entrada.getAttribute('aria-describedby') ?? '')) {
            if (valor) entrada.setAttribute('aria-describedby', valor);
            else entrada.removeAttribute('aria-describedby');
          }
        };
        // Ionic puede actualizar helperText/errorText; conservarlos sin perder la ayuda abierta.
        const observador = new MutationObserver(() => actualizar(true));
        actualizar(true);
        observador.observe(entrada, { attributes: true, attributeFilter: ['aria-describedby'] });
        if (raiz instanceof ShadowRoot) observador.observe(raiz, { childList: true });
        retirar = () => {
          observador.disconnect();
          actualizar(false);
          for (const reflejo of reflejos) reflejo.remove();
        };
      })();
    });
  }

  cerrar(evento: Event) {
    if (!this.abierta()) return;
    evento.preventDefault();
    evento.stopPropagation();
    this.abierta.set(false);
    this.boton()?.nativeElement.focus();
  }
}
