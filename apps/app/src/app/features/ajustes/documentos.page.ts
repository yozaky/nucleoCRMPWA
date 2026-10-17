import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { documentosRegistroRespuestaSchema } from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

@Component({
  selector: 'nu-documentos-ajustes',
  imports: [IonContent, IonButton, RouterLink, EsqueletoListaComponent],
  template: `
    <ion-content>
      <article class="ajustes documentos" [attr.aria-busy]="cargando()">
        <a routerLink="/ajustes">Volver a Ajustes</a>
        <h1>{{ tipo() === 'terminos' ? 'Términos y encargo' : 'Aviso de privacidad' }}</h1>
        @if (cargando()) {
          <nu-esqueleto-lista />
        }
        @if (error()) {
          <p role="alert">{{ error() }}</p>
          <ion-button fill="outline" (click)="cargar()">Volver a cargar documento</ion-button>
        }
        @if (documentos(); as docs) {
          @if (docs.borrador) {
            <p class="aviso">Borrador: requiere revisión jurídica antes de usarse en producción.</p>
          }
          @if (tipo() === 'terminos') {
            <section>
              <h2>Términos de uso</h2>
              <p class="ayuda">Versión {{ docs.terminos.version }}</p>
              <p class="documento">{{ docs.terminos.contenido }}</p>
            </section>
            <section>
              <h2>Encargo de tratamiento de datos</h2>
              <p class="ayuda">Versión {{ docs.encargo.version }}</p>
              <p class="documento">{{ docs.encargo.contenido }}</p>
            </section>
          } @else {
            <section>
              <h2>Aviso simplificado</h2>
              <p class="ayuda">Versión {{ docs.aviso_privacidad.version }}</p>
              <p class="documento">{{ docs.aviso_privacidad.simplificado }}</p>
            </section>
            <section>
              <h2>Aviso integral</h2>
              <p class="documento">{{ docs.aviso_privacidad.integral }}</p>
            </section>
          }
        }
      </article>
    </ion-content>
  `,
  styleUrl: './ajustes.css',
})
export class DocumentosAjustesPage {
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly tipo = input<'privacidad' | 'terminos'>('privacidad');
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly documentos = signal<ReturnType<typeof documentosRegistroRespuestaSchema.parse> | null>(
    null,
  );
  constructor() {
    void this.cargar();
  }
  async cargar(): Promise<void> {
    if (this.cargando()) return;
    this.cargando.set(true);
    this.error.set('');
    try {
      const docs = await firstValueFrom(
        this.api
          .request('GET', '/auth/documentos', documentosRegistroRespuestaSchema, {
            publica: true,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (!this.destroyRef.destroyed) this.documentos.set(docs);
    } catch (error) {
      if (!this.destroyRef.destroyed) this.error.set((await normalizarErrorApi(error)).message);
    } finally {
      this.cargando.set(false);
    }
  }
}
