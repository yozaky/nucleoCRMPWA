import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, type RouterStateSnapshot } from '@angular/router';
import { TEXTOS_INTERFAZ } from './textos-interfaz.js';

/** Traduce el título visible sin cambiar metadatos, rutas ni enlaces guardados. */
@Injectable()
export class TituloInterfazStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const titulo = this.buildTitle(snapshot);
    if (titulo === undefined) return;
    this.title.setTitle(
      titulo === 'Oportunidades | Núcleo'
        ? `${TEXTOS_INTERFAZ.oportunidades.titulo} | Núcleo`
        : titulo,
    );
  }
}
