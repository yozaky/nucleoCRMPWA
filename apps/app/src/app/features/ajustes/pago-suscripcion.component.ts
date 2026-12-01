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
import {
  catchError,
  concat,
  defer,
  exhaustMap,
  filter,
  firstValueFrom,
  forkJoin,
  map,
  of,
  switchMap,
  take,
  takeWhile,
  timer,
} from 'rxjs';
import {
  cambioPlanFacturacionSchema,
  enlaceCheckoutSchema,
  enlacePortalStripeSchema,
  estadoCambioPlanSchema,
  estadoFacturacionSchema,
  ofertasFacturacionSchema,
  type AccionFacturacion,
  type CambioPlanFacturacion,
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
import {
  ahorroAnual,
  importeOferta,
  SelectorOfertaComponent,
} from './selector-oferta.component.js';

const claveRetorno = 'nucleo:pago-suscripcion';
const intervaloConsultaPagoMs = 4_000;
const consultasInicialesPago = 31;
const intervaloConsultaPagoEnEsperaMs = 30_000;
const errorConsultaPago = 'No se pudieron consultar las opciones de pago. Vuelve a intentar.';

function esPagoConfirmado(estado: EstadoFacturacion | null) {
  return estado?.estado === 'activa' || estado?.estado === 'termina';
}
type AccionPago = 'pagar' | 'cancelar' | 'cambiar' | 'tarjeta';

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
    :host ion-button[fill='outline'] {
      --background: var(--nu-surface);
    }
    .renovacion {
      display: grid;
      gap: var(--nu-space-4);
      padding: var(--nu-space-12) var(--nu-space-16);
      border: 1px solid var(--nu-border);
      border-radius: var(--nu-radius-control);
      background: var(--nu-surface-2);
    }
    .modo-prueba {
      border: var(--nu-border-width) solid var(--nu-border);
      border-radius: var(--nu-radius-control);
      padding: var(--nu-space-8) var(--nu-space-12);
      background: var(--nu-surface-2);
      color: var(--nu-text);
    }
    .ahorro-compra {
      border-inline-start: var(--nu-space-4) solid var(--nu-primary);
      padding: var(--nu-space-8) var(--nu-space-12);
      background: var(--nu-primary-soft);
      color: var(--nu-text);
      border-radius: var(--nu-radius-control);
      font-weight: var(--nu-font-semibold);
    }
    time {
      white-space: nowrap;
    }
  `,
  template: `
    <h3>{{ accion() === 'tarjeta' ? 'Actualizar tarjeta' : 'Cambio de plan' }}</h3>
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
        @if (pago.modo_prueba) {
          <p class="modo-prueba" role="status">
            Demostración. Usa una tarjeta de prueba. Sin cargos reales.
          </p>
        }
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
                  @if (ahorro(cotizacion, ofertas()); as monto) {
                    <p class="ahorro-compra">
                      Oferta anual. Ahorras {{ total(monto) }} MXN frente a 12 pagos mensuales.
                    </p>
                  }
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
            @if (cambio(); as siguiente) {
              <div class="renovacion" role="status">
                <strong>{{
                  siguiente.estado === 'programada' ? 'Cambio programado' : 'Cambio por confirmar'
                }}</strong>
                <p>
                  {{ siguiente.nombre_plan }} {{ siguiente.periodicidad }} ·
                  {{ total(siguiente.monto_centavos) }} MXN, IVA incluido.
                </p>
                <p class="ayuda">
                  Renueva el
                  <time [attr.datetime]="siguiente.efectivo_en">{{
                    fecha(siguiente.efectivo_en)
                  }}</time
                  >.
                </p>
              </div>
              @if (!accion() && siguiente.estado === 'preparada' && puedeCambiar()) {
                <ion-button (click)="abrir('cambiar', siguiente.oferta_id)"
                  >Reintentar cambio</ion-button
                >
              }
            } @else if (ofertas().length && puedeCambiar()) {
              @if (accion() === 'cambiar') {
                @if (elegida(); as oferta) {
                  <p>
                    <strong>{{ oferta.nombre }} {{ oferta.periodicidad }}</strong> ·
                    {{ total(oferta.monto_centavos) }} MXN, IVA incluido.
                  </p>
                }
              } @else if (!accion()) {
                @if (selectorAbierto()) {
                  <nu-selector-oferta [ofertas]="ofertas()" (seleccion)="elegida.set($event)" />
                  <p class="ayuda">
                    El nuevo precio comienza el {{ fecha(finPeriodo()) }} al renovar.
                  </p>
                  <ion-button [disabled]="!elegida()" (click)="abrir('cambiar')"
                    >Programar cambio</ion-button
                  >
                } @else {
                  <ion-button fill="outline" (click)="selectorAbierto.set(true)"
                    >Elegir otro plan</ion-button
                  >
                }
              }
            }
            @if (errorCambios()) {
              <p class="error" role="alert">No se pudo consultar el cambio de plan.</p>
              <ion-button fill="outline" (click)="revisar()">Volver a consultar</ion-button>
            }
            @if (!accion()) {
              @if (pago.puede_actualizar_tarjeta) {
                <ion-button fill="outline" (click)="abrir('tarjeta')"
                  >Actualizar tarjeta</ion-button
                >
              }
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
        @if (retorno() === 'enviado' && !confirmado() && !consultaAutomatica()) {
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
          [confirmarTexto]="textoConfirmacion[seleccion]"
          [ocupado]="ocupado()"
          (confirmar)="enviar($event)"
          (volver)="cerrar()"
        >
          @if (seleccion === 'cancelar') {
            <p>
              Después del periodo pagado el negocio volverá a Gratis. Tus registros se conservan.
            </p>
            @if (cambio()?.estado === 'programada') {
              <p class="ayuda">También se cancelará el cambio de plan programado.</p>
            }
          } @else if (seleccion === 'cambiar') {
            <p class="ayuda">
              Stripe cobrará el nuevo precio el {{ fecha(finPeriodo()) }} al renovar.
            </p>
          } @else if (seleccion === 'tarjeta') {
            <p class="ayuda">Actualiza la tarjeta de tus próximas renovaciones en Stripe.</p>
          } @else {
            <p class="ayuda">Stripe abrirá su página para capturar los datos de la tarjeta.</p>
            @if (elegida(); as oferta) {
              <p class="ayuda">
                El cobro se repetirá {{ oferta.periodicidad === 'anual' ? 'cada año' : 'cada mes' }}
                hasta que canceles la renovación.
              </p>
            } @else if (ofertaParaPagar()) {
              <p class="ayuda">El cobro se repetirá hasta que canceles la renovación.</p>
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
  readonly finPeriodo = input.required<string | null>();
  readonly zona = input.required<string>();
  readonly revisionTitular = input(0);
  readonly actualizarPlan = output<boolean>();
  readonly estado = signal<EstadoFacturacion | null>(null);
  readonly retorno = signal<'enviado' | null>(null);
  readonly cargando = signal(false);
  readonly consultaAutomatica = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly accion = signal<AccionPago | null>(null);
  readonly cambio = signal<CambioPlanFacturacion | null>(null);
  readonly selectorAbierto = signal(false);
  readonly errorCambios = signal(false);
  readonly ofertas = signal<readonly OfertaFacturacion[]>([]);
  readonly elegida = signal<OfertaFacturacion | null>(null);
  readonly ofertaParaPagar = signal<string | undefined>(undefined);
  readonly nombrePlan = computed(() => this.estado()?.nombre_plan ?? 'Inicio');
  readonly puedeCambiar = computed(() => Date.parse(this.finPeriodo() ?? '') > Date.now() + 60_000);
  readonly comando = computed<AccionFacturacion>(() => {
    const oferta_id = this.ofertaParaPagar();
    if (this.accion() === 'cancelar') return { accion: 'cancelar_renovacion' };
    if (this.accion() === 'tarjeta') return { accion: 'actualizar_tarjeta' };
    if (this.accion() === 'cambiar' && oferta_id) return { accion: 'programar_cambio', oferta_id };
    return { accion: 'autorizar', oferta_id };
  });
  readonly textoConfirmacion = {
    pagar: 'Continuar a Stripe',
    cancelar: 'Confirmar cancelación',
    cambiar: 'Confirmar cambio',
    tarjeta: 'Continuar a Stripe',
  };
  readonly total = importeOferta;
  readonly ahorro = ahorroAnual;

  constructor() {
    effect((limpiar) => {
      const contexto = this.acceso.sesion();
      const enLinea = this.red.enLinea();
      this.revision();
      this.revisionTitular();
      this.cerrar();
      this.ofertas.set([]);
      this.cambio.set(null);
      this.errorCambios.set(false);
      this.selectorAbierto.set(false);
      if (!contexto || !enLinea || Capacitor.isNativePlatform()) {
        this.estado.set({ estado: 'no_disponible' });
        this.retorno.set(null);
        this.cargando.set(false);
        this.consultaAutomatica.set(false);
        return;
      }
      const regreso = this.volvioDeStripe(contexto.perfil.membresia.id);
      this.retorno.set(regreso ? 'enviado' : null);
      this.consultaAutomatica.set(regreso);
      this.cargando.set(true);
      this.estado.set(null);
      const consultarEstado = () =>
        this.api.request('GET', rutaFacturacion, estadoFacturacionSchema, {
          silenciosa: true,
          params: { confirmacion: 'correo', catalogo: true, mostrar_modo: true },
        });
      const estados = regreso
        ? concat(
            timer(0, intervaloConsultaPagoMs).pipe(take(consultasInicialesPago)),
            defer(() => {
              this.consultaAutomatica.set(false);
              this.cargando.set(false);
              if (!this.estado()) this.error.set(errorConsultaPago);
              return timer(intervaloConsultaPagoEnEsperaMs, intervaloConsultaPagoEnEsperaMs);
            }),
          ).pipe(
            exhaustMap(() => consultarEstado().pipe(catchError(() => of(null)))),
            filter((estado) => estado !== null),
            takeWhile(
              (estado) => !esPagoConfirmado(estado) && estado.estado !== 'no_disponible',
              true,
            ),
          )
        : consultarEstado();
      const consulta = estados
        .pipe(
          switchMap((estado) => {
            const catalogo = () =>
              this.api.request('GET', rutaFacturacion + '/ofertas', ofertasFacturacionSchema, {
                silenciosa: true,
              });
            if (estado.estado === 'activa') {
              return forkJoin({
                catalogo: catalogo(),
                cambio: this.api.request(
                  'GET',
                  rutaFacturacion + '/cambio-programado',
                  estadoCambioPlanSchema,
                  { silenciosa: true },
                ),
              }).pipe(
                map(({ catalogo, cambio }) => ({
                  estado,
                  datos: catalogo.datos,
                  cambio: cambio.cambio,
                  errorCambios: false,
                })),
                catchError(() => of({ estado, datos: [], cambio: null, errorCambios: true })),
              );
            }
            if (estado.estado === 'disponible' && !estado.oferta_id && !regreso)
              return catalogo().pipe(
                map(({ datos }) => ({ estado, datos, cambio: null, errorCambios: false })),
              );
            return of({ estado, datos: [], cambio: null, errorCambios: false });
          }),
        )
        .subscribe({
          next: ({ estado, datos, cambio, errorCambios }) => {
            if (this.acceso.sesion() !== contexto) return;
            this.ofertas.set(datos);
            this.cambio.set(cambio);
            this.errorCambios.set(errorCambios);
            this.estado.set(estado);
            this.cargando.set(false);
            if (regreso) this.error.set('');
            if (
              regreso &&
              esPagoConfirmado(estado) &&
              contexto.suscripcion.plan.clave === 'gratis'
            ) {
              this.actualizarPlan.emit(true);
            }
          },
          error: () => {
            if (this.acceso.sesion() !== contexto) return;
            this.cargando.set(false);
            this.consultaAutomatica.set(false);
            this.error.set(errorConsultaPago);
          },
          complete: () => {
            if (this.acceso.sesion() !== contexto) return;
            this.consultaAutomatica.set(false);
          },
        });
      limpiar(() => consulta.unsubscribe());
    });
  }

  confirmado() {
    return esPagoConfirmado(this.estado());
  }

  revisar() {
    this.error.set('');
    this.revision.update((actual) => actual + 1);
  }

  abrir(accion: AccionPago, reserva?: string) {
    const elegida = this.elegida();
    this.cerrar();
    this.elegida.set(elegida);
    this.ofertaParaPagar.set(
      accion === 'pagar' || accion === 'cambiar' ? (reserva ?? elegida?.id) : undefined,
    );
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
      if (accion === 'tarjeta') {
        const portal = await firstValueFrom(
          this.api
            .request('POST', rutaFacturacion + '/portal', enlacePortalStripeSchema, {
              silenciosa: true,
              body: entrada,
            })
            .pipe(takeUntilDestroyed(this.destruir)),
        );
        if (this.acceso.sesion() === contexto) globalThis.location.assign(portal.url);
        return;
      }
      if (accion === 'cambiar') {
        if (!oferta || !this.puedeCambiar()) return;
        const preparado = await firstValueFrom(
          this.api
            .request('POST', rutaFacturacion + '/preparar-cambio', cambioPlanFacturacionSchema, {
              silenciosa: true,
              body: { ...entrada, oferta_id: oferta },
            })
            .pipe(takeUntilDestroyed(this.destruir)),
        );
        if (this.acceso.sesion() !== contexto) return;
        this.cambio.set(preparado);
        if (preparado.estado === 'preparada') {
          const programado = await firstValueFrom(
            this.api
              .request('POST', rutaFacturacion + '/programar-cambio', cambioPlanFacturacionSchema, {
                silenciosa: true,
                body: { cambio_id: preparado.id },
              })
              .pipe(takeUntilDestroyed(this.destruir)),
          );
          if (this.acceso.sesion() !== contexto) return;
          this.cambio.set(programado);
        }
        this.cerrar();
        this.selectorAbierto.set(false);
        return;
      }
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
        this.cambio.set(null);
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
      if (
        accion === 'cambiar' &&
        this.cambio() &&
        (!(error instanceof ApiError) || error.status >= 500)
      ) {
        this.cerrar();
        this.error.set('Stripe está por confirmar el cambio. Reintenta la programación.');
        return;
      }
      this.error.set(
        error instanceof ApiError
          ? error.message
          : 'No se pudo completar la solicitud. Vuelve a intentar.',
      );
    } finally {
      this.ocupado.set(false);
    }
  }

  fecha(valor: string | null) {
    return (
      valor &&
      new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: this.zona() }).format(
        new Date(valor),
      )
    );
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
