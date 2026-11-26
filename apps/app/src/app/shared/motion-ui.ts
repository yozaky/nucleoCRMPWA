import { afterNextRender, Directive, ElementRef, inject, input } from '@angular/core';
import { animate, press, stagger } from 'motion';

/** Devuelve cierto cuando el usuario o el entorno pide reducir movimiento. */
export function prefiereMovimientoReducido(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Anima en cascada los elementos hijos con física suave de motion. */
export function animarElementosCascada(
  elementos: Element[] | NodeListOf<Element>,
  opciones?: { desplazamiento?: number; retraso?: number; duracion?: number },
): void {
  if (prefiereMovimientoReducido()) return;
  const lista = Array.from(elementos);
  if (!lista.length) return;
  const y = opciones?.desplazamiento ?? 14;
  const paso = opciones?.retraso ?? 0.045;
  const duracion = opciones?.duracion ?? 0.34;
  animate(
    lista,
    { opacity: [0, 1], y: [y, 0], scale: [0.985, 1] },
    { duration: duracion, delay: stagger(paso), ease: [0.22, 1, 0.36, 1] },
  );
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
        { opacity: [0, 1], y: [12, 0] },
        { duration: 0.32, delay: this.nuMotionRetraso(), ease: [0.22, 1, 0.36, 1] },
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
            animate(objetivo, { scale: 0.985 }, { duration: 0.1 });
            return () => animate(objetivo, { scale: 1 }, { duration: 0.18 });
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
    animarElementosCascada(bloques, { desplazamiento: 10, retraso: 0.035, duracion: 0.26 });
  }
}

/** Anima la apertura de un ion-modal y sus bloques internos con motion. */
@Directive({
  selector: '[nuMotionModal]',
  standalone: true,
  host: {
    '(ionModalDidPresent)': 'animarContenido()',
  },
})
export class MotionModalDirective {
  private readonly ref = inject(ElementRef<HTMLElement>);

  animarContenido(): void {
    animarAperturaModal(this.ref.nativeElement);
  }
}
