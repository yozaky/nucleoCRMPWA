import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  idSchema,
  MARCA_BORRADOR_LEGAL,
  publicacionAvisoNegocioSchema,
  type PublicacionAvisoNegocio,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

@Component({
  selector: 'nu-aviso-publico',
  imports: [RouterLink, IonButton, IonContent, EsqueletoListaComponent],
  styleUrl: './aviso-publico.css',
  template: `<ion-content
    ><header class="marca">
      <a routerLink="/inicio" aria-label="Ir a Núcleo">
        <span class="monograma" aria-hidden="true">
          <svg viewBox="0 0 32 32" focusable="false">
            <polygon
              points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2"
              fill="none"
              stroke="currentColor"
              stroke-opacity="0.34"
              stroke-width="1.4"
              stroke-linejoin="round"
            />
            <polygon
              points="9.5,11 13.4,13.2 13.4,22.5 9.5,20.3"
              fill="currentColor"
              fill-opacity="0.68"
            />
            <polygon
              points="22.5,21 18.6,18.8 18.6,9.5 22.5,11.7"
              fill="currentColor"
              fill-opacity="0.46"
            />
            <polygon points="9.5,11 13.6,8.8 22.5,21 18.4,23.2" fill="currentColor" />
          </svg>
        </span>
        Núcleo</a
      >
    </header>
    <main [attr.aria-busy]="cargando()">
      <header class="cabecera">
        <h1>Aviso de privacidad</h1>
        <ion-button fill="outline" [disabled]="cargando() || !red.enLinea()" (click)="cargar()"
          >Actualizar aviso</ion-button
        >
      </header>
      @if (!red.enLinea()) {
        <p class="aviso" role="status">
          Sin conexión. Conéctate para consultar la publicación vigente.
        </p>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (mensaje()) {
        <p class="aviso" role="status">{{ mensaje() }}</p>
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      }
      @if (datos(); as d) {
        <p class="responsable">{{ d.responsable }}</p>
        <p class="ayuda">Versión {{ d.version }} · Publicado por el negocio</p>
        <p class="aviso">{{ marca }}</p>
        <nav class="secciones" aria-label="Secciones del aviso">
          <a href="#aviso-simplificado">Aviso simplificado</a
          ><a href="#aviso-integral">Aviso integral</a>
        </nav>
        <section aria-labelledby="aviso-simplificado">
          <div class="encabezado">
            <h2 id="aviso-simplificado">Aviso simplificado</h2>
            <ion-button fill="clear" (click)="copiar('simplificado')"
              >Copiar aviso simplificado</ion-button
            >
          </div>
          <p class="texto">{{ d.simplificado }}</p>
        </section>
        <section aria-labelledby="aviso-integral">
          <div class="encabezado">
            <h2 id="aviso-integral">Aviso integral</h2>
            <ion-button fill="clear" (click)="copiar('integral')">Copiar aviso integral</ion-button>
          </div>
          <p class="texto">{{ d.integral }}</p>
        </section>
      }
    </main></ion-content
  >`,
})
export class AvisoPublicoPage {
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  private id = '';
  private revision = 0;
  readonly marca = MARCA_BORRADOR_LEGAL;
  readonly cargando = signal(false);
  readonly datos = signal<PublicacionAvisoNegocio | null>(null);
  readonly error = signal('');
  readonly mensaje = signal('');
  constructor() {
    this.destroyRef.onDestroy(() => this.revision++);
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((p) => {
        this.id = p.get('id') ?? '';
        void this.cargar();
      });
  }
  async cargar() {
    const revision = ++this.revision,
      id = this.id;
    this.datos.set(null);
    this.error.set('');
    this.mensaje.set('');
    this.cargando.set(false);
    if (!idSchema.safeParse(id).success) {
      this.error.set('El enlace del aviso no es válido. Pide al negocio su enlace actualizado.');
      return;
    }
    if (!this.red.enLinea()) {
      this.error.set('Conéctate para consultar el aviso del negocio.');
      return;
    }
    this.cargando.set(true);
    try {
      const d = await firstValueFrom(
        this.api
          .request('GET', '/privacidad/aviso', publicacionAvisoNegocioSchema, {
            params: { aviso: id },
            publica: true,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (revision !== this.revision) return;
      if (d.id !== id) throw Error('El aviso no corresponde al enlace.');
      this.datos.set(d);
    } catch (e: unknown) {
      if (revision === this.revision)
        this.error.set(
          e instanceof ApiError && e.status === 404
            ? 'El aviso no está publicado o fue retirado. Pide al negocio su aviso actualizado.'
            : 'No se pudo consultar el aviso. Revisa tu conexión y vuelve a intentar.',
        );
    } finally {
      if (revision === this.revision) this.cargando.set(false);
    }
  }
  async copiar(tipo: 'integral' | 'simplificado') {
    const d = this.datos();
    if (!d) return;
    try {
      await navigator.clipboard.writeText(d[tipo]);
      if (this.datos() === d) this.mensaje.set('Texto del aviso copiado.');
    } catch {
      if (this.datos() === d)
        this.error.set('No se pudo copiar. Selecciona el texto del aviso para copiarlo.');
    }
  }
}
