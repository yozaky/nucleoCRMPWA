import {
  afterNextRender,
  Component,
  DestroyRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IonButton, IonInput } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  confirmarFacturacionSchema,
  retoFacturacionSchema,
  type AccionFacturacion,
  type ConfirmacionFacturacion,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';

export const rutaFacturacion = '/empresa/suscripcion/pago';
export const respuestaFacturacionVacia = { parse: () => undefined };

@Component({
  selector: 'nu-confirmacion-facturacion',
  imports: [IonButton, IonInput],
  styles: `
    form {
      display: grid;
      gap: var(--nu-space-12);
      max-width: 32rem;
    }
    p {
      margin: 0;
      color: var(--nu-text-muted);
    }
    .error {
      color: var(--nu-danger);
    }
    ion-input,
    p {
      max-width: 28rem;
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--nu-space-8);
    }
    ion-button {
      margin: 0;
    }
  `,
  template: `
    <form (submit)="enviar($event)">
      <ng-content />
      @if (metodo() === 'password') {
        <ion-input
          label="Contraseña actual"
          labelPlacement="stacked"
          fill="outline"
          type="password"
          autocomplete="current-password"
          [minlength]="10"
          [maxlength]="128"
          [value]="prueba()"
          (ionInput)="prueba.set($event.detail.value ?? '')"
          [disabled]="bloqueado()"
          required
        />
      } @else if (reto()) {
        <p role="status">Enviamos el código a tu correo verificado. Vence en cinco minutos.</p>
        <ion-input
          label="Código de confirmación"
          labelPlacement="stacked"
          fill="outline"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          [maxlength]="10"
          [value]="prueba()"
          (ionInput)="prueba.set($event.detail.value ?? '')"
          [disabled]="bloqueado()"
          required
        />
      } @else {
        <p>Enviaremos un código a tu correo verificado.</p>
      }
      @if (error()) {
        <p role="alert" class="error">{{ error() }}</p>
      }
      <div class="acciones">
        @if (metodo() === 'correo' && !reto()) {
          <ion-button type="button" [disabled]="bloqueado()" (click)="solicitar()">
            Enviar código
          </ion-button>
        } @else {
          <ion-button type="submit" [disabled]="bloqueado() || !entrada()">
            {{ confirmarTexto() }}
          </ion-button>
          @if (reto()) {
            <ion-button type="button" fill="outline" [disabled]="bloqueado()" (click)="solicitar()">
              Reenviar código
            </ion-button>
          }
        }
        <ion-button type="button" fill="clear" [disabled]="bloqueado()" (click)="volver.emit()">
          Volver
        </ion-button>
      </div>
      @if (enviandoCodigo()) {
        <p role="status">Enviando código.</p>
      } @else if (ocupado()) {
        <p role="status">Procesando solicitud.</p>
      }
    </form>
  `,
})
export class ConfirmacionFacturacionComponent {
  private readonly api = inject(ApiClient);
  private readonly destruir = inject(DestroyRef);
  private readonly inyector = inject(Injector);
  private readonly campo = viewChild(IonInput);
  readonly accion = input.required<AccionFacturacion>();
  readonly metodo = input.required<'password' | 'correo'>();
  readonly confirmarTexto = input.required<string>();
  readonly ocupado = input(false);
  readonly confirmar = output<ConfirmacionFacturacion>();
  readonly volver = output<void>();
  readonly enviandoCodigo = signal(false);
  readonly prueba = signal('');
  readonly reto = signal<string | null>(null);
  readonly error = signal('');

  constructor() {
    this.enfocarCampo();
  }

  bloqueado() {
    return this.ocupado() || this.enviandoCodigo();
  }

  entrada() {
    const valor = this.prueba();
    const dato =
      this.metodo() === 'password' ? { password: valor } : { reto_id: this.reto(), codigo: valor };
    return confirmarFacturacionSchema.safeParse(dato).data;
  }

  enviar(evento: Event) {
    evento.preventDefault();
    const entrada = this.entrada();
    if (!entrada || this.bloqueado()) return;
    this.prueba.set('');
    this.confirmar.emit(entrada);
  }

  async solicitar() {
    if (this.bloqueado() || this.metodo() !== 'correo') return;
    this.error.set('');
    this.enviandoCodigo.set(true);
    try {
      const reto = await firstValueFrom(
        this.api
          .request('POST', rutaFacturacion + '/confirmacion-correo', retoFacturacionSchema, {
            body: this.accion(),
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      this.reto.set(reto.reto_id);
      this.prueba.set('');
      this.enfocarCampo();
    } catch (error) {
      this.error.set(
        error instanceof ApiError
          ? error.message
          : 'No pudimos enviar el código. Intenta de nuevo.',
      );
    } finally {
      this.enviandoCodigo.set(false);
    }
  }

  private enfocarCampo() {
    afterNextRender(() => void this.campo()?.setFocus(), { injector: this.inyector });
  }
}
