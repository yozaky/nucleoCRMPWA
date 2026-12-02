import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

/** Descarga las vistas de cobro cuando el service worker ya puede conservarlas. */
@Injectable({ providedIn: 'root' })
export class PreparacionCobranza {
  private readonly documento = inject(DOCUMENT);
  private actual: Promise<void> | null = null;

  preparar(vigente: () => boolean): Promise<void> {
    const worker = this.documento.defaultView?.navigator.serviceWorker;
    if (!worker) return Promise.resolve();
    this.actual ??= (async () => {
      if (!worker.controller)
        await new Promise<void>((resolver) =>
          worker.addEventListener('controllerchange', () => resolver(), { once: true }),
        );
      if (!vigente()) {
        this.actual = null;
        return;
      }
      await new Promise<void>((resolver, rechazar) => {
        const script = this.documento.createElement('script');
        script.type = 'module';
        script.src = new URL('nu-cobranza-offline.js', this.documento.baseURI).href;
        script.onload = () => resolver();
        script.onerror = () => {
          script.remove();
          rechazar(new Error('No se pudieron preparar las vistas de cobro.'));
        };
        this.documento.head.append(script);
      });
    })().catch((error: unknown) => {
      this.actual = null;
      throw error;
    });
    return this.actual;
  }
}
