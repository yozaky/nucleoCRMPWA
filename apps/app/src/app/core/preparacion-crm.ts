import { DOCUMENT } from '@angular/common';
import { Inject, Injectable } from '@angular/core';

/** Prepara recursos técnicos inferidos del build, sin nombres internos de Ionic. */
@Injectable({ providedIn: 'root' })
export class PreparacionCrm {
  private actual: Promise<void> | null = null;
  constructor(@Inject(DOCUMENT) private readonly documento: Document) {}
  preparar(): Promise<void> {
    if (this.actual) return this.actual;
    const script = this.documento.createElement('script');
    script.type = 'module';
    script.src = new URL('nu-crm-ionic.js', this.documento.baseURI).href;
    const apertura = new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        this.actual = null;
        reject(new Error('No se pudieron preparar los recursos del CRM.'));
      };
    });
    this.actual = apertura;
    this.documento.head.append(script);
    return apertura;
  }
}
