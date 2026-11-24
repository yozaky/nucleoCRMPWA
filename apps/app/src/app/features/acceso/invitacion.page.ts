import { Location } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonInput } from '@ionic/angular/ion-input';
import { firstValueFrom } from 'rxjs';
import {
  documentosRegistroRespuestaSchema,
  invitacionAceptarEntradaSchema,
  invitacionAceptarRespuestaSchema,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { AccesoMarcoComponent } from './acceso-marco.component.js';
import { validarCampo } from './formulario-acceso.js';
import { tokenDesdeFragmento } from './token-enlace.js';

type Documentos = ReturnType<typeof documentosRegistroRespuestaSchema.parse>;

@Component({
  selector: 'nu-invitacion',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonCheckbox,
    IonInput,
    AccesoMarcoComponent,
  ],
  template: `
    <nu-acceso-marco
      titulo="Aceptar invitación"
      descripcion="Únete al negocio que te invitó a Núcleo."
      ancho="amplio"
    >
      @if (mensaje()) {
        <p class="mensaje" role="status">{{ mensaje() }}</p>
      } @else if (tieneToken()) {
        <form
          [formGroup]="formulario"
          (ngSubmit)="aceptar()"
          novalidate
          [attr.aria-busy]="cargando() || enviando()"
        >
          <ion-input
            label="Tu nombre"
            labelPlacement="stacked"
            fill="outline"
            autocomplete="name"
            formControlName="nombre"
            maxlength="200"
            helperText="Escríbelo si todavía no tienes cuenta."
          />
          <ion-input
            label="Contraseña"
            labelPlacement="stacked"
            fill="outline"
            type="password"
            autocomplete="new-password"
            formControlName="password"
            required
            maxlength="128"
            helperText="Usa tu contraseña actual o elige una de al menos 10 caracteres si tu cuenta es nueva."
            errorText="Usa de 10 a 128 caracteres y evita contraseñas muy comunes."
          />
          <section aria-label="Documentos y aceptaciones">
            @if (cargando()) {
              <p role="status">Cargando documentos…</p>
            } @else if (documentos(); as d) {
              <details>
                <summary>Leer términos y encargo</summary>
                <h2>Términos de uso</h2>
                <p class="texto-documento">{{ d.terminos.contenido }}</p>
                <h2>Encargo de tratamiento de datos</h2>
                <p class="texto-documento">{{ d.encargo.contenido }}</p>
              </details>
              <ion-checkbox formControlName="acepta_terminos" labelPlacement="end"
                >Acepto los términos y el encargo de tratamiento de datos</ion-checkbox
              >
              <details>
                <summary>Leer aviso de privacidad</summary>
                <h2>Aviso simplificado</h2>
                <p class="texto-documento">{{ d.aviso_privacidad.simplificado }}</p>
                <h2>Aviso integral</h2>
                <p class="texto-documento">{{ d.aviso_privacidad.integral }}</p>
              </details>
              <ion-checkbox formControlName="acepta_aviso_privacidad" labelPlacement="end"
                >Acepto el aviso de privacidad</ion-checkbox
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
            {{ enviando() ? 'Aceptando…' : 'Aceptar invitación' }}
          </ion-button>
        </form>
      } @else if (!error()) {
        <p class="mensaje" role="status">
          Abre el enlace del correo. Si ya no funciona, pídele a quien te invitó que te envíe otro.
        </p>
      }
      @if (error()) {
        <p class="mensaje error" role="alert">{{ error() }}</p>
      }
      <nav class="enlaces" aria-label="Opciones de acceso">
        <a routerLink="/acceso" [state]="{ membresiaInvitada: membresiaInvitada() }"
          >Iniciar sesión</a
        >
        @if (tieneToken()) {
          <a routerLink="/acceso/olvide-password">Recuperar contraseña</a>
        }
      </nav>
    </nu-acceso-marco>
  `,
  styleUrls: ['./acceso.css', './registro.css'],
  styles: `
    details + ion-checkbox {
      margin-block-end: var(--nu-space-8);
    }
    summary {
      min-block-size: var(--nu-touch-min);
      padding-block: var(--nu-space-12);
      color: var(--primary, var(--nu-primary));
      font-weight: var(--nu-font-semibold);
      cursor: pointer;
    }
    summary:focus-visible {
      outline: 2px solid var(--primary, var(--nu-primary));
      outline-offset: 2px;
      border-radius: var(--nu-radius-control);
    }
  `,
})
export class InvitacionPage {
  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ruta = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly token = signal<string | null>(null);
  private revision = 0;
  readonly tieneToken = computed(() => this.token() !== null);
  readonly documentos = signal<Documentos | null>(null);
  readonly cargando = signal(false);
  readonly enviando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly membresiaInvitada = signal<string | null>(null);
  readonly formulario = new FormGroup({
    nombre: new FormControl('', { nonNullable: true }),
    password: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(invitacionAceptarEntradaSchema.shape.password),
    }),
    acepta_terminos: new FormControl(false, { nonNullable: true }),
    acepta_aviso_privacidad: new FormControl(false, { nonNullable: true }),
  });

  constructor() {
    this.ruta.fragment.pipe(takeUntilDestroyed()).subscribe((fragmento) => {
      if (!fragmento) return;
      this.limpiar();
      this.token.set(tokenDesdeFragmento(fragmento));
      this.location.replaceState(this.location.path(false));
      if (this.tieneToken()) void this.cargarDocumentos();
      else this.error.set('El enlace no es válido. Pídele a quien te invitó que te envíe otro.');
    });
  }

  ionViewDidLeave(): void {
    this.limpiar();
  }

  private limpiar(): void {
    this.revision++;
    this.token.set(null);
    this.documentos.set(null);
    this.cargando.set(false);
    this.enviando.set(false);
    this.error.set('');
    this.mensaje.set('');
    this.membresiaInvitada.set(null);
    this.formulario.reset();
  }

  async cargarDocumentos(): Promise<void> {
    if (!this.tieneToken() || this.cargando() || this.enviando()) return;
    const revision = this.revision;
    this.cargando.set(true);
    this.error.set('');
    this.formulario.controls.acepta_terminos.reset();
    this.formulario.controls.acepta_aviso_privacidad.reset();
    try {
      const documentos = await firstValueFrom(
        this.api
          .request('GET', '/auth/documentos', documentosRegistroRespuestaSchema, {
            publica: true,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (revision === this.revision) this.documentos.set(documentos);
    } catch (error) {
      const fallo = await normalizarErrorApi(error);
      if (revision === this.revision && !this.destroyRef.destroyed) this.error.set(fallo.message);
    } finally {
      if (revision === this.revision) this.cargando.set(false);
    }
  }

  async aceptar(): Promise<void> {
    const token = this.token();
    const documentos = this.documentos();
    if (this.enviando() || !token || !documentos) return;
    this.formulario.markAllAsTouched();
    const datos = this.formulario.getRawValue();
    const entrada = invitacionAceptarEntradaSchema.safeParse({
      ...datos,
      nombre: datos.nombre.trim() || undefined,
      token,
      devolver_membresia: true,
      terminos_version: documentos.terminos.version,
      aviso_privacidad_version: documentos.aviso_privacidad.version,
    });
    if (!entrada.success) {
      this.error.set(
        'Revisa tu nombre y contraseña y acepta los términos y el aviso de privacidad.',
      );
      return;
    }

    const revision = this.revision;
    this.enviando.set(true);
    this.error.set('');
    try {
      const respuesta = await firstValueFrom(
        this.api
          .request('POST', '/invitaciones/aceptar', invitacionAceptarRespuestaSchema, {
            body: entrada.data,
            publica: true,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (revision === this.revision) {
        this.token.set(null);
        this.formulario.reset();
        this.membresiaInvitada.set(respuesta.membresia_id ?? null);
        this.mensaje.set(respuesta.mensaje);
      }
    } catch (error) {
      const fallo = await normalizarErrorApi(error);
      if (revision !== this.revision || this.destroyRef.destroyed) return;
      if (fallo.code === 'VERSION_CONFLICT') this.documentos.set(null);
      this.error.set(fallo.message);
    } finally {
      if (revision === this.revision) this.enviando.set(false);
    }
  }
}
