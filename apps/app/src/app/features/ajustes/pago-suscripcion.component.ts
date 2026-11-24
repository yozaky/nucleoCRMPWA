import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { IonButton, IonInput } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  enlaceCheckoutSchema,
  estadoFacturacionSchema,
  formatearImporte,
  type EstadoFacturacion,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';

const rutaPago = '/empresa/suscripcion/pago';
const claveRetorno = 'nucleo:pago-suscripcion';
const sinContenido = { parse: () => undefined };

@Component({
  selector: 'nu-pago-suscripcion',
  imports: [IonButton, IonInput],
  styles: `
    h3,
    p {
      margin: 0;
    }
    .opciones,
    form {
      display: grid;
      gap: var(--nu-space-12);
    }
    form {
      max-width: 28rem;
    }
    .ayuda {
      color: var(--nu-text-muted);
    }
    .error {
      color: var(--nu-danger);
    }
    ion-button {
      justify-self: start;
      margin-inline: 0;
    }
  `,
  template: `
    <h3>Cambio de plan</h3>
    <div class="opciones">
      @if (retorno() === 'enviado') {
        <p class="ayuda" role="status">
          {{
            confirmado()
              ? 'Stripe confirmó el pago de Inicio.'
              : 'Esperamos la confirmación del pago de Stripe.'
          }}
        </p>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (estado(); as pago) {
        @switch (pago.estado) {
          @case ('disponible') {
            <p>
              <strong>Inicio mensual</strong> · {{ total(pago.monto_centavos ?? 0) }} MXN al mes
            </p>
            <p class="ayuda">
              Pago de prueba con tarjeta. Se renovará cada mes hasta que canceles la renovación.
            </p>
            @if (!accion() && retorno() !== 'enviado') {
              <ion-button (click)="abrir('pagar')">Probar pago de Inicio</ion-button>
            }
          }
          @case ('activa') {
            <p>
              {{
                plan() === 'gratis'
                  ? 'La renovación de Inicio está pendiente de pago.'
                  : 'La renovación automática de Inicio está activa.'
              }}
            </p>
            @if (!accion()) {
              <ion-button fill="outline" (click)="abrir('cancelar')"
                >Cancelar renovación</ion-button
              >
            }
          }
          @case ('termina') {
            <p>
              {{
                plan() === 'gratis'
                  ? 'La renovación está cancelada y terminó el periodo pagado.'
                  : 'La renovación está cancelada. Conservas Inicio hasta que termine el periodo pagado.'
              }}
            </p>
          }
          @case ('por_confirmar') {
            <p>
              El pago está pendiente de conciliación. Si ya lo realizaste, solicita una revisión a
              Núcleo.
            </p>
          }
          @default {
            <p>Solicita el cambio a la administración de Núcleo.</p>
            <p class="ayuda">Si eliges un plan con límites menores, conservas tus registros.</p>
          }
        }
        @if (retorno() === 'enviado' && !confirmado()) {
          <ion-button fill="outline" [disabled]="cargando()" (click)="revisar()"
            >Consultar pago</ion-button
          >
        }
      } @else if (cargando()) {
        <p class="ayuda" role="status">Consultando opciones de pago.</p>
      } @else if (error()) {
        <ion-button fill="outline" (click)="revisar()">Volver a consultar</ion-button>
      }
      @if (accion(); as seleccion) {
        <form (submit)="enviar($event)">
          @if (seleccion === 'cancelar') {
            <p>
              Después del periodo pagado el negocio volverá a Gratis. Tus registros se conservan.
            </p>
          } @else {
            <p class="ayuda">Stripe abrirá su página para capturar los datos de la tarjeta.</p>
          }
          <ion-input
            label="Contraseña actual"
            labelPlacement="stacked"
            fill="outline"
            type="password"
            autocomplete="current-password"
            [minlength]="10"
            [maxlength]="128"
            [value]="password()"
            (ionInput)="password.set($event.detail.value ?? '')"
            [disabled]="ocupado()"
            required
          />
          <ion-button type="submit" [disabled]="ocupado() || password().length < 10">
            {{ seleccion === 'pagar' ? 'Continuar a Stripe' : 'Confirmar cancelación' }}
          </ion-button>
          <ion-button type="button" fill="clear" [disabled]="ocupado()" (click)="cerrar()">
            Volver
          </ion-button>
          @if (ocupado()) {
            <p class="ayuda" role="status">Procesando solicitud.</p>
          }
        </form>
      }
    </div>
  `,
})
export class PagoSuscripcionComponent {
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly destruir = inject(DestroyRef);
  private readonly inyector = inject(Injector);
  private readonly campoPassword = viewChild(IonInput);
  private readonly revision = signal(0);
  readonly plan = input.required<string>();
  readonly actualizarPlan = output<boolean>();
  readonly estado = signal<EstadoFacturacion | null>(null);
  readonly retorno = signal<'enviado' | null>(null);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly accion = signal<'pagar' | 'cancelar' | null>(null);
  readonly password = signal('');

