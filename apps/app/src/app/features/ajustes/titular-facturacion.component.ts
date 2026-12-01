import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Capacitor } from '@capacitor/core';
import { IonButton, IonSelect, IonSelectOption } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  titularFacturacionSchema,
  type AccionFacturacion,
  type ConfirmacionFacturacion,
  type TitularFacturacion,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import {
  ConfirmacionFacturacionComponent,
  respuestaFacturacionVacia,
  rutaFacturacion,
} from './confirmacion-facturacion.component.js';

type CambioTitular = Extract<AccionFacturacion, { accion: 'designar' | 'aceptar' }>;
const RUTA = rutaFacturacion + '/titular';

@Component({
  selector: 'nu-titular-facturacion',
  imports: [IonButton, IonSelect, IonSelectOption, ConfirmacionFacturacionComponent],
  styles: `
    section {
      margin-block-start: var(--nu-space-24);
      padding-block-start: var(--nu-space-16);
      border-block-start: var(--nu-border-width) solid var(--nu-border);
      display: grid;
      gap: var(--nu-space-12);
    }
    h3,
    p {
      margin: 0;
    }
    .ayuda {
      color: var(--nu-text-muted);
    }
    .error {
      color: var(--nu-danger);
    }
    ion-select {
      max-width: 28rem;
    }
    ion-button {
      justify-self: start;
      margin: 0;
    }
  `,
  template: `
    @if (visible()) {
      <section aria-labelledby="titular-facturacion">
        <h3 id="titular-facturacion">Titular de facturación</h3>
        @if (estado(); as estado) {
          @if (estado.titular; as titular) {
            <p>{{ titular.nombre }}{{ titular.id === membresia() ? ' (tú)' : '' }}</p>
          } @else if (!estado.propuesta) {
            <p>El negocio necesita designar un titular para gestionar sus pagos.</p>
          }
          @if (estado.propuesta; as propuesta) {
            <p class="ayuda">
              @if (propuesta.puede_aceptar) {
                Te propusieron como titular.
              } @else {
                En espera de que {{ propuesta.receptor.nombre }} acepte.
              }
              La propuesta vence el {{ fecha(propuesta.vence_en) }}.
            </p>
            @if (estado.conciliar_checkout) {
              <p class="ayuda">El pago pendiente debe conciliarse antes de aceptar.</p>
            }
          }
          @if (cambio(); as operacion) {
            @if (estado.confirmacion; as metodo) {
              <nu-confirmacion-facturacion
                [accion]="operacion"
                [metodo]="metodo"
                [confirmarTexto]="textoAccion(operacion)"
                [ocupado]="ocupado()"
                (confirmar)="confirmar($event)"
                (volver)="cerrar()"
              >
                <p class="ayuda">{{ ayudaAccion(operacion) }}</p>
              </nu-confirmacion-facturacion>
            }
          } @else if (estado.confirmacion) {
            @if (estado.propuesta; as propuesta) {
              @if (propuesta.puede_aceptar && !estado.conciliar_checkout) {
                <ion-button
                  fill="outline"
                  (click)="cambio.set({ accion: 'aceptar', propuesta_id: propuesta.id })"
                >
                  Aceptar titularidad
                </ion-button>
              } @else if (estado.puede_designar) {
                <ion-button fill="outline" (click)="designar(membresia())">
                  {{ estado.titular ? 'Cancelar propuesta' : 'Designarme' }}
                </ion-button>
              }
            } @else if (estado.puede_designar && candidatos().length) {
              <ion-select
                label="Elegir titular"
                labelPlacement="stacked"
                fill="outline"
                interface="popover"
                placeholder="Seleccionar dueño"
                [value]="candidato()"
                (ionChange)="seleccionar($event.detail.value)"
              >
                @for (persona of candidatos(); track persona.id) {
                  <ion-select-option [value]="persona.id">
                    {{ persona.nombre }}{{ persona.id === membresia() ? ' (tú)' : '' }}
                  </ion-select-option>
                }
              </ion-select>
              <ion-button fill="outline" [disabled]="!candidato()" (click)="designar(candidato())">
                {{ candidato() === membresia() ? 'Designarme' : 'Proponer titular' }}
              </ion-button>
            }
          }
        } @else if (!error()) {
          <p class="ayuda" role="status">Consultando titularidad.</p>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
          @if (!estado()) {
            <ion-button fill="outline" (click)="consultar()">Volver a consultar</ion-button>
          }
        }
        @if (aviso()) {
          <p role="status">{{ aviso() }}</p>
        }
      </section>
    }
  `,
})
export class TitularFacturacionComponent {
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly destruir = inject(DestroyRef);
  private readonly revision = signal(0);
  readonly revisionPago = input(0);
  readonly cambioConfirmado = output<void>();
  readonly estado = signal<TitularFacturacion | null>(null);
  readonly candidato = signal('');
  readonly cambio = signal<CambioTitular | null>(null);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly ocupado = signal(false);
  readonly membresia = computed(() => this.acceso.sesion()?.perfil.membresia.id ?? '');
  readonly visible = computed(
    () =>
      this.acceso.sesion()?.perfil.membresia.rol === 'dueno' &&
      this.red.enLinea() &&
      !Capacitor.isNativePlatform(),
  );
  readonly candidatos = computed(() => {
    const estado = this.estado();
    return estado?.candidatos.filter((persona) => persona.id !== estado.titular?.id) ?? [];
  });

