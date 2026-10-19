import { Component, effect, input, output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { IonButton, IonInput, IonSelect, IonSelectOption, IonTextarea } from '@ionic/angular';
import { direccionCrearEntradaSchema, type DireccionCrearEntrada } from 'shared';
import type { DireccionLista } from '../../data/direcciones-etiquetas-cliente.js';
import { validarCampo } from '../acceso/formulario-acceso.js';
function opcional(esquema: { safeParse(v: unknown): { success: boolean } }) {
  return validarCampo({
    safeParse: (v) => esquema.safeParse(typeof v === 'string' ? v.trim() || null : v),
  });
}
@Component({
  selector: 'nu-direccion-formulario',
  imports: [ReactiveFormsModule, IonButton, IonInput, IonSelect, IonSelectOption, IonTextarea],
  template: `
    <form [formGroup]="formulario" (ngSubmit)="enviar()" novalidate [attr.aria-busy]="guardando()">
      <h3>{{ inicial() ? 'Editar dirección' : 'Nueva dirección' }}</h3>
      <div class="campos">
        <ion-select
          label="Tipo de dirección"
          labelPlacement="stacked"
          fill="outline"
          interface="popover"
          formControlName="tipo"
          ><ion-select-option value="entrega">Entrega</ion-select-option
          ><ion-select-option value="fiscal">Fiscal</ion-select-option></ion-select
        >
        <ion-input
          label="Calle"
          labelPlacement="stacked"
          fill="outline"
          formControlName="calle"
          required
          maxlength="200"
          autocomplete="address-line1"
          errorText="Escribe la calle, de hasta 200 caracteres."
        />
        @for (campo of campos; track campo.clave) {
          <ion-input
            [label]="campo.etiqueta"
            labelPlacement="stacked"
            fill="outline"
            [formControlName]="campo.clave"
            [maxlength]="campo.maximo"
            [autocomplete]="campo.autocomplete"
            [inputmode]="campo.clave === 'cp' ? 'numeric' : 'text'"
            [errorText]="
              campo.clave === 'cp'
                ? 'Escribe cinco dígitos o deja el campo vacío.'
                : 'Revisa la longitud del dato o deja el campo vacío.'
            "
          />
        }
        <ion-textarea
          class="ancho"
          label="Referencias (opcional)"
          labelPlacement="stacked"
          fill="outline"
          formControlName="referencias"
          maxlength="10000"
          [rows]="3"
          errorText="Escribe hasta 10,000 caracteres."
        />
      </div>
      @if (enviado && formulario.invalid) {
        <p class="error" role="alert">Revisa los campos marcados antes de guardar.</p>
      }
      <div class="acciones">
        <ion-button type="submit" [disabled]="guardando()">{{
          guardando() ? 'Guardando…' : 'Guardar dirección'
        }}</ion-button
        ><ion-button fill="clear" [disabled]="guardando()" (click)="cancelar.emit()"
          >Cancelar dirección</ion-button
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
    ion-input,
    ion-select,
    ion-textarea {
      min-height: var(--nu-space-48);
      min-width: 0;
      --highlight-color-valid: var(--nu-primary);
    }
    .acciones {
      display: flex;
      gap: var(--nu-space-12);
      flex-wrap: wrap;
      margin-top: var(--nu-space-24);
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
      .ancho {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class DireccionFormularioComponent {
  readonly inicial = input<DireccionLista | null>(null);
  readonly guardando = input(false);
  readonly guardar = output<DireccionCrearEntrada>();
  readonly cancelar = output<void>();
  enviado = false;
  readonly campos = [
    {
      clave: 'num_exterior',
      etiqueta: 'Número exterior (opcional)',
      maximo: 40,
      autocomplete: 'off',
    },
    {
      clave: 'num_interior',
      etiqueta: 'Número interior (opcional)',
      maximo: 40,
      autocomplete: 'off',
    },
    {
      clave: 'colonia',
      etiqueta: 'Colonia (opcional)',
      maximo: 200,
      autocomplete: 'address-level3',
    },
    {
      clave: 'municipio',
      etiqueta: 'Municipio o alcaldía (opcional)',
      maximo: 200,
      autocomplete: 'address-level2',
    },
    { clave: 'estado', etiqueta: 'Estado (opcional)', maximo: 200, autocomplete: 'address-level1' },
    { clave: 'cp', etiqueta: 'Código postal (opcional)', maximo: 5, autocomplete: 'postal-code' },
  ] as const;
  readonly formulario = new FormGroup({
    tipo: new FormControl<'entrega' | 'fiscal'>('entrega', { nonNullable: true }),
    calle: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(direccionCrearEntradaSchema.shape.calle),
    }),
    num_exterior: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.num_exterior),
    }),
    num_interior: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.num_interior),
    }),
    colonia: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.colonia),
    }),
    municipio: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.municipio),
    }),
    estado: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.estado),
    }),
    cp: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.cp),
    }),
    referencias: new FormControl('', {
      nonNullable: true,
      validators: opcional(direccionCrearEntradaSchema.shape.referencias),
    }),
  });
  constructor() {
    effect(() => {
      const d = this.inicial()?.datos;
      this.formulario.reset({
        tipo: d?.tipo ?? 'entrega',
        calle: d?.calle ?? '',
        num_exterior: d?.num_exterior ?? '',
        num_interior: d?.num_interior ?? '',
        colonia: d?.colonia ?? '',
        municipio: d?.municipio ?? '',
        estado: d?.estado ?? '',
        cp: d?.cp ?? '',
        referencias: d?.referencias ?? '',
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
    const entrada = direccionCrearEntradaSchema.safeParse({
      ...v,
      ...Object.fromEntries(this.campos.map((c) => [c.clave, v[c.clave].trim() || null])),
      referencias: v.referencias.trim() || null,
    });
    if (entrada.success && this.formulario.valid) this.guardar.emit(entrada.data);
  }
}
