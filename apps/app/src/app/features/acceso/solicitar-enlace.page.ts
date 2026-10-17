import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { firstValueFrom } from 'rxjs';
import { authMensajeRespuestaSchema, olvidePasswordEntradaSchema } from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { AccesoMarcoComponent } from './acceso-marco.component.js';
import { validarCampo } from './formulario-acceso.js';

@Component({
  selector: 'nu-solicitar-enlace',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IonButton, IonInput, AccesoMarcoComponent],
  template: `
    <nu-acceso-marco [titulo]="titulo()" [descripcion]="descripcion()">
      @if (mensaje()) {
        <p class="mensaje" role="status">{{ mensaje() }}</p>
        <p>
          Revisa tu bandeja de entrada y la carpeta de correo no deseado. Espera un minuto antes de
          pedir otro enlace.
        </p>
        <ion-button fill="outline" (click)="mensaje.set('')">Solicitar otro enlace</ion-button>
      } @else {
        <form (submit)="solicitar($event)" novalidate [attr.aria-busy]="enviando()">
          <ion-input
            label="Correo electrónico"
            labelPlacement="stacked"
            fill="outline"
            type="email"
            inputmode="email"
            autocomplete="username"
            [spellcheck]="false"
            [formControl]="correo"
            required
            maxlength="254"
            errorText="Escribe un correo válido, por ejemplo nombre@negocio.mx."
          />
          <ion-button type="submit" expand="block" [disabled]="enviando()">{{
            enviando() ? 'Solicitando enlace…' : 'Solicitar enlace'
          }}</ion-button>
        </form>
      }
      @if (error()) {
        <p class="mensaje error" role="alert">{{ error() }}</p>
      }
      <nav class="enlaces" aria-label="Opciones de acceso">
        <a routerLink="/acceso">Volver al inicio de sesión</a>
      </nav>
    </nu-acceso-marco>
  `,
  styleUrl: './acceso.css',
})
export class SolicitarEnlacePage {
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly modo = input.required<'recuperar' | 'verificar'>();
  readonly titulo = computed(() =>
    this.modo() === 'recuperar' ? 'Recuperar contraseña' : 'Reenviar verificación',
  );
  readonly descripcion = computed(() =>
    this.modo() === 'recuperar'
      ? 'Te enviaremos un enlace para elegir una contraseña nueva.'
      : 'Te enviaremos otro enlace para verificar tu correo.',
  );
  readonly correo = new FormControl('', {
    nonNullable: true,
    validators: validarCampo(olvidePasswordEntradaSchema.shape.correo),
  });
  readonly enviando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');

  async solicitar(evento?: Event): Promise<void> {
    evento?.preventDefault();
    if (this.enviando() || this.mensaje()) return;
    this.correo.markAsTouched();
    const entrada = olvidePasswordEntradaSchema.safeParse({ correo: this.correo.value });
    if (!entrada.success) return;
    this.enviando.set(true);
    this.error.set('');
    try {
      const ruta =
        this.modo() === 'recuperar' ? '/auth/olvide-password' : '/auth/reenviar-verificacion';
      const respuesta = await firstValueFrom(
        this.api
          .request('POST', ruta, authMensajeRespuestaSchema, {
            body: entrada.data,
            publica: true,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      this.mensaje.set(respuesta.mensaje);
      this.correo.reset();
    } catch (error) {
      if (!this.destroyRef.destroyed) this.error.set((await normalizarErrorApi(error)).message);
    } finally {
      this.enviando.set(false);
    }
  }
}
