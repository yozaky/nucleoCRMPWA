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
import { ActivatedRoute } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { IonButton } from '@ionic/angular';
import { firstValueFrom, map, of, switchMap } from 'rxjs';
import {
  enlaceCheckoutSchema,
  estadoFacturacionSchema,
  ofertasFacturacionSchema,
  type AccionFacturacion,
  type ConfirmacionFacturacion,
  type EstadoFacturacion,
  type OfertaFacturacion,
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
import { importeOferta, SelectorOfertaComponent } from './selector-oferta.component.js';

const claveRetorno = 'nucleo:pago-suscripcion';

@Component({
  selector: 'nu-pago-suscripcion',
  imports: [IonButton, ConfirmacionFacturacionComponent, SelectorOfertaComponent],
  styles: `
    h3,
    p {
      margin: 0;
    }
    .opciones {
      display: grid;
      gap: var(--nu-space-12);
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
              ? 'Stripe confirmó el pago de ' + nombrePlan() + '.'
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
            @if (pago.oferta_id) {
              <p>Pago pendiente por {{ total(pago.monto_centavos ?? 0) }} MXN.</p>
              @if (!accion() && retorno() !== 'enviado') {
                <ion-button (click)="abrir('pagar', pago.oferta_id)"
                  >Continuar pago pendiente</ion-button
                >
              }
            } @else if (ofertas().length) {
              @if (accion()) {
                @if (elegida(); as cotizacion) {
                  <p>
                    <strong>{{ cotizacion.nombre }} {{ cotizacion.periodicidad }}</strong> ·
                    {{ total(cotizacion.monto_centavos) }} MXN, IVA incluido.
                  </p>
                }
              } @else if (retorno() !== 'enviado') {
                <nu-selector-oferta [ofertas]="ofertas()" (seleccion)="elegida.set($event)" />
                <ion-button [disabled]="!elegida()" (click)="abrir('pagar')">
                  Continuar con el plan
                </ion-button>
              }
            } @else {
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
          }
          @case ('activa') {
            <p>
              {{
                plan() === 'gratis'
                  ? 'La renovación de ' + nombrePlan() + ' está pendiente de pago.'
                  : 'La renovación automática de ' + nombrePlan() + ' está activa.'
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
                  : 'La renovación está cancelada. Conservas ' +
                    nombrePlan() +
                    ' hasta que termine el periodo pagado.'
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
        <nu-confirmacion-facturacion
          [accion]="comando()"
          [metodo]="estado()?.confirmacion ?? 'password'"
          [confirmarTexto]="seleccion === 'pagar' ? 'Continuar a Stripe' : 'Confirmar cancelación'"
          [ocupado]="ocupado()"
          (confirmar)="enviar($event)"
          (volver)="cerrar()"
        >
          @if (seleccion === 'cancelar') {
            <p>
              Después del periodo pagado el negocio volverá a Gratis. Tus registros se conservan.
            </p>
          } @else {
            <p class="ayuda">Stripe abrirá su página para capturar los datos de la tarjeta.</p>
            @if (ofertaParaPagar()) {
              <p class="ayuda">
                La suscripción se renovará automáticamente hasta que canceles la renovación.
              </p>
            }
          }
        </nu-confirmacion-facturacion>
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
  private readonly revision = signal(0);
  readonly plan = input.required<string>();
  readonly revisionTitular = input(0);
  readonly actualizarPlan = output<boolean>();
  readonly estado = signal<EstadoFacturacion | null>(null);
  readonly retorno = signal<'enviado' | null>(null);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly accion = signal<'pagar' | 'cancelar' | null>(null);
  readonly ofertas = signal<readonly OfertaFacturacion[]>([]);
  readonly elegida = signal<OfertaFacturacion | null>(null);
  readonly ofertaParaPagar = signal<string | undefined>(undefined);
  readonly nombrePlan = computed(() => this.estado()?.nombre_plan ?? 'Inicio');
  readonly comando = computed<AccionFacturacion>(() =>
    this.accion() === 'cancelar'
      ? { accion: 'cancelar_renovacion' }
      : { accion: 'autorizar', oferta_id: this.ofertaParaPagar() },
  );
  readonly total = importeOferta;

  constructor() {
    effect((limpiar) => {
      const contexto = this.acceso.sesion();
      const enLinea = this.red.enLinea();
      this.revision();
      this.revisionTitular();
      this.cerrar();
      this.ofertas.set([]);
      if (!contexto || !enLinea || Capacitor.isNativePlatform()) {
        this.estado.set({ estado: 'no_disponible' });
        this.retorno.set(null);
        this.cargando.set(false);
        return;
      }
      const identificador = contexto.perfil.membresia.id;
      this.retorno.set(this.volvioDeStripe(identificador) ? 'enviado' : null);
      this.cargando.set(true);
      this.estado.set(null);
      const consulta = this.api
        .request('GET', rutaFacturacion, estadoFacturacionSchema, {
          silenciosa: true,
          params: { confirmacion: 'correo', catalogo: true },
        })
        .pipe(
          switchMap((estado) =>
            estado.estado === 'disponible' && !estado.oferta_id
              ? this.api
                  .request('GET', rutaFacturacion + '/ofertas', ofertasFacturacionSchema, {
                    silenciosa: true,
                  })
                  .pipe(map(({ datos }) => ({ estado, datos })))
              : of({ estado, datos: [] }),
          ),
        )
        .subscribe({
          next: ({ estado, datos }) => {
            if (this.acceso.sesion() !== contexto) return;
            this.ofertas.set(datos);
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

  revisar() {
    this.error.set('');
    this.revision.update((actual) => actual + 1);
  }

  abrir(accion: 'pagar' | 'cancelar', reserva?: string) {
    const elegida = this.elegida();
    this.cerrar();
    this.elegida.set(elegida);
    this.ofertaParaPagar.set(accion === 'pagar' ? (reserva ?? elegida?.id) : undefined);
    this.accion.set(accion);
  }

  cerrar() {
    this.error.set('');
    this.accion.set(null);
    this.elegida.set(null);
    this.ofertaParaPagar.set(undefined);
  }

  async enviar(entrada: ConfirmacionFacturacion) {
    const accion = this.accion();
    const contexto = this.acceso.sesion();
    const oferta = this.ofertaParaPagar();
    if (!accion || !contexto || this.ocupado() || !this.red.enLinea()) return;
    this.error.set('');
    this.ocupado.set(true);
    try {
      const operacion = accion === 'pagar' ? 'autorizar' : 'cancelar-renovacion';
      await firstValueFrom(
        this.api
          .request('POST', `${rutaFacturacion}/${operacion}`, respuestaFacturacionVacia, {
            body: accion === 'pagar' && oferta ? { ...entrada, oferta_id: oferta } : entrada,
            silenciosa: true,
          })
          .pipe(takeUntilDestroyed(this.destruir)),
      );
      if (this.acceso.sesion() !== contexto) return;
      if (accion === 'cancelar') {
        this.cerrar();
        this.estado.set({ ...this.estado(), estado: 'termina' });
        this.actualizarPlan.emit(false);
        return;
      }
      const checkout = await firstValueFrom(
        this.api
          .request('POST', `${rutaFacturacion}/checkout`, enlaceCheckoutSchema, {
            silenciosa: true,
          })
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
