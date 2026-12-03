import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  calcularAplicacionPago,
  sugerirAplicacionesPago,
  pagoRegistrarEntradaSchema,
  monedaNegocioSchema,
  pagoDetalleSchema,
  clientesCobranzaListaSchema,
  metodosPagoListaSchema,
  estadoCuentaRespuestaSchema,
  formatearImporte,
  crearId,
  zonaHorariaSchema,
  type ClienteCobranza,
  type PagoRegistrarEntrada,
} from 'shared';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { SyncService } from '../../core/sync.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { IntencionPago, type IntentoPago } from '../../data/intencion-pago.js';
import type { DatosSesion, AmbitoDatosSesion } from '../../data/datos-sesion.js';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import { ComprobanteCargaComponent } from './comprobante-carga.component.js';
import { permiteCobrarLocal } from './acceso-cobro-local.js';
import { ReferenciasCobroLocal, type NotaCapturaPago } from '../../data/referencias-cobro-local.js';
import { RepositorioPagos } from '../../data/repositorio-pagos.js';
import { FORMULARIO_MODAL } from '../../shared/modal-formulario.service.js';
@Component({
  selector: 'nu-pago-formulario',
  imports: [
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonSelect,
    IonSelectOption,
    ComprobanteCargaComponent,
    CampoComponent,
    ControlCampoDirective,
  ],
  styleUrl: './cobranza.css',
  template: ` @if (modalCtx) {
      <header class="nu-modal-cabecera">
        <div class="nu-modal-titulo-bloque">
          <span class="nu-modal-icono nu-modal-icono-exito" aria-hidden="true">
            <ion-icon name="wallet-outline" />
          </span>
          <div>
            <h1 class="nu-modal-titulo">{{ textos.registrar }}</h1>
            <p class="nu-modal-subtitulo">Captura el abono y aplícalo a notas pendientes.</p>
          </div>
        </div>
        <button
          type="button"
          class="nu-modal-cerrar"
          aria-label="Cerrar"
          [disabled]="ocupado() || subiendoComprobante()"
          (click)="modalCtx.cerrar()"
        >
          <ion-icon name="close-outline" aria-hidden="true" />
        </button>
      </header>
    }
    <ion-content
      ><main class="nu-campos-tonales" [class.en-modal]="modoModal()">
        @if (!modoModal()) {
          <a class="volver" routerLink="/cobranza/pagos">
            <ion-icon name="chevron-back-outline" aria-hidden="true" />
            <span>{{ textos.volver }}</span>
          </a>
          <h1>{{ textos.registrar }}</h1>
        }
        <p class="ayuda">El recibo se asignará al confirmar el cobro en el servidor.</p>
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        @if (intento()) {
          <p role="status">
            Hay un intento por comprobar. Al reintentar se comprobará el mismo cobro.
          </p>
        }
        @if (!listo()) {
          <p role="status">Preparando captura de cobro.</p>
        }
        <div class="bloque-paso">
          <p class="paso-titulo">1 · Cliente</p>
          <div class="filtros">
            <ion-input
              label="Buscar cliente para cobrar"
              labelPlacement="stacked"
              fill="outline"
              type="search"
              [debounce]="300"
              [value]="busqueda()"
              [disabled]="bloqueado()"
              (ionInput)="busqueda.set($event.detail.value ?? '')"
            /><nu-campo nombre="Cliente del cobro" [obligatorio]="true">
              <ion-select
                nuControl
                label="Cliente del cobro"
                labelPlacement="stacked"
                fill="outline"
                [value]="clienteId()"
                [disabled]="bloqueado()"
                (ionChange)="cambiarCliente($event.detail.value)"
              >
                @if (clienteId() && !clienteEnOpciones()) {
                  <ion-select-option [value]="clienteId()">{{
                    clienteNombre() || 'Cliente seleccionado'
                  }}</ion-select-option>
                }
                @for (c of clientes(); track c.id) {
                  <ion-select-option [value]="c.id">{{ c.nombre }}</ion-select-option>
                }
              </ion-select>
            </nu-campo>
          </div>
          @if (siguienteCliente()) {
            <ion-button fill="outline" [disabled]="bloqueado()" (click)="masClientes()"
              >Más clientes</ion-button
            >
          }
        </div>
        <div class="bloque-paso">
          <p class="paso-titulo">2 · Monto y método de cobro</p>
          <div class="filtros">
            <nu-campo
              nombre="Monto del cobro"
              [obligatorio]="true"
              ayuda="Escribe la cantidad total que recibiste. Puedes repartirla entre varias notas."
              [ejemplo]="
                'Captura en ' +
                moneda() +
                '. Escribe 200.00 si recibiste 200, aunque solo apliques parte.'
              "
            >
              <ion-input
                nuControl
                label="Monto del cobro"
                labelPlacement="stacked"
                fill="outline"
                inputmode="decimal"
                autocomplete="off"
                [value]="monto()"
                [disabled]="bloqueado()"
                (ionInput)="monto.set($event.detail.value ?? '')"
                (ionBlur)="validar()"
              /> </nu-campo
            ><nu-campo nombre="Fecha del cobro" [obligatorio]="true">
              <ion-input
                nuControl
                label="Fecha del cobro"
                labelPlacement="stacked"
                fill="outline"
                type="date"
                helperText="Formato día/mes/año."
                [value]="fecha()"
                [disabled]="bloqueado()"
                (ionInput)="fecha.set($event.detail.value ?? '')"
                (ionBlur)="validar()"
              />
            </nu-campo>
          </div>
          <div class="filtros">
            <nu-campo nombre="Método de cobro" [obligatorio]="true">
              <ion-select
                nuControl
                label="Método de cobro"
                labelPlacement="stacked"
                fill="outline"
                [value]="metodo()"
                [disabled]="bloqueado()"
                (ionChange)="cambiarMetodo($event.detail.value)"
              >
                @for (m of metodos(); track m.clave) {
                  <ion-select-option [value]="m.clave">{{ m.nombre }}</ion-select-option>
                }
              </ion-select> </nu-campo
            ><nu-campo
              nombre="Referencia del cobro"
              ayuda="Agrega un dato que te ayude a identificar el cobro después."
              ejemplo="Para una transferencia, escribe la referencia que aparece en el comprobante."
            >
              <ion-input
                nuControl
                label="Referencia del cobro"
                labelPlacement="stacked"
                fill="outline"
                autocomplete="off"
                [maxlength]="500"
                [value]="referencia()"
                [disabled]="bloqueado()"
                (ionInput)="referencia.set($event.detail.value ?? '')"
              />
            </nu-campo>
          </div>
        </div>
        @if (metodoFallo()) {
          <div role="alert">
            <p>{{ metodoFallo() }}</p>
            @if (!capturaLocal() && !intento()) {
              <ion-button
                fill="outline"
                [disabled]="cargandoMetodos()"
                (click)="reintentarMetodos()"
              >
                {{ cargandoMetodos() ? 'Cargando…' : 'Reintentar' }}
              </ion-button>
            }
          </div>
        }
        <div class="bloque-paso">
          <p class="paso-titulo">3 · Comprobante y aplicación a notas</p>
          <nu-comprobante-carga
            [clienteId]="clienteId()"
            [archivoId]="comprobanteId()"
            [bloqueado]="bloqueado()"
            (cambio)="comprobanteId.set($event)"
            (ocupacion)="subiendoComprobante.set($event)"
            (pendiente)="comprobantePendiente.set($event)"
          />
          <h2>Aplicar a notas de venta</h2>
          <p class="ayuda">
            Escribe cuánto aplicar a cada nota, hasta el saldo que aparece en ella. Si dejas un
            abono vacío, la nota no recibe parte de este cobro. El monto que no apliques queda como
            saldo a favor. La sugerencia empieza por la nota más antigua de las que están cargadas.
          </p>
          @if (clienteId()) {
            <div class="acciones">
              <p class="cliente-activo">{{ clienteNombre() }}</p>
              <ion-button
                fill="outline"
                [disabled]="bloqueado() || !notas().length"
                (click)="sugerir()"
                >Sugerir abonos</ion-button
              >
            </div>
          }
          @for (n of notas(); track n.id) {
            <section class="abono">
              <p>
                <strong>{{ n.folio }}</strong> · {{ fechaTexto(n.fecha_emision) }} · Saldo
                {{ importe(n.saldo) }}
              </p>
              <ion-input
                [label]="'Abono a ' + n.folio"
                labelPlacement="stacked"
                fill="outline"
                inputmode="decimal"
                autocomplete="off"
                [value]="abonos()[n.id] ?? ''"
                [disabled]="bloqueado()"
                (ionInput)="abonar(n.id, $event.detail.value ?? '')"
                (ionBlur)="validar()"
              />
            </section>
          }
          @if (siguienteNota()) {
            <ion-button
              fill="outline"
              [disabled]="bloqueado() || cargandoNotas()"
              (click)="masNotas()"
              >Más notas</ion-button
            >
          }
          @if (cargandoNotas()) {
            <p role="status">Consultando notas del cliente.</p>
          }
          @if (calculo(); as c) {
            <dl class="datos">
              <dt>Aplicado a notas</dt>
              <dd class="numero">{{ importe(c.monto_aplicado) }}</dd>
              <dt>Saldo a favor de este cobro</dt>
              <dd class="numero">{{ importe(c.sin_aplicar) }}</dd>
            </dl>
          }
        </div>
        <div class="acciones acciones-final">
          @if (modalCtx) {
            <ion-button
              fill="outline"
              [disabled]="ocupado() || subiendoComprobante()"
              (click)="modalCtx.cerrar()"
              >Cancelar</ion-button
            >
          }
          <ion-button
            [disabled]="
              !listo() ||
              ocupado() ||
              subiendoComprobante() ||
              comprobantePendiente() ||
              (capturaLocal() && !!intento()) ||
              !puedeCobrar() ||
              (!!metodoFallo() && !intento())
            "
            (click)="guardar()"
            >{{
              intento() && !editando()
                ? textos.comprobarMismo
                : capturaLocal()
                  ? textos.guardarSinConexion
                  : textos.registrar
            }}</ion-button
          >
          @if (rechazado()) {
            <ion-button fill="outline" [disabled]="ocupado() || !puedeCobrar()" (click)="corregir()"
              >Corregir captura rechazada</ion-button
            >
          }
        </div>
        @if (capturaLocal()) {
          <p role="status">
            {{
              intento()
                ? 'Conéctate para comprobar el mismo cobro antes de capturar otro.'
                : 'Se guardará en este dispositivo. El servidor confirmará el cobro y los saldos cuando haya internet.'
            }}
          </p>
        }
        <ion-alert
          [isOpen]="confirmarSalida()"
          header="Salir de la captura"
          message="Los campos que aún no se enviaron no se guardarán."
          [buttons]="botonesSalida"
          (didDismiss)="terminarSalida(false)"
        /></main
    ></ion-content>`,
})
export class PagoFormularioPage {
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly router = inject(Router);
  readonly modalCtx = inject(FORMULARIO_MODAL, { optional: true });
  private readonly ruta = inject(ActivatedRoute, { optional: true });
  readonly moneda = signal(
    monedaNegocioSchema.safeParse(
      this.modalCtx?.parametros?.['moneda'] ?? this.ruta?.snapshot.queryParamMap.get('moneda'),
    ).data ?? this.acceso.moneda(),
  );
  private local: { datos: DatosSesion; ambito: AmbitoDatosSesion; intentos: IntencionPago } | null =
    null;
  readonly clienteId = signal('');
  readonly clienteNombre = signal('');
  readonly busqueda = signal('');
  readonly monto = signal('');
  readonly fecha = signal('');
  readonly metodo = signal('efectivo');
  readonly referencia = signal('');
  readonly comprobanteId = signal<string | null>(null);
  readonly subiendoComprobante = signal(false);
  readonly comprobantePendiente = signal(false);
  readonly abonos = signal<Record<string, string>>({});
  readonly clientes = signal<ClienteCobranza[]>([]);
  readonly siguienteCliente = signal<string | null>(null);
  readonly metodos = signal<ReturnType<typeof metodosPagoListaSchema.parse>['datos']>([]);
  readonly notas = signal<NotaCapturaPago[]>([]);
  readonly siguienteNota = signal<string | null>(null);
  readonly cargandoNotas = signal(false);
  readonly listo = signal(false);
  readonly ocupado = signal(false);
  readonly cargandoMetodos = signal(false);
  readonly metodoFallo = signal('');
  readonly error = signal('');
  readonly intento = signal<IntentoPago | null>(null);
  readonly rechazado = signal(false);
  readonly editando = signal(false);
  readonly confirmarSalida = signal(false);
  readonly capturaLocal = computed(() => !this.red.enLinea() || this.acceso.sesion() === null);
  readonly puedeCobrar = computed(() => permiteCobrarLocal(this.acceso));
  private destruido = false;
  private capturaId = crearId();
  readonly bloqueado = computed(
    () =>
      !this.listo() ||
      this.ocupado() ||
      this.subiendoComprobante() ||
      (!!this.intento() && !this.editando()) ||
      !this.puedeCobrar(),
  );
  private identidad = '';
  private readonly apertura = signal(0);
  readonly importe = (valor: string) => formatearImporte(valor, this.moneda());
  readonly fechaTexto = fechaCobranza;
  readonly clienteEnOpciones = computed(() =>
    this.clientes().some((c) => c.id === this.clienteId()),
  );
  private aplicaciones() {
    return Object.entries(this.abonos())
      .filter(([, m]) => m.trim())
      .map(([nota_venta_id, monto_aplicado]) => ({ nota_venta_id, monto_aplicado }));
  }
  readonly calculo = computed(() => {
    try {
      return calcularAplicacionPago(this.monto(), this.aplicaciones(), this.notas());
    } catch {
      return null;
    }
  });
  readonly enModal = input(false);
  readonly modoModal = computed(() => this.enModal() || !!this.modalCtx);
  private resolverSalida: ((valor: boolean) => void) | null = null;
  private descartado = false;
  readonly botonesSalida = [
    { text: 'Seguir capturando', role: 'cancel', handler: () => this.terminarSalida(false) },
    { text: 'Salir sin guardar', role: 'destructive', handler: () => this.terminarSalida(true) },
  ];
  constructor() {
    if (this.modalCtx) {
      this.modalCtx.puedeSalir = () => this.puedeSalir();
      this.ionViewWillEnter();
    }
    effect(() => {
      if (this.enModal()) {
        this.ionViewWillEnter();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.local = null;
    });
    // Prepara el destino con red para abrirlo después de guardar sin ella.
    void import('./pago.page.js').catch(() => {});
    effect((limpiar) => {
      this.apertura();
      const sesion = this.acceso.sesion(),
        perfil = sesion?.perfil ?? this.acceso.local(),
        enLinea = this.red.enLinea();
      const identidad = perfil
        ? [perfil.usuario.id, perfil.empresa.id, perfil.membresia.id].join(':')
        : '';
      if (this.identidad !== identidad) {
        this.identidad = identidad;
        this.clienteId.set('');
        this.clienteNombre.set('');
        this.monto.set('');
        this.fecha.set('');
        this.metodo.set('efectivo');
        this.referencia.set('');
        this.comprobanteId.set(null);
        this.abonos.set({});
        this.intento.set(null);
        this.clientes.set([]);
        this.metodos.set([]);
        this.notas.set([]);
        this.error.set('');
        this.rechazado.set(false);
        this.busqueda.set('');
        this.siguienteCliente.set(null);
        this.siguienteNota.set(null);
        this.descartado = false;
        this.capturaId = crearId();
      }
      let vigente = true;
      this.listo.set(false);
      this.local = null;
      if (sesion && enLinea) void this.inicializar(sesion, () => vigente);
      else if (perfil) void this.inicializarSinRed(perfil, () => vigente);
      limpiar(() => {
        vigente = false;
      });
    });
    effect((limpiar) => {
      const sesion = this.acceso.sesion(),
        q = this.busqueda();
      this.acceso.local();
      const enLinea = this.red.enLinea(),
        listo = this.listo();
      if ((!sesion || !enLinea) && listo) {
        let vivo = true;
        limpiar(() => {
          vivo = false;
        });
        void this.clientesLocales(q, null, false, () => vivo);
        return;
      }
      if (!enLinea) return;
      if (!sesion) return;
      const s = this.api
        .request('GET', '/pagos/clientes', clientesCobranzaListaSchema, {
          silenciosa: true,
          params: { limit: 50, ...(q ? { q } : {}) },
        })
        .subscribe({
          next: (d) => {
            this.clientes.set(d.datos);
            this.siguienteCliente.set(d.siguiente_cursor);
          },
          error: (e: unknown) => this.mostrarError(e),
        });
      limpiar(() => s.unsubscribe());
    });
    effect((limpiar) => {
      const id = this.clienteId(),
        sesion = this.acceso.sesion();
      this.acceso.local();
      const enLinea = this.red.enLinea(),
        listo = this.listo();
      this.notas.set([]);
      this.siguienteNota.set(null);
      this.clienteNombre.set('');
      if (!id) return;
      if ((!sesion || !enLinea) && listo) {
        let vivo = true;
        limpiar(() => {
          vivo = false;
        });
        void this.notasLocales(id, null, false, () => vivo);
        return;
      }
      if (!sesion || !enLinea) return;
      this.cargandoNotas.set(true);
      const s = this.api
        .request('GET', '/clientes/' + id + '/estado-de-cuenta', estadoCuentaRespuestaSchema, {
          silenciosa: true,
          params: { limit: 50, moneda: this.moneda() },
        })
        .subscribe({
          next: (d) => {
            this.notas.set(d.notas.filter((n) => n.saldo !== '0.00'));
            this.clienteNombre.set(d.cliente.nombre);
            this.siguienteNota.set(d.siguiente_notas);
            this.cargandoNotas.set(false);
          },
          error: (e: unknown) => {
            this.cargandoNotas.set(false);
            this.mostrarError(e);
          },
        });
      limpiar(() => s.unsubscribe());
    });
  }
  private mostrarError(e: unknown) {
    this.error.set(
      e instanceof ApiError
        ? e.message
        : e instanceof Error
          ? e.message
          : 'No se pudo preparar el cobro. Vuelve a intentar.',
    );
  }
  private referenciasLocales() {
    const l = this.local;
    if (!l || !l.datos.vigente(l.ambito))
      throw new Error('Actualiza la captura antes de continuar.');
    return new ReferenciasCobroLocal(l.datos.base, l.ambito.contexto);
  }
  private async inicializarSinRed(
    perfil: { usuario: { id: string }; empresa: { id: string }; membresia: { id: string } },
    vigente: () => boolean,
  ) {
    try {
      const datos = await this.dispositivo.abrir(),
        ambito = datos.actual();
      if (
        !ambito ||
        ambito.contexto.usuario_id !== perfil.usuario.id ||
        ambito.contexto.empresa_id !== perfil.empresa.id ||
        ambito.contexto.membresia_id !== perfil.membresia.id
      )
        throw new Error('No se pudo comprobar el almacenamiento de esta cuenta.');
      const intentos = new IntencionPago(datos.base, ambito.contexto),
        intento = await intentos.leer();
      const metodos = await new ReferenciasCobroLocal(datos.base, ambito.contexto).metodos();
      if (!vigente() || this.destruido || !datos.vigente(ambito)) return;
      this.local = { datos, ambito, intentos };
      this.metodos.set(metodos);
      this.intento.set(intento);
      if (intento) {
        const e = intento.entrada;
        this.moneda.set(e.moneda ?? 'MXN');
        this.monto.set(e.monto);
        this.fecha.set(e.fecha_pago);
        this.metodo.set(e.metodo_clave);
        this.referencia.set(e.referencia ?? '');
        this.comprobanteId.set(e.comprobante_archivo_id);
        this.abonos.set(
          Object.fromEntries(e.aplicaciones.map((a) => [a.nota_venta_id, a.monto_aplicado])),
        );
        this.clienteId.set(e.cliente_id);
      } else {
        if (!metodos.length)
          this.metodoFallo.set(
            'No hay métodos de cobro guardados. Conéctate y sincroniza para descargarlos.',
          );
        if (metodos.length && !metodos.some((m) => m.clave === this.metodo()))
          this.metodo.set(metodos[0]?.clave ?? '');
        if (!this.fecha()) {
          const zona = zonaHorariaSchema.parse(
            (await datos.base.meta.get('empresa:zona_horaria'))?.valor,
          );
          if (!vigente() || !datos.vigente(ambito)) return;
          this.fecha.set(
            new Intl.DateTimeFormat('en-CA', {
              timeZone: zona,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            }).format(new Date()),
          );
        }
        if (!this.clienteId())
          this.clienteId.set(
            this.modalCtx?.parametros?.['cliente_id'] ??
              this.ruta?.snapshot.queryParamMap.get('cliente_id') ??
              '',
          );
      }
      if (vigente() && !this.destruido && datos.vigente(ambito)) this.listo.set(true);
    } catch (e) {
      if (vigente()) this.mostrarError(e);
    }
  }
  private async cargarMetodos(
    sesion: NonNullable<ReturnType<AccesoService['sesion']>>,
    vigente: () => boolean,
  ) {
    if (this.cargandoMetodos()) return;
    this.cargandoMetodos.set(true);
    this.metodoFallo.set('');
    try {
      const respuesta = await Promise.race([
        firstValueFrom(
          this.api.request('GET', '/pagos/metodos', metodosPagoListaSchema, { silenciosa: true }),
        ),
        new Promise<never>((_, terminar) =>
          setTimeout(() => terminar(new Error('El servidor no respondió.')), 10000),
        ),
      ]);
      if (!vigente() || this.acceso.sesion() !== sesion || this.destruido) return;
      this.metodos.set(respuesta.datos);
      if (!this.metodos().some((m) => m.clave === this.metodo()))
        this.metodo.set(respuesta.datos[0]?.clave ?? '');
      if (!respuesta.datos.length)
        this.metodoFallo.set(
          'No hay métodos de cobro disponibles. Verifica la configuración del negocio.',
        );
    } catch {
      if (!vigente() || this.acceso.sesion() !== sesion || this.destruido) return;
      const locales = await this.metodosLocales().catch(() => []);
      if (!vigente() || this.destruido) return;
      const primero = locales[0];
      if (locales.length && primero) {
        this.metodos.set(locales);
        if (!locales.some((m) => m.clave === this.metodo())) this.metodo.set(primero.clave);
      } else {
        this.metodoFallo.set('No pudimos cargar los métodos de cobro. Vuelve a intentar.');
      }
    } finally {
      if (!this.destruido) this.cargandoMetodos.set(false);
    }
  }
  reintentarMetodos() {
    const sesion = this.acceso.sesion();
    if (sesion && !this.metodoFalloDeRed()) {
      void this.cargarMetodos(sesion, () => true);
    }
  }
  private metodoFalloDeRed() {
    return this.capturaLocal();
  }
  private async metodosLocales() {
    const datos = await this.dispositivo.abrir();
    const ambito = datos.actual();
    if (!ambito) return [];
    return new ReferenciasCobroLocal(datos.base, ambito.contexto).metodos();
  }
  private async clientesLocales(
    q: string,
    cursor: string | null,
    agregar: boolean,
    vigente: () => boolean,
  ) {
    const local = this.local,
      referencia = this.acceso.sesion() ?? this.acceso.local();
    const actual = () =>
      vigente() &&
      !this.destruido &&
      local === this.local &&
      !!local &&
      local.datos.vigente(local.ambito) &&
      (this.acceso.sesion() ?? this.acceso.local()) === referencia;
    try {
      const d = await this.referenciasLocales().clientes(q, cursor);
      if (!actual()) return;
      this.clientes.set(agregar ? [...this.clientes(), ...d.datos] : d.datos);
      this.siguienteCliente.set(d.siguiente_cursor);
    } catch {
      if (actual())
        this.error.set(
          'No se pudieron leer los clientes guardados. Sincroniza y vuelve a intentar.',
        );
    }
  }
  private async notasLocales(
    id: string,
    cursor: string | null,
    agregar: boolean,
    vigente: () => boolean,
  ) {
    const local = this.local,
      referencia = this.acceso.sesion() ?? this.acceso.local();
    const actual = () =>
      vigente() &&
      !this.destruido &&
      local === this.local &&
      !!local &&
      local.datos.vigente(local.ambito) &&
      (this.acceso.sesion() ?? this.acceso.local()) === referencia &&
      this.clienteId() === id;
    this.cargandoNotas.set(true);
    try {
      const r = this.referenciasLocales(),
        c = await r.cliente(id),
        d = await r.notas(id, cursor, this.moneda());
      if (!actual()) return;
      this.clienteNombre.set(c.nombre);
      this.notas.set(agregar ? [...this.notas(), ...d.datos] : d.datos);
      this.siguienteNota.set(d.siguiente_cursor);
    } catch {
      if (actual())
        this.error.set('No se pudieron leer las notas guardadas. Sincroniza y vuelve a intentar.');
    } finally {
      if (actual()) this.cargandoNotas.set(false);
    }
  }
  private async inicializar(
    sesion: NonNullable<ReturnType<AccesoService['sesion']>>,
    vigente: () => boolean,
  ) {
    try {
      const datos = await this.dispositivo.abrir(),
        ambito = datos.actual();
      if (
        !ambito ||
        ambito.contexto.empresa_id !== sesion.perfil.empresa.id ||
        ambito.contexto.usuario_id !== sesion.perfil.usuario.id ||
        ambito.contexto.membresia_id !== sesion.perfil.membresia.id
      )
        throw new Error(
          'No se pudo preparar el almacenamiento de esta sesión. Recarga antes de cobrar.',
        );
      const intentos = new IntencionPago(datos.base, ambito.contexto),
        intento = await intentos.leer();
      if (!vigente() || this.acceso.sesion() !== sesion || !datos.vigente(ambito)) return;
      this.local = { datos, ambito, intentos };
      this.intento.set(intento);
      // La captura local se habilita de inmediato; los métodos llegan aparte y
      // solo detienen el envío cuando no hay ninguno disponible.
      this.listo.set(true);
      void this.cargarMetodos(sesion, vigente);
      if (intento) {
        const e = intento.entrada;
        this.moneda.set(e.moneda ?? 'MXN');
        this.monto.set(e.monto);
        this.fecha.set(e.fecha_pago);
        this.metodo.set(e.metodo_clave);
        this.referencia.set(e.referencia ?? '');
        this.comprobanteId.set(e.comprobante_archivo_id ?? null);
        this.abonos.set(
          Object.fromEntries(e.aplicaciones.map((a) => [a.nota_venta_id, a.monto_aplicado])),
        );
        this.clienteId.set(e.cliente_id);
      } else if (!this.fecha()) {
        this.fecha.set(
          new Intl.DateTimeFormat('en-CA', {
            timeZone: sesion.perfil.empresa.zona_horaria,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date()),
        );
        this.clienteId.set(
          this.modalCtx?.parametros?.['cliente_id'] ??
            this.ruta?.snapshot.queryParamMap.get('cliente_id') ??
            '',
        );
      }
      this.listo.set(true);
    } catch (e) {
      if (vigente()) this.mostrarError(e);
    }
  }
  cambiarCliente(id: unknown) {
    if (typeof id === 'string' && !this.bloqueado()) {
      this.abonos.set({});
      this.comprobanteId.set(null);
      this.clienteId.set(id);
    }
  }
  cambiarMetodo(m: unknown) {
    if (typeof m === 'string' && !this.bloqueado() && this.metodos().some((v) => v.clave === m))
      this.metodo.set(m);
  }
  abonar(id: string, monto: string) {
    this.abonos.update((v) => ({ ...v, [id]: monto }));
  }
  sugerir() {
    try {
      this.abonos.set(
        Object.fromEntries(
          sugerirAplicacionesPago(this.monto(), this.notas()).map((a) => [
            a.nota_venta_id,
            a.monto_aplicado,
          ]),
        ),
      );
      this.error.set('');
    } catch {
      this.error.set('Escribe un monto válido antes de sugerir abonos.');
    }
  }
  private entrada() {
    if (!this.clienteId()) throw new Error('Elige el cliente del cobro.');
    const e = pagoRegistrarEntradaSchema.safeParse({
      cliente_id: this.clienteId(),
      moneda: this.moneda(),
      monto: this.monto(),
      fecha_pago: this.fecha(),
      metodo_clave: this.metodo(),
      referencia: this.referencia(),
      comprobante_archivo_id: this.comprobanteId(),
      aplicaciones: this.aplicaciones(),
    });
    if (!e.success)
      throw new Error(
        e.error.issues
          .map((i) => i.message)
          .slice(0, 3)
          .join(' '),
      );
    calcularAplicacionPago(e.data.monto, e.data.aplicaciones, this.notas());
    return e.data;
  }
  validar() {
    if (this.intento() && !this.editando()) return;
    try {
      this.entrada();
      this.error.set('');
    } catch (e) {
      this.mostrarError(e);
    }
  }
  async guardar() {
    if (this.comprobantePendiente()) return;
    if (this.capturaLocal() && !this.intento()) {
      await this.guardarLocal();
      return;
    }
    const sesion = this.acceso.sesion(),
      local = this.local;
    if (
      !sesion ||
      !local ||
      this.ocupado() ||
      this.subiendoComprobante() ||
      !this.red.enLinea() ||
      !this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true })
    )
      return;
    this.ocupado.set(true);
    this.error.set('');
    this.rechazado.set(false);
    try {
      const anterior = this.intento();
      const intento =
        anterior && this.editando()
          ? await local.intentos.corregir(anterior.clave, this.entrada())
          : (anterior ?? (await local.intentos.preparar(this.entrada())));
      if (this.acceso.sesion() !== sesion || !local.datos.vigente(local.ambito)) return;
      this.intento.set(intento);
      this.editando.set(false);
      let d = await this.comprobar(intento.clave),
        recuperado = !!d;
      if (!d) {
        if (this.acceso.sesion() !== sesion || !local.datos.vigente(local.ambito)) return;
        try {
          d = await firstValueFrom(
            this.api.request('POST', '/pagos', pagoDetalleSchema, {
              body: intento.entrada,
              idempotencia: intento.clave,
              silenciosa: true,
            }),
          );
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) {
            d = await this.comprobar(intento.clave);
            recuperado = !!d;
          }
          if (!d) throw e;
        }
      }
      if (this.acceso.sesion() !== sesion || !local.datos.vigente(local.ambito)) return;
      this.sync.sincronizarAhora();
      const { DescargasLocales } = await import('../../data/descargas-locales.js');
      await new DescargasLocales(local.datos.base, local.ambito.contexto).adoptarPago({
        ...d.pago,
        aplicaciones: d.aplicaciones,
      });
      await local.intentos.terminar(intento.clave);
      if (this.acceso.sesion() !== sesion || !local.datos.vigente(local.ambito)) return;
      this.intento.set(null);
      this.limpiarCaptura();
      this.descartado = true;
      this.ocupado.set(false);
      if (this.modalCtx) {
        await this.modalCtx.cerrar(
          true,
          recuperado ? 'Se recuperó el cobro ya registrado.' : 'Cobro registrado.',
        );
        return;
      }
      await this.router.navigate(['/cobranza/pagos', d.pago.id], {
        replaceUrl: true,
        queryParams: recuperado ? { recuperado: '1' } : {},
      });
    } catch (e) {
      if (this.acceso.sesion() === sesion) {
        this.mostrarError(e);
        this.rechazado.set(e instanceof ApiError && e.status >= 400 && e.status < 500);
      }
    } finally {
      this.ocupado.set(false);
    }
  }
  corregir() {
    const local = this.local,
      intento = this.intento();
    if (!local || !intento || this.ocupado() || !this.rechazado()) return;
    if (!local.datos.vigente(local.ambito)) return;
    this.editando.set(true);
    this.rechazado.set(false);
    this.error.set(
      'Corrige la captura. Se conservará el mismo intento y se comprobará si el recibo ya existe.',
    );
  }
  private async guardarLocal() {
    const l = this.local,
      referencia = this.acceso.sesion() ?? this.acceso.local();
    if (
      !l ||
      !referencia ||
      !this.listo() ||
      this.ocupado() ||
      this.subiendoComprobante() ||
      !this.puedeCobrar()
    )
      return;
    let entrada: PagoRegistrarEntrada;
    try {
      entrada = this.entrada();
    } catch (e) {
      this.mostrarError(e);
      return;
    }
    if (!this.metodos().some((m) => m.clave === entrada.metodo_clave)) return;
    this.ocupado.set(true);
    this.error.set('');
    const vigente = () =>
      !this.destruido &&
      l.datos.vigente(l.ambito) &&
      (this.acceso.sesion() ?? this.acceso.local()) === referencia;
    try {
      const f = await new RepositorioPagos(l.datos.base, l.ambito.contexto).registrar(
        entrada,
        this.capturaId,
      );
      if (!vigente()) return;
      this.descartado = true;
      this.ocupado.set(false);
      this.limpiarCaptura();
      this.capturaId = crearId();
      this.sync.sincronizarAhora();
      if (this.modalCtx) {
        await this.modalCtx.cerrar(true, 'Cobro guardado en este dispositivo.');
        return;
      }
      await this.router.navigate(['/cobranza/pagos', f.id], { replaceUrl: true });
    } catch {
      if (vigente())
        this.error.set(
          'No se pudo guardar el cobro en este dispositivo. Revisa el espacio y tu acceso, y vuelve a intentar.',
        );
    } finally {
      if (!this.destruido) this.ocupado.set(false);
    }
  }
  private async comprobar(clave: string) {
    try {
      return await firstValueFrom(
        this.api.request('GET', '/pagos/comprobar', pagoDetalleSchema, {
          idempotencia: clave,
          silenciosa: true,
        }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  async masClientes() {
    const cursor = this.siguienteCliente(),
      sesion = this.acceso.sesion();
    if (!cursor) return;
    if (!sesion || !this.red.enLinea()) {
      await this.clientesLocales(this.busqueda(), cursor, true, () => !this.destruido);
      return;
    }
    try {
      const d = await firstValueFrom(
        this.api.request('GET', '/pagos/clientes', clientesCobranzaListaSchema, {
          silenciosa: true,
          params: { limit: 50, cursor, q: this.busqueda() },
        }),
      );
      if (this.acceso.sesion() !== sesion) return;
      this.clientes.update((v) => [...new Map([...v, ...d.datos].map((c) => [c.id, c])).values()]);
      this.siguienteCliente.set(d.siguiente_cursor);
    } catch (e) {
      if (this.acceso.sesion() === sesion) this.mostrarError(e);
    }
  }
  async masNotas() {
    const cursor = this.siguienteNota(),
      id = this.clienteId(),
      sesion = this.acceso.sesion();
    if (!cursor || this.cargandoNotas()) return;
    if (!sesion || !this.red.enLinea()) {
      await this.notasLocales(id, cursor, true, () => !this.destruido);
      return;
    }
    this.cargandoNotas.set(true);
    try {
      const d = await firstValueFrom(
        this.api.request(
          'GET',
          '/clientes/' + id + '/estado-de-cuenta',
          estadoCuentaRespuestaSchema,
          { silenciosa: true, params: { limit: 50, cursor_notas: cursor, moneda: this.moneda() } },
        ),
      );
      if (this.acceso.sesion() !== sesion || this.clienteId() !== id) return;
      this.notas.update((v) => [
        ...new Map(
          [...v, ...d.notas.filter((n) => n.saldo !== '0.00')].map((n) => [n.id, n]),
        ).values(),
      ]);
      this.siguienteNota.set(d.siguiente_notas);
    } catch (e) {
      if (this.acceso.sesion() === sesion) this.mostrarError(e);
    } finally {
      this.cargandoNotas.set(false);
    }
  }
  puedeSalir(): boolean | Promise<boolean> {
    if (this.ocupado() || this.subiendoComprobante()) return false;
    if (
      this.descartado ||
      this.intento() ||
      (!this.monto() && !this.referencia() && !this.clienteId())
    )
      return true;
    this.confirmarSalida.set(true);
    return new Promise<boolean>((resolver) => {
      this.resolverSalida = resolver;
    });
  }
  terminarSalida(valor: boolean) {
    if (valor) {
      this.descartado = true;
      this.limpiarCaptura();
    }
    this.confirmarSalida.set(false);
    this.resolverSalida?.(valor);
    this.resolverSalida = null;
  }
  ionViewWillEnter() {
    this.descartado = false;
    this.apertura.update((n) => n + 1);
  }
  private limpiarCaptura() {
    this.editando.set(false);
    this.clienteId.set('');
    this.clienteNombre.set('');
    this.monto.set('');
    this.fecha.set('');
    this.referencia.set('');
    this.comprobanteId.set(null);
    this.abonos.set({});
    this.error.set('');
    this.rechazado.set(false);
  }
}
