import { Component, effect, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { IonButton, IonInput, IonToggle } from '@ionic/angular';
import { contactoCrearEntradaSchema, type ContactoCrearEntrada } from 'shared';
import type { ContactoLista } from '../../data/contactos-cliente.js';
import { validarCampo } from '../acceso/formulario-acceso.js';

function opcional(esquema: { safeParse(v: unknown): { success: boolean } }) {
  return validarCampo({
    safeParse: (v) => esquema.safeParse(typeof v === 'string' ? v.trim() || null : v),
  });
}
@Component({
  selector: 'nu-contacto-formulario',
  imports: [ReactiveFormsModule, IonButton, IonInput, IonToggle],
  template: `
    <form [formGroup]="formulario" (ngSubmit)="enviar()" novalidate [attr.aria-busy]="guardando()">
      <h3>{{ inicial() ? 'Editar contacto' : 'Nuevo contacto' }}</h3>
      <div class="campos">
        <ion-input
          label="Nombre del contacto"
          labelPlacement="stacked"
          fill="outline"
          formControlName="nombre"
          required
          maxlength="200"
          autocomplete="name"
          errorText="Escribe el nombre del contacto."
        />
        <ion-input
          label="Puesto (opcional)"
          labelPlacement="stacked"
          fill="outline"
          formControlName="puesto"
          maxlength="200"
          autocomplete="organization-title"
          errorText="Escribe hasta 200 caracteres."
        />
        <ion-input
          label="Correo del contacto (opcional)"
          labelPlacement="stacked"
          fill="outline"
          formControlName="correo"
          type="email"
          inputmode="email"
          autocomplete="email"
          maxlength="254"
          errorText="Escribe un correo válido o deja el campo vacío."
        />
        <ion-input
          label="Teléfono del contacto (opcional)"
          labelPlacement="stacked"
          fill="outline"
          formControlName="telefono"
          type="tel"
          inputmode="tel"
          autocomplete="tel"
          maxlength="30"
          helperText="México: 10 dígitos. Otro país: + y clave."
          errorText="Revisa los dígitos y la clave de país."
        />
        <ion-input
          label="WhatsApp del contacto (opcional)"
          labelPlacement="stacked"
          fill="outline"
          formControlName="whatsapp"
          type="tel"
          inputmode="tel"
          autocomplete="off"
          maxlength="30"
          errorText="Revisa los dígitos y la clave de país."
        />
      </div>
      <ion-toggle formControlName="es_principal" labelPlacement="end"
        >Contacto principal</ion-toggle
      >
      @if (error()) {
        <p class="error" role="alert">Revisa los campos marcados antes de guardar.</p>
      }
      <div class="acciones">
        <ion-button type="submit" [disabled]="guardando()">{{
          guardando() ? 'Guardando…' : 'Guardar contacto'
        }}</ion-button
        ><ion-button fill="clear" [disabled]="guardando()" (click)="cancelar.emit()"
          >Cancelar contacto</ion-button
        >
      </div>
    </form>
  `,
  styles: `
    h3 {
      font-size: var(--nu-font-18);
      font-weight: var(--nu-font-semibold);
      margin: 0 0 var(--nu-space-16);
    }
    .campos {
      display: grid;
      gap: var(--nu-space-16);
    }
    ion-input {
      min-height: var(--nu-space-48);
      min-width: 0;
      --highlight-color-valid: var(--nu-primary);
    }
    ion-toggle {
      display: block;
      margin-block: var(--nu-space-24);
      min-height: var(--nu-touch-min);
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-12);
    }
    ion-button {
      margin: 0;
      min-height: var(--nu-touch-min);
      --box-shadow: none;
    }
    .error {
      color: var(--nu-danger);
    }
    @media (min-width: 768px) {
      .campos {
        grid-template-columns: 1fr 1fr;
      }
    }
  `,
})
export class ContactoFormularioComponent {
  readonly inicial = input<ContactoLista | null>(null);
  readonly guardando = input(false);
  readonly guardar = output<ContactoCrearEntrada>();
  readonly cancelar = output<void>();
  error = () => this.enviado && this.formulario.invalid;
  private enviado = false;
  readonly formulario = new FormGroup({
    nombre: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(contactoCrearEntradaSchema.shape.nombre),
    }),
    puesto: new FormControl('', {
      nonNullable: true,
      validators: opcional(contactoCrearEntradaSchema.shape.puesto),
    }),
    correo: new FormControl('', {
      nonNullable: true,
      validators: opcional(contactoCrearEntradaSchema.shape.correo),
    }),
    telefono: new FormControl('', {
      nonNullable: true,
      validators: opcional(contactoCrearEntradaSchema.shape.telefono),
    }),
    whatsapp: new FormControl('', {
      nonNullable: true,
      validators: opcional(contactoCrearEntradaSchema.shape.whatsapp),
    }),
    es_principal: new FormControl(false, { nonNullable: true }),
  });
  constructor() {
    effect(() => {
      const c = this.inicial()?.datos;
      this.formulario.reset({
        nombre: c?.nombre ?? '',
        puesto: c?.puesto ?? '',
        correo: c?.correo ?? '',
        telefono: c?.telefono ?? '',
        whatsapp: c?.whatsapp ?? '',
        es_principal: c?.es_principal ?? false,
      });
      this.enviado = false;
    });
    effect(() => {
      if (this.guardando()) this.formulario.disable({ emitEvent: false });
      else this.formulario.enable({ emitEvent: false });
    });
  }
  enviar() {
    if (this.guardando()) return;
    this.enviado = true;
    this.formulario.markAllAsTouched();
    const v = this.formulario.getRawValue();
    const texto = (c: string) => c.trim() || null;
    const entrada = contactoCrearEntradaSchema.safeParse({
      nombre: v.nombre,
      puesto: texto(v.puesto),
      correo: texto(v.correo),
      telefono: texto(v.telefono),
      whatsapp: texto(v.whatsapp),
      es_principal: v.es_principal,
    });
    if (entrada.success && this.formulario.valid) this.guardar.emit(entrada.data);
  }
}
