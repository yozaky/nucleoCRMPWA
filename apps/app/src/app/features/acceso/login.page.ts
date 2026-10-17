import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonInput } from '@ionic/angular';
import { loginEntradaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { normalizarErrorApi } from '../../core/api-error.js';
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
      @if (acceso.sesion(); as datos) {
        <p class="mensaje" role="status">
          Sesión activa en {{ datos.perfil.empresa.nombre_comercial }}.
        </p>
        <ion-button routerLink="/inicio" expand="block">Continuar</ion-button>
        <nu-cerrar-sesion />
      } @else {
        <form
          [formGroup]="formulario"
          (ngSubmit)="entrar()"
          novalidate
          [attr.aria-busy]="enviando()"
        >
          <ion-input
            label="Correo electrónico"
            labelPlacement="stacked"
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
            labelPlacement="stacked"
            fill="outline"
            type="password"
            autocomplete="current-password"
            formControlName="password"
            required
            maxlength="128"
            errorText="Escribe tu contraseña de al menos 10 caracteres."
          />
          <ion-button type="submit" expand="block" [disabled]="enviando()">
            {{ enviando() ? 'Entrando…' : 'Iniciar sesión' }}
          </ion-button>
        </form>
        @if (error()) {
          <p class="mensaje error" role="alert">{{ error() }}</p>
        }
        <nav class="enlaces" aria-label="Opciones de acceso">
          <a routerLink="/acceso/olvide-password">Olvidé mi contraseña</a>
          <a routerLink="/acceso/reenviar">Verificar mi correo</a>
          <a routerLink="/acceso/registro">Crear cuenta y negocio</a>
        </nav>
      }
      <nu-instalar-pwa />
    </nu-acceso-marco>
  `,
  styleUrl: './acceso.css',
})
export class LoginPage {
  private readonly sesion = inject(SessionService);
  private readonly router = inject(Router);
  readonly acceso = inject(AccesoService);
  readonly enviando = signal(false);
  readonly error = signal('');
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

  async entrar(): Promise<void> {
    if (this.enviando()) return;
    this.formulario.markAllAsTouched();
    const entrada = loginEntradaSchema.safeParse(this.formulario.getRawValue());
    if (!entrada.success) return;
    this.enviando.set(true);
    this.error.set('');
    try {
      await this.sesion.iniciar(entrada.data);
      this.formulario.controls.password.reset();
      await this.router.navigateByUrl('/inicio', { replaceUrl: true });
    } catch (error) {
      this.error.set((await normalizarErrorApi(error)).message);
    } finally {
      this.enviando.set(false);
    }
  }
}
