import { BreakpointObserver } from '@angular/cdk/layout';
import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

const ANCHO_TABLA = '(min-width: 768px)';

@Injectable({ providedIn: 'root' })
export class VistaTabla {
  private readonly viewport = inject(BreakpointObserver);
  readonly visible = toSignal(
    this.viewport.observe(ANCHO_TABLA).pipe(map((estado) => estado.matches)),
    { initialValue: this.viewport.isMatched(ANCHO_TABLA) },
  );
}
