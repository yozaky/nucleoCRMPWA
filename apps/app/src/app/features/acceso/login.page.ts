import { Location } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonIcon, IonInput } from '@ionic/angular';
import { idSchema, loginEntradaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { GoogleAuthPwaService } from '../../core/google-auth.service.js';
import { SessionService } from '../../core/session.service.js';
import { CerrarSesionComponent } from '../../shared/cerrar-sesion.component.js';
import { AccesoMarcoComponent } from './acceso-marco.component.js';
import { validarCampo } from './formulario-acceso.js';
import { InstalarPwaComponent } from '../../shared/instalar-pwa.component.js';

@Component({
  selector: 'nu-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonIcon,
    IonInput,
    AccesoMarcoComponent,
    CerrarSesionComponent,
    InstalarPwaComponent,
  ],
  template: `
    <nu-acceso-marco
      titulo="Iniciar sesión"
      descripcion="Usa el correo de tu cuenta para entrar a tu negocio."
    >
      @let datos = acceso.sesion();
      @if (datos && !membresiaInvitada()) {
        <p class="mensaje" role="status">
          Sesión activa en {{ datos.perfil.empresa.nombre_comercial }}.
        </p>
        <ion-button routerLink="/inicio" expand="block">Continuar</ion-button>
        <nu-cerrar-sesion />
      } @else {
        @if (membresiaInvitada()) {
          <p class="ayuda">Entra con el correo que recibió la invitación.</p>
        }
        <form
          [formGroup]="formulario"
          (ngSubmit)="entrar()"
          novalidate
          [attr.aria-busy]="enviando()"
        >
          <ion-input
            label="Correo electrónico"
            labelPlacement="floating"
            fill="outline"
            type="email"
            inputmode="email"
            autocomplete="username"
            [spellcheck]="false"
            formControlName="correo"
            required
            maxlength="254"
            errorText="Escribe un correo válido, por ejemplo nombre@negocio.mx."
          />
          <ion-input
            label="Contraseña"
            labelPlacement="floating"
            fill="outline"
            [type]="mostrarPassword() ? 'text' : 'password'"
            autocomplete="current-password"
            formControlName="password"
            required
            maxlength="128"
            errorText="Escribe tu contraseña de al menos 10 caracteres."
          >
            <ion-button
              slot="end"
              fill="clear"
              [attr.aria-label]="mostrarPassword() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
              (click)="mostrarPassword.update((v) => !v)"
            >
              <ion-icon
                [name]="mostrarPassword() ? 'eye-off-outline' : 'eye-outline'"
                aria-hidden="true"
              />
            </ion-button>
          </ion-input>
          <div class="fila-olvide">
            <a routerLink="/acceso/olvide-password">Olvidé mi contraseña</a>
          </div>
          <ion-button type="submit" expand="block" [disabled]="enviando() || enviandoGoogle()">
            {{ enviando() ? 'Entrando…' : 'Iniciar sesión' }}
          </ion-button>
        </form>
        @if (googleAuth.disponible() && !membresiaInvitada()) {
          <div class="separador-o" role="separator" aria-label="o">
            <span>o</span>
          </div>
          <button
            type="button"
            class="boton-google"
            (click)="entrarConGoogle()"
            [disabled]="enviando() || enviandoGoogle()"
            aria-label="Continuar con Google"
          >
            <svg
              class="icono-google"
              viewBox="0 0 24 24"
              width="20"
              height="20"
              aria-hidden="true"
              focusable="false"
            >
              <path
                class="g-azul"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                class="g-verde"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                class="g-amarillo"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                class="g-rojo"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>
              {{ enviandoGoogle() ? 'Conectando con Google…' : 'Continuar con Google' }}
            </span>
          </button>
        }
        @if (error()) {
          <p class="mensaje error" role="alert">{{ error() }}</p>
        }
        @if (membresiaInvitada()) {
          <ion-button fill="clear" (click)="usarOtroNegocio()" [disabled]="enviando()">
            Entrar a otro negocio
          </ion-button>
        }
        <p class="alternativa">
          ¿Nuevo en Núcleo?
          <a routerLink="/acceso/registro">Crear cuenta y negocio</a>
        </p>
        <p class="alternativa">
          <a routerLink="/acceso/reenviar">Verificar mi correo</a>
        </p>
      }
      <nu-instalar-pwa />
    </nu-acceso-marco>
  `,
  styleUrl: './acceso.css',
})
export class LoginPage {
  private readonly sesion = inject(SessionService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  readonly membresiaInvitada = signal<string | null>(null);
  readonly acceso = inject(AccesoService);
  readonly googleAuth = inject(GoogleAuthPwaService);
  readonly enviando = signal(false);
  readonly enviandoGoogle = signal(false);
  readonly error = signal('');
  readonly mostrarPassword = signal(false);
  readonly formulario = new FormGroup({
    correo: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(loginEntradaSchema.shape.correo),
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(loginEntradaSchema.shape.password),
    }),
  });

  ionViewWillEnter(): void {
    const estado = this.location.getState();
    const resultado = idSchema.safeParse(
      estado && typeof estado === 'object' && 'membresiaInvitada' in estado
        ? estado.membresiaInvitada
        : null,
    );
    this.membresiaInvitada.set(resultado.success ? resultado.data : null);
  }

  usarOtroNegocio(): void {
    this.membresiaInvitada.set(null);
    this.location.replaceState(this.location.path(false));
    this.formulario.controls.password.reset();
    this.error.set('');
  }

  async entrar(): Promise<void> {
    if (this.enviando() || this.enviandoGoogle()) return;
    this.formulario.markAllAsTouched();
    const destino = this.membresiaInvitada();
    const entrada = loginEntradaSchema.safeParse({
      ...this.formulario.getRawValue(),
      ...(destino ? { membresia_id: destino } : {}),
    });
    if (!entrada.success) return;
    this.enviando.set(true);
    this.error.set('');
    try {
      await this.sesion.iniciar(entrada.data);
      this.membresiaInvitada.set(null);
      this.formulario.controls.password.reset();
      await this.router.navigateByUrl('/inicio', { replaceUrl: true });
    } catch (error) {
      this.error.set((await normalizarErrorApi(error)).message);
    } finally {
      this.enviando.set(false);
    }
  }

  async entrarConGoogle(): Promise<void> {
    if (this.enviando() || this.enviandoGoogle()) return;
    this.enviandoGoogle.set(true);
    this.error.set('');
    try {
      const credencial = await this.googleAuth.iniciar();
      await this.sesion.iniciarConGoogle(credencial);
      this.formulario.controls.password.reset();
      await this.router.navigateByUrl('/inicio', { replaceUrl: true });
    } catch (error) {
      this.error.set((await normalizarErrorApi(error)).message);
    } finally {
      this.enviandoGoogle.set(false);
    }
  }
}
