import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { animate, press, spring, stagger } from 'motion';

/** Devuelve cierto cuando el usuario o el entorno pide reducir movimiento. */
export function prefiereMovimientoReducido(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset['motion'] === 'reduced') {
    return true;
  }
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Ejecuta una transición FLIP al estilo One UI 9 alrededor de una mutación del DOM. */
export function ejecutarFlip(
  contenedores: Element[] | NodeListOf<Element>,
  mutar: () => void,
  duracion = 460,
): void {
  const lista = Array.from(contenedores).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  const previos = new Map<HTMLElement, DOMRect>();
  for (const el of lista) {
    if (!el.hidden && el.offsetParent !== null) {
      previos.set(el, el.getBoundingClientRect());
    }
    for (const anim of el.getAnimations?.() ?? []) anim.cancel();
  }
  mutar();
  if (prefiereMovimientoReducido()) return;
  for (const el of lista) {
    if (el.hidden || el.offsetParent === null) continue;
    const antes = previos.get(el);
    const despues = el.getBoundingClientRect();
    if (!antes) {
      el.animate?.(
        [
          { opacity: 0, transform: 'scale(0.92)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: duracion,
          easing: 'cubic-bezier(0.34, 1.25, 0.64, 1)',
          fill: 'backwards',
        },
      );
      continue;
    }
    const dx = antes.left - despues.left;
    const dy = antes.top - despues.top;
    if (dx || dy) {
      el.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: duracion,
        easing: 'cubic-bezier(0.34, 1.25, 0.64, 1)',
      });
    }
  }
}

/** Anima en cascada los elementos hijos con física spring rápida de motion. */
export function animarElementosCascada(
  elementos: Element[] | NodeListOf<Element>,
  opciones?: { desplazamiento?: number; retraso?: number; duracion?: number },
): void {
  if (prefiereMovimientoReducido()) return;
  const lista = Array.from(elementos);
  if (!lista.length) return;
  const y = opciones?.desplazamiento ?? 8;
  const pasoBase = opciones?.retraso ?? 0.018;
  const paso = lista.length > 1 ? Math.min(pasoBase, 0.09 / (lista.length - 1)) : 0;
  animate(
    lista,
    { opacity: [0, 1], y: [y, 0], scale: [0.99, 1] },
    {
      type: spring,
      stiffness: 480,
      damping: 32,
      mass: 0.55,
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

  const yaManejado = (el: HTMLElement): boolean =>
    Boolean(
      el.dataset['nuAnimado'] ||
      el.hasAttribute('nuMotionEntrada') ||
      el.hasAttribute('nuMotionCascada') ||
      el.closest('[nuMotionCascada]'),
    );

  const animarNuevos = () => {
    const bloques = Array.from(contenedor.children)
      .filter(
        (el): el is HTMLElement =>
          el instanceof HTMLElement &&
          !el.hidden &&
          !yaManejado(el) &&
          el.tagName !== 'ION-ALERT' &&
          el.tagName !== 'ION-MODAL',
      )
      .slice(0, 8);
    if (bloques.length) {
      for (const b of bloques) b.dataset['nuAnimado'] = '1';
      animarElementosCascada(bloques, { desplazamiento: 8, retraso: 0.018 });
    }
    const tarjetas = Array.from(
      contenedor.querySelectorAll(
        '.tarjeta-accion, .tarjeta-modulo, .kpi-cobranza, .indicador, .etapa-oportunidades, .tipos-documento > *, .tarjeta-sin-acceso, nu-vacio, .panel-sync, .oui-demo',
      ),
    )
      .filter((el): el is HTMLElement => el instanceof HTMLElement && !yaManejado(el))
      .slice(0, 12);
    if (tarjetas.length) {
      for (const t of tarjetas) t.dataset['nuAnimado'] = '1';
      animarElementosCascada(tarjetas, { desplazamiento: 6, retraso: 0.015 });
    }
  };

  animarNuevos();
  if (typeof MutationObserver !== 'undefined') {
    const observador = new MutationObserver(() => animarNuevos());
    observador.observe(contenedor, { childList: true, subtree: true });
    setTimeout(() => observador.disconnect(), 180);
  }
}

/** Efecto ripple radial de One UI 9 en cualquier control interactivo. */
@Directive({
  selector: '[nuRipple]',
  standalone: true,
  host: {
    '(pointerdown)': 'disparar($event)',
  },
})
export class RippleOneUiDirective {
  private readonly ref = inject(ElementRef<HTMLElement>);

  disparar(evento: PointerEvent): void {
    if (prefiereMovimientoReducido()) return;
    const host = this.ref.nativeElement;
    if ((host as HTMLButtonElement).disabled) return;
    const rect = host.getBoundingClientRect();
    const onda = document.createElement('span');
    onda.className = 'oui-rp';
    onda.style.setProperty('--x', `${evento.clientX - rect.left}px`);
    onda.style.setProperty('--y', `${evento.clientY - rect.top}px`);
    host.appendChild(onda);
    setTimeout(() => onda.remove(), 620);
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
      const host = this.ref.nativeElement;
      host.dataset['nuAnimado'] = '1';
      if (prefiereMovimientoReducido()) return;
      animate(
        host,
        { opacity: [0, 1], y: [8, 0], scale: [0.99, 1] },
        {
          type: spring,
          stiffness: 480,
          damping: 32,
          mass: 0.55,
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
      const host = this.ref.nativeElement;
      host.dataset['nuAnimado'] = '1';
      if (prefiereMovimientoReducido()) return;
      const selector = this.nuMotionSelector();
      const hijos = selector ? host.querySelectorAll(selector) : Array.from(host.children);
      for (const el of Array.from(hijos)) {
        if (el instanceof HTMLElement) el.dataset['nuAnimado'] = '1';
      }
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
