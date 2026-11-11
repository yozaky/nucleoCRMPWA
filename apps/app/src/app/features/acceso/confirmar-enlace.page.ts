import { Location } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { firstValueFrom } from 'rxjs';
import {
  authMensajeRespuestaSchema,
  restablecerPasswordEntradaSchema,
  verificarCorreoEntradaSchema,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { SessionService } from '../../core/session.service.js';
import { AccesoMarcoComponent } from './acceso-marco.component.js';
import { validarCampo } from './formulario-acceso.js';
import { tokenDesdeFragmento } from './token-enlace.js';

@Component({
  selector: 'nu-confirmar-enlace',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonInput,
    IonInputPasswordToggle,
    AccesoMarcoComponent,
  ],
  template: `
    <nu-acceso-marco [titulo]="titulo()" [descripcion]="descripcion()">
      @if (mensaje()) {
        <p class="mensaje" role="status">{{ mensaje() }}</p>
      } @else if (tieneToken()) {
        <form (submit)="confirmar($event)" novalidate [attr.aria-busy]="enviando()">
          @if (modo() === 'restablecer') {
            <ion-input
              label="Contraseña nueva"
              labelPlacement="stacked"
              fill="outline"
              type="password"
              autocomplete="new-password"
              [formControl]="password"
              required
              maxlength="128"
              helperText="Usa al menos 10 caracteres. Puedes usar una frase."
              errorText="Usa de 10 a 128 caracteres y evita contraseñas muy comunes."
            >
              <ion-input-password-toggle slot="end" />
            </ion-input>
            <p class="ayuda">
              Al guardar se cerrarán tus sesiones. Después podrás entrar con la contraseña nueva.
            </p>
          }
          <ion-button type="submit" expand="block" [disabled]="enviando()">{{
            enviando() ? 'Confirmando…' : accion()
          }}</ion-button>
        </form>
      } @else if (!error()) {
        <p class="mensaje" role="status">
          Abre el enlace que recibiste por correo. Si venció o ya lo usaste, solicita otro.
        </p>
      }
      @if (error()) {
        <p class="mensaje error" role="alert">{{ error() }}</p>
      }
      <nav class="enlaces" aria-label="Opciones de acceso">
        @if (!mensaje()) {
          <a
            [routerLink]="modo() === 'restablecer' ? '/acceso/olvide-password' : '/acceso/reenviar'"
            >Solicitar otro enlace</a
          >
        }
        <a routerLink="/acceso">Volver al inicio de sesión</a>
      </nav>
    </nu-acceso-marco>
  `,
  styleUrl: './acceso.css',
})
export class ConfirmarEnlacePage {
  private readonly api = inject(ApiClient);
  private readonly sesion = inject(SessionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ruta = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private token: string | null = null;
  private revision = 0;
  readonly tieneToken = signal(false);
  readonly modo = input.required<'verificar' | 'restablecer'>();
  readonly titulo = computed(() =>
    this.modo() === 'verificar' ? 'Verificar correo' : 'Restablecer contraseña',
  );
  readonly descripcion = computed(() =>
    this.modo() === 'verificar'
      ? 'Confirma que este correo es tuyo para entrar a Núcleo.'
      : 'Elige una contraseña nueva para tu cuenta.',
  );
  readonly accion = computed(() =>
    this.modo() === 'verificar' ? 'Verificar correo' : 'Guardar contraseña',
  );
  readonly password = new FormControl('', {
    nonNullable: true,
    validators: validarCampo(restablecerPasswordEntradaSchema.shape.password),
  });
  readonly enviando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');

  constructor() {
    this.ruta.fragment.pipe(takeUntilDestroyed()).subscribe((fragmento) => {
      if (!fragmento) return;
      this.revision++;
      this.token = tokenDesdeFragmento(fragmento);
      this.tieneToken.set(this.token !== null);
      this.password.reset();
      this.mensaje.set('');
      this.error.set(this.token ? '' : 'El enlace no es válido. Solicita uno nuevo.');
      this.location.replaceState(this.location.path(false));
    });
    this.destroyRef.onDestroy(() => {
      this.token = null;
    });
  }

  ionViewDidLeave(): void {
    this.revision++;
    this.token = null;
    this.tieneToken.set(false);
    this.password.reset();
  }

  async confirmar(evento?: Event): Promise<void> {
    evento?.preventDefault();
    if (this.enviando() || !this.token || this.mensaje()) return;
    this.password.markAsTouched();
    const esReset = this.modo() === 'restablecer';
    const entrada = esReset
      ? restablecerPasswordEntradaSchema.safeParse({
          token: this.token,
          password: this.password.value,
        })
      : verificarCorreoEntradaSchema.safeParse({ token: this.token });
    if (!entrada.success) return;
    const revision = this.revision;
    const contexto = this.sesion.contextoActual();
    const tokenSesion = this.sesion.tokenActual();
    this.enviando.set(true);
    this.error.set('');
    try {
      const respuesta = await firstValueFrom(
        this.api
          .request(
            'POST',
            esReset ? '/auth/restablecer-password' : '/auth/verificar-correo',
            authMensajeRespuestaSchema,
            { body: entrada.data, publica: true, silenciosa: true },
          )
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (this.revision === revision) {
        this.token = null;
        this.tieneToken.set(false);
        this.password.reset();
        this.mensaje.set(respuesta.mensaje);
      }
      if (esReset) await this.sesion.revocar(contexto, tokenSesion ?? undefined);
    } catch (error) {
      if (this.destroyRef.destroyed || this.revision !== revision) return;
      const fallo = await normalizarErrorApi(error);
      if (fallo.status === 400) {
        this.token = null;
        this.tieneToken.set(false);
      }
      this.error.set(fallo.message);
    } finally {
      this.enviando.set(false);
    }
  }
}
