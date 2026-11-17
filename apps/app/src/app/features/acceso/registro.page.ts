import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonInput } from '@ionic/angular/ion-input';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonModal } from '@ionic/angular/ion-modal';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { firstValueFrom } from 'rxjs';
import {
  authMensajeRespuestaSchema,
  documentosRegistroRespuestaSchema,
  registroEntradaSchema,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { AccesoMarcoComponent } from './acceso-marco.component.js';
import { validarCampo } from './formulario-acceso.js';

type Documentos = ReturnType<typeof documentosRegistroRespuestaSchema.parse>;

@Component({
  selector: 'nu-registro',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonInput,
    IonIcon,
    IonModal,
    IonTitle,
    IonToolbar,
    AccesoMarcoComponent,
  ],
  template: `
    <nu-acceso-marco
      titulo="Crear cuenta y negocio"
      descripcion="Tu cuenta administra los datos de tu negocio."
      ancho="amplio"
    >
      @if (mensaje()) {
        <p class="mensaje" role="status">{{ mensaje() }}</p>
        <p>Revisa tu bandeja de entrada y la carpeta de correo no deseado.</p>
      } @else {
        <form
          [formGroup]="formulario"
          (ngSubmit)="registrar()"
          novalidate
          [attr.aria-busy]="enviando() || cargando()"
        >
          <ion-input
            label="Tu nombre"
            labelPlacement="stacked"
            fill="outline"
            autocomplete="name"
            formControlName="nombre"
            required
            maxlength="200"
            errorText="Escribe tu nombre (máximo 200 caracteres)."
          />
          <ion-input
            label="Nombre del negocio"
            labelPlacement="stacked"
            fill="outline"
            autocomplete="organization"
            formControlName="nombre_empresa"
            required
            maxlength="200"
            errorText="Escribe el nombre del negocio (máximo 200 caracteres)."
          />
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
            [type]="mostrarPassword() ? 'text' : 'password'"
            autocomplete="new-password"
            formControlName="password"
            required
            maxlength="128"
            helperText="Usa al menos 10 caracteres. Puedes usar una frase."
            errorText="Usa de 10 a 128 caracteres y evita contraseñas muy comunes."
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
          <section aria-label="Documentos y aceptaciones">
            @if (cargando()) {
              <p role="status">Cargando documentos del registro…</p>
            } @else if (documentos()) {
              <p class="ayuda">
                Documentos en borrador. El registro está habilitado para pruebas; requieren revisión
                de un abogado.
              </p>
              <ion-checkbox
                formControlName="acepta_terminos"
                labelPlacement="end"
                [attr.aria-describedby]="
                  formulario.controls.acepta_terminos.touched &&
                  formulario.controls.acepta_terminos.invalid
                    ? 'terminos-error'
                    : null
                "
                >Acepto los términos y el encargo de tratamiento de datos</ion-checkbox
              >
              @if (
                formulario.controls.acepta_terminos.touched &&
                formulario.controls.acepta_terminos.invalid
              ) {
                <p class="error-campo" id="terminos-error" role="status">
                  Acepta los términos para crear la cuenta.
                </p>
              }
              <ion-button fill="clear" (click)="documentoAbierto.set('terminos')"
                >Leer términos y encargo</ion-button
              >
              <ion-checkbox
                formControlName="acepta_aviso_privacidad"
                labelPlacement="end"
                [attr.aria-describedby]="
                  formulario.controls.acepta_aviso_privacidad.touched &&
                  formulario.controls.acepta_aviso_privacidad.invalid
                    ? 'privacidad-error'
                    : null
                "
                >Acepto el aviso de privacidad</ion-checkbox
              >
              @if (
                formulario.controls.acepta_aviso_privacidad.touched &&
                formulario.controls.acepta_aviso_privacidad.invalid
              ) {
                <p class="error-campo" id="privacidad-error" role="status">
                  Acepta el aviso de privacidad para crear la cuenta.
                </p>
              }
              <ion-button fill="clear" (click)="documentoAbierto.set('privacidad')"
                >Leer aviso de privacidad</ion-button
              >
            } @else {
              <ion-button fill="outline" (click)="cargarDocumentos()"
                >Volver a cargar documentos</ion-button
              >
            }
          </section>
          <ion-button
            type="submit"
            expand="block"
            [disabled]="enviando() || cargando() || !documentos()"
          >
            {{ enviando() ? 'Creando cuenta…' : 'Crear cuenta' }}
          </ion-button>
        </form>
      }
      @if (error()) {
        <p class="mensaje error" role="alert">{{ error() }}</p>
      }
      <nav class="enlaces" aria-label="Opciones de acceso">
        @if (mensaje()) {
          <a routerLink="/acceso/reenviar">Solicitar otro enlace de verificación</a>
        }
        <a routerLink="/acceso">Volver al inicio de sesión</a>
      </nav>
    </nu-acceso-marco>
    <ion-modal
      [isOpen]="documentoAbierto() !== null"
      (didDismiss)="documentoAbierto.set(null)"
      aria-label="Documentos del registro"
    >
      <ng-template>
        <ion-header
          ><ion-toolbar>
            <ion-title id="documento-titulo">{{
              documentoAbierto() === 'terminos' ? 'Términos y encargo' : 'Aviso de privacidad'
            }}</ion-title>
            <ion-buttons slot="end"
              ><ion-button aria-label="Cerrar documento" (click)="documentoAbierto.set(null)"
                >Cerrar</ion-button
              ></ion-buttons
            >
          </ion-toolbar></ion-header
        >
        <ion-content>
          <article class="documento">
            @if (documentos(); as documentos) {
              @if (documentoAbierto() === 'terminos') {
                <h2>Términos de uso</h2>
                <p class="ayuda">Versión {{ documentos.terminos.version }}</p>
                <p class="texto-documento">{{ documentos.terminos.contenido }}</p>
                <h2>Encargo de tratamiento de datos</h2>
                <p class="ayuda">Versión {{ documentos.encargo.version }}</p>
                <p class="texto-documento">{{ documentos.encargo.contenido }}</p>
              } @else {
                <h2>Aviso simplificado</h2>
                <p class="ayuda">Versión {{ documentos.aviso_privacidad.version }}</p>
                <p class="texto-documento">{{ documentos.aviso_privacidad.simplificado }}</p>
                <h2>Aviso integral</h2>
                <p class="texto-documento">{{ documentos.aviso_privacidad.integral }}</p>
              }
            }
          </article>
        </ion-content>
      </ng-template>
    </ion-modal>
  `,
  styleUrls: ['./acceso.css', './registro.css'],
})
export class RegistroPage {
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly documentos = signal<Documentos | null>(null);
  readonly documentoAbierto = signal<'terminos' | 'privacidad' | null>(null);
  readonly cargando = signal(false);
  readonly enviando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly mostrarPassword = signal(false);
  readonly formulario = new FormGroup({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(registroEntradaSchema.shape.nombre),
    }),
    nombre_empresa: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(registroEntradaSchema.shape.nombre_empresa),
    }),
    correo: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(registroEntradaSchema.shape.correo),
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(registroEntradaSchema.shape.password),
    }),
    acepta_terminos: new FormControl(false, {
      nonNullable: true,
      validators: validarCampo(registroEntradaSchema.shape.acepta_terminos),
    }),
    acepta_aviso_privacidad: new FormControl(false, {
      nonNullable: true,
      validators: validarCampo(registroEntradaSchema.shape.acepta_aviso_privacidad),
    }),
  });

  constructor() {
    void this.cargarDocumentos();
  }

  async cargarDocumentos(): Promise<void> {
    if (this.cargando() || this.enviando()) return;
    this.cargando.set(true);
    this.documentos.set(null);
    this.error.set('');
    this.formulario.controls.acepta_terminos.reset(false);
    this.formulario.controls.acepta_aviso_privacidad.reset(false);
    try {
      this.documentos.set(
        await firstValueFrom(
          this.api
            .request('GET', '/auth/documentos', documentosRegistroRespuestaSchema, {
              publica: true,
              silenciosa: true,
            })
            .pipe(takeUntilDestroyed(this.destroyRef)),
        ),
      );
    } catch (error) {
      if (!this.destroyRef.destroyed) this.error.set((await normalizarErrorApi(error)).message);
    } finally {
      this.cargando.set(false);
    }
  }

  async registrar(): Promise<void> {
    if (this.enviando() || this.mensaje()) return;
    this.formulario.markAllAsTouched();
    const documentos = this.documentos();
    if (!documentos) return;
    const entrada = registroEntradaSchema.safeParse({
      ...this.formulario.getRawValue(),
      terminos_version: documentos.terminos.version,
      aviso_privacidad_version: documentos.aviso_privacidad.version,
    });
    if (!entrada.success) return;
    this.enviando.set(true);
    this.error.set('');
    try {
      const respuesta = await firstValueFrom(
        this.api
          .request('POST', '/auth/registro', authMensajeRespuestaSchema, {
            body: entrada.data,
            publica: true,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      this.formulario.reset();
      this.mensaje.set(respuesta.mensaje);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      const fallo = await normalizarErrorApi(error);
      if (fallo.code === 'VERSION_CONFLICT') {
        this.documentos.set(null);
        this.formulario.controls.acepta_terminos.reset(false);
        this.formulario.controls.acepta_aviso_privacidad.reset(false);
      }
      this.error.set(fallo.message);
    } finally {
      this.enviando.set(false);
    }
  }
}
