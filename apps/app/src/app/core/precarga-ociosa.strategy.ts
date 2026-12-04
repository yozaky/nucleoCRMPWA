import { Injectable } from '@angular/core';
import type { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of } from 'rxjs';

/** Precarga módulos diferidos cuando el navegador queda ocioso para navegar al instante. */
@Injectable({ providedIn: 'root' })
export class PrecargaOciosaStrategy implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (route.data?.['sinPrecarga']) return of(null);
    return new Observable((sub) => {
      let inner: { unsubscribe(): void } | undefined;
      let cancelado = false;
      const ejecutar = () => {
        if (cancelado) return;
        inner = load().subscribe({
          next: (v) => sub.next(v),
          error: () => sub.complete(),
          complete: () => sub.complete(),
        });
      };
      if (typeof requestIdleCallback === 'function') {
        const id = requestIdleCallback(ejecutar, { timeout: 1500 });
        return () => {
          cancelado = true;
          cancelIdleCallback(id);
          inner?.unsubscribe();
        };
      }
      const id = setTimeout(ejecutar, 500);
      return () => {
        cancelado = true;
        clearTimeout(id);
        inner?.unsubscribe();
      };
    });
  }
}
