import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { animate, press, spring, stagger } from 'motion';

/** Devuelve cierto cuando el usuario o el entorno pide reducir movimiento. */
export function prefiereMovimientoReducido(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Anima en cascada los elementos hijos con física spring suave de motion. */
export function animarElementosCascada(
  elementos: Element[] | NodeListOf<Element>,
  opciones?: { desplazamiento?: number; retraso?: number; duracion?: number },
): void {
  if (prefiereMovimientoReducido()) return;
  const lista = Array.from(elementos);
  if (!lista.length) return;
  const y = opciones?.desplazamiento ?? 16;
  const paso = opciones?.retraso ?? 0.04;
  animate(
    lista,
    { opacity: [0, 1], y: [y, 0], scale: [0.975, 1] },
    {
      type: spring,
      stiffness: 380,
      damping: 26,
      mass: 0.72,
      delay: stagger(paso),
    },
  );
}

/** Anima los bloques visibles y tarjetas internas de la página activa al cambiar de ruta. */
export function animarPaginaActiva(raiz: HTMLElement): void {
  if (prefiereMovimientoReducido()) return;
  const paginas = Array.from(raiz.querySelectorAll('ion-router-outlet > *')).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      !el.classList.contains('ion-page-hidden') &&
      el.getAttribute('aria-hidden') !== 'true',
  );
  const activa = paginas.at(-1);
  if (!activa) return;
  const contenedor = activa.querySelector('main, .ajustes');
  if (!contenedor) return;

  const animarNuevos = () => {
    const bloques = Array.from(contenedor.children)
      .filter(
        (el): el is HTMLElement =>
          el instanceof HTMLElement &&
          !el.hidden &&
          !el.dataset['nuAnimado'] &&
          el.tagName !== 'ION-ALERT' &&
          el.tagName !== 'ION-MODAL',
      )
      .slice(0, 10);
    if (bloques.length) {
      for (const b of bloques) b.dataset['nuAnimado'] = '1';
      animarElementosCascada(bloques, { desplazamiento: 16, retraso: 0.045 });
    }
    const tarjetas = Array.from(
      contenedor.querySelectorAll(
        '.tarjeta-accion, .tarjeta-modulo, .kpi-cobranza, .indicador, .etapa-oportunidades, .tipos-documento > *, .tarjeta-sin-acceso, nu-vacio, .panel-sync, tbody tr',
      ),
    )
      .filter((el): el is HTMLElement => el instanceof HTMLElement && !el.dataset['nuAnimado'])
      .slice(0, 16);
    if (tarjetas.length) {
      for (const t of tarjetas) t.dataset['nuAnimado'] = '1';
      animarElementosCascada(tarjetas, { desplazamiento: 14, retraso: 0.035 });
    }
  };

  animarNuevos();
  if (typeof MutationObserver !== 'undefined') {
    const observador = new MutationObserver(() => animarNuevos());
    observador.observe(contenedor, { childList: true, subtree: true });
    setTimeout(() => observador.disconnect(), 700);
  }
}

/** Anima la entrada de un bloque individual con motion al renderizarse. */
@Directive({
  selector: '[nuMotionEntrada]',
  standalone: true,
})
export class MotionEntradaDirective {
  private readonly ref = inject(ElementRef<HTMLElement>);
  readonly nuMotionRetraso = input(0);

  constructor() {
    afterNextRender(() => {
      if (prefiereMovimientoReducido()) return;
      animate(
        this.ref.nativeElement,
        { opacity: [0, 1], y: [14, 0], scale: [0.985, 1] },
        {
          type: spring,
          stiffness: 380,
          damping: 26,
          mass: 0.72,
          delay: this.nuMotionRetraso(),
        },
      );
    });
  }
}

/** Anima en cascada los hijos directos (o un selector) y añade respuesta táctil sutil. */
@Directive({
  selector: '[nuMotionCascada]',
  standalone: true,
})
export class MotionCascadaDirective {
  private readonly ref = inject(ElementRef<HTMLElement>);
  readonly nuMotionSelector = input('');

  constructor() {
    afterNextRender(() => {
      if (prefiereMovimientoReducido()) return;
      const host = this.ref.nativeElement;
      const selector = this.nuMotionSelector();
      const hijos = selector ? host.querySelectorAll(selector) : Array.from(host.children);
      animarElementosCascada(hijos);
      for (const el of Array.from(hijos)) {
        if (el instanceof HTMLElement && (el.tagName === 'A' || el.tagName === 'BUTTON')) {
          press(el, (objetivo) => {
            animate(objetivo, { scale: 0.975 }, { duration: 0.1 });
            return () =>
              animate(objetivo, { scale: 1 }, { type: spring, stiffness: 420, damping: 24 });
          });
        }
      }
    });
  }
}

/** Anima la apertura de cualquier ion-modal y sus bloques internos con motion. */
export function animarAperturaModal(modal: HTMLElement): void {
  if (prefiereMovimientoReducido()) return;
  const bloques = modal.querySelectorAll(
    '.nu-modal-cabecera, .nu-modal-seccion, .bloque-paso, .bloque-captura, .bloque-catalogo, .tarjeta-paso, .modal-bloque, form > section, fieldset',
  );
  if (bloques.length) {
    animarElementosCascada(bloques, { desplazamiento: 12, retraso: 0.035, duracion: 0.26 });
  }
}

/** Anima la apertura de un ion-modal y habilita el cierre confiable con la tecla Escape. */
@Directive({
  selector: '[nuMotionModal]',
  standalone: true,
  host: {
    '(ionModalDidPresent)': 'alPresentar()',
    '(ionModalDidDismiss)': 'alCerrar()',
  },
})
export class MotionModalDirective {
  private readonly ref = inject(ElementRef<HTMLIonModalElement>);
  private readonly destruir = inject(DestroyRef);
  private activo = false;
  private readonly alPresionarEscape = (evento: KeyboardEvent) => {
    if (!this.activo || evento.key !== 'Escape') return;
    evento.preventDefault();
    void this.ref.nativeElement.dismiss(undefined, 'cancel');
  };

  constructor() {
    this.destruir.onDestroy(() => this.desactivarEscape());
  }

  alPresentar(): void {
    this.activo = true;
    window.addEventListener('keydown', this.alPresionarEscape);
    animarAperturaModal(this.ref.nativeElement);
  }

  alCerrar(): void {
    this.desactivarEscape();
  }

  private desactivarEscape(): void {
    this.activo = false;
    window.removeEventListener('keydown', this.alPresionarEscape);
  }
}
