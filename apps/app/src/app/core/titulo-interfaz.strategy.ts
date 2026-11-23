import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, type RouterStateSnapshot } from '@angular/router';
import { TEXTOS_INTERFAZ } from './textos-interfaz.js';

const TITULOS_VISIBLES: Readonly<Record<string, string>> = {
  'Oportunidades | Núcleo': `${TEXTOS_INTERFAZ.oportunidades.titulo} | Núcleo`,
  'Panel | Núcleo': `${TEXTOS_INTERFAZ.panel.titulo} | Núcleo`,
  'Bitácora del negocio | Núcleo': `${TEXTOS_INTERFAZ.bitacora.titulo} | Núcleo`,
  'Cobranza | Núcleo': `${TEXTOS_INTERFAZ.cobranza.titulo} | Núcleo`,
  'Pagos | Núcleo': `${TEXTOS_INTERFAZ.cobranza.historial} | Núcleo`,
  'Pago | Núcleo': `${TEXTOS_INTERFAZ.cobranza.detalle} | Núcleo`,
  'Registrar pago | Núcleo': `${TEXTOS_INTERFAZ.cobranza.registrar} | Núcleo`,
  'Sincronización | Núcleo': `${TEXTOS_INTERFAZ.sincronizacion.titulo} | Núcleo`,
};

/** Traduce el título visible sin cambiar metadatos, rutas ni enlaces guardados. */
@Injectable()
export class TituloInterfazStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const titulo = this.buildTitle(snapshot);
    if (titulo === undefined) return;
    this.title.setTitle(TITULOS_VISIBLES[titulo] ?? titulo);
  }
}