  constructor() {
    let membresiaAnterior = '';
    effect((limpiar) => {
      const contexto = this.acceso.sesion();
      this.revision();
      this.revisionPago();
      const membresia = this.membresia();
      if (membresia !== membresiaAnterior) this.aviso.set('');
      membresiaAnterior = membresia;
      this.estado.set(null);
      this.candidato.set('');
      this.cambio.set(null);
      this.error.set('');
      if (!contexto || !this.visible()) {
        this.aviso.set('');
        return;
      }
      const estado = this.api
        .request('GET', RUTA, titularFacturacionSchema, { silenciosa: true })
        .subscribe({
          next: (datos) => this.estado.set(datos),
          error: () => this.error.set('No se pudo consultar la titularidad. Vuelve a intentar.'),
        });
      limpiar(() => estado.unsubscribe());
    });
  }

  seleccionar(valor: unknown) {
    if (typeof valor === 'string' && this.candidatos().some(({ id }) => id === valor))
      this.candidato.set(valor);
  }

  designar(id: string) {
    if (!id) return;
    this.error.set('');
    this.aviso.set('');
    this.cambio.set({ accion: 'designar', titular_id: id });
  }

  textoAccion(operacion: CambioTitular) {
    if (operacion.accion === 'aceptar') return 'Confirmar aceptación';
    if (operacion.titular_id !== this.membresia()) return 'Confirmar propuesta';
    const estado = this.estado();
    return estado?.propuesta && estado.titular
      ? 'Confirmar cancelación de propuesta'
      : 'Confirmar designación';
  }

  ayudaAccion(operacion: CambioTitular) {
    if (operacion.accion === 'aceptar')
      return 'Podrás gestionar los pagos del negocio. La cobertura actual conserva su fecha.';
    if (operacion.titular_id === this.membresia())
      return this.estado()?.propuesta
        ? 'La propuesta actual se cerrará y tú quedarás como titular.'
        : 'Podrás gestionar los pagos del negocio.';
    const nombre = this.candidatos().find(({ id }) => id === operacion.titular_id)?.nombre;
    return `${nombre ?? 'La persona elegida'} deberá aceptar desde su cuenta.`;
  }

  consultar() {
    this.revision.update((actual) => actual + 1);
  }

  cerrar() {
    this.cambio.set(null);
    this.error.set('');
  }

  async confirmar(entrada: ConfirmacionFacturacion) {
    const contexto = this.acceso.sesion();
    const cambio = this.cambio();
    if (!contexto || !cambio || !this.visible() || this.ocupado()) return;
    const destino =
      cambio.accion === 'designar'
        ? { titular_id: cambio.titular_id }
        : { propuesta_id: cambio.propuesta_id };
    this.error.set('');
    this.ocupado.set(true);
    try {
      await firstValueFrom(
        this.api
          .request('POST', RUTA + '/' + cambio.accion, respuestaFacturacionVacia, {
            body: { ...destino, ...entrada },
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      if (this.acceso.sesion() !== contexto) return;
      this.aviso.set(
        cambio.accion === 'designar' && cambio.titular_id !== this.membresia()
          ? 'Se guardó la propuesta de titularidad.'
          : 'Se actualizó la titularidad de facturación.',
      );
      this.consultar();
      this.cambioConfirmado.emit();
    } catch (error) {
      if (this.acceso.sesion() !== contexto) return;
      this.error.set(
        error instanceof ApiError
          ? error.message
          : 'No se pudo guardar la solicitud. Vuelve a intentar.',
      );
    } finally {
      this.ocupado.set(false);
    }
  }

  fecha(iso: string) {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
      hourCycle: 'h23',
      timeZone: this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'UTC',
    }).format(new Date(iso));
  }
}