  constructor() {
    effect((limpiar) => {
      const contexto = this.acceso.sesion();
      const enLinea = this.red.enLinea();
      this.revision();
      if (!contexto || !enLinea || Capacitor.isNativePlatform()) {
        this.estado.set({ estado: 'no_disponible' });
        this.retorno.set(null);
        this.cerrar();
        return;
      }
      const identificador = contexto.perfil.membresia.id;
      this.retorno.set(this.volvioDeStripe(identificador) ? 'enviado' : null);
      this.cargando.set(true);
      const consulta = this.api
        .request('GET', rutaPago, estadoFacturacionSchema, { silenciosa: true })
        .subscribe({
          next: (estado) => {
            if (this.acceso.sesion() !== contexto) return;
            this.estado.set(estado);
            this.cargando.set(false);
            if (this.retorno() && this.confirmado() && this.plan() === 'gratis') {
              this.actualizarPlan.emit(true);
            }
          },
          error: () => {
            if (this.acceso.sesion() !== contexto) return;
            this.cargando.set(false);
            this.error.set('No se pudieron consultar las opciones de pago. Vuelve a intentar.');
          },
        });
      limpiar(() => consulta.unsubscribe());
    });
  }

  confirmado() {
    const estado = this.estado()?.estado;
    return estado === 'activa' || estado === 'termina';
  }

  total(centavos: number) {
    const importe = `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, '0')}`;
    return formatearImporte(importe);
  }

  revisar() {
    this.error.set('');
    this.revision.update((actual) => actual + 1);
  }

  abrir(accion: 'pagar' | 'cancelar') {
    this.cerrar();
    this.accion.set(accion);
    afterNextRender(() => void this.campoPassword()?.setFocus(), { injector: this.inyector });
  }

  cerrar() {
    this.password.set('');
    this.error.set('');
    this.accion.set(null);
  }

  async enviar(evento: Event) {
    evento.preventDefault();
    const accion = this.accion();
    const contexto = this.acceso.sesion();
    const password = this.password();
    if (!accion || !contexto || password.length < 10 || this.ocupado() || !this.red.enLinea())
      return;
    this.password.set('');
    this.error.set('');
    this.ocupado.set(true);
    try {
      const operacion = accion === 'pagar' ? 'autorizar' : 'cancelar-renovacion';
      await firstValueFrom(
        this.api
          .request('POST', `${rutaPago}/${operacion}`, sinContenido, {
            body: { password },
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      if (this.acceso.sesion() !== contexto) return;
      if (accion === 'cancelar') {
        this.cerrar();
        this.estado.set({ estado: 'termina' });
        this.actualizarPlan.emit(false);
        return;
      }
      const checkout = await firstValueFrom(
        this.api
          .request('POST', `${rutaPago}/checkout`, enlaceCheckoutSchema, { silenciosa: true })
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      if (this.acceso.sesion() !== contexto) return;
      try {
        globalThis.sessionStorage.setItem(
          claveRetorno,
          `${contexto.perfil.membresia.id}:${Date.now()}`,
        );
      } catch {
        // La vuelta puede consultar el plan aunque el navegador limite el almacenamiento.
      }
      globalThis.location.assign(checkout.url);
    } catch (error) {
      if (this.acceso.sesion() !== contexto) return;
      this.error.set(
        error instanceof ApiError
          ? error.message
          : 'No se pudo completar la solicitud. Vuelve a intentar.',
      );
    } finally {
      this.ocupado.set(false);
    }
  }

  private volvioDeStripe(membresia: string) {
    if (this.ruta.snapshot.queryParamMap.get('pago') !== 'enviado') return false;
    try {
      const [titular, hora] = (globalThis.sessionStorage.getItem(claveRetorno) ?? '').split(':');
      const transcurrido = Date.now() - Number(hora);
      return titular === membresia && transcurrido >= 0 && transcurrido < 2 * 60 * 60_000;
    } catch {
      return false;
    }
  }
}
