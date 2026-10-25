import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonInput,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  calcularAplicacionPago,
  sugerirAplicacionesPago,
  pagoRegistrarEntradaSchema,
  pagoDetalleSchema,
  clientesCobranzaListaSchema,
  metodosPagoListaSchema,
  estadoCuentaRespuestaSchema,
  formatearImporte,
  type ClienteCobranza,
  type EstadoCuentaRespuesta,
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
import { ComprobanteCargaComponent } from './comprobante-carga.component.js';
@Component({
  selector: 'nu-pago-formulario',
  imports: [
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    IonInput,
    IonSelect,
    IonSelectOption,
    ComprobanteCargaComponent,
  ],
  styleUrl: './cobranza.css',
  template: ` <ion-content
    ><main>
      <a routerLink="/cobranza/pagos">Volver a pagos</a>
      <h1>Registrar pago</h1>
      <p class="ayuda">El recibo se asignará al confirmar el pago en el servidor.</p>
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      @if (intento()) {
        <p role="status">
          Hay un intento por comprobar. Al reintentar se comprobará el mismo pago.
        </p>
      }
      @if (!listo()) {
        <p role="status">Preparando captura de pago.</p>
      }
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
        /><ion-select
          label="Cliente del pago"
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
      </div>
      @if (siguienteCliente()) {
        <ion-button fill="outline" [disabled]="bloqueado()" (click)="masClientes()"
          >Más clientes</ion-button
        >
      }
      <div class="filtros">
        <ion-input
          label="Monto del pago"
          labelPlacement="stacked"
          fill="outline"
          inputmode="decimal"
          autocomplete="off"
          [value]="monto()"
          [disabled]="bloqueado()"
          (ionInput)="monto.set($event.detail.value ?? '')"
          (ionBlur)="validar()"
        /><ion-input
          label="Fecha del pago"
          labelPlacement="stacked"
          fill="outline"
          type="date"
          [value]="fecha()"
          [disabled]="bloqueado()"
          (ionInput)="fecha.set($event.detail.value ?? '')"
          (ionBlur)="validar()"
        />
      </div>
      <div class="filtros">
        <ion-select
          label="Método de pago"
          labelPlacement="stacked"
          fill="outline"
          [value]="metodo()"
          [disabled]="bloqueado()"
          (ionChange)="cambiarMetodo($event.detail.value)"
        >
          @for (m of metodos(); track m.clave) {
            <ion-select-option [value]="m.clave">{{ m.nombre }}</ion-select-option>
          }</ion-select
        ><ion-input
          label="Referencia del pago"
          labelPlacement="stacked"
          fill="outline"
          autocomplete="off"
          [maxlength]="500"
          [value]="referencia()"
          [disabled]="bloqueado()"
          (ionInput)="referencia.set($event.detail.value ?? '')"
        />
      </div>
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
        Puedes dejar todo o parte como saldo a favor. La sugerencia usa las notas cargadas,
        empezando por la fecha de emisión más antigua.
      </p>
      @if (clienteId()) {
        <p>{{ clienteNombre() }}</p>
        <ion-button fill="outline" [disabled]="bloqueado() || !notas().length" (click)="sugerir()"
          >Sugerir abonos</ion-button
        >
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
        <ion-button fill="outline" [disabled]="bloqueado() || cargandoNotas()" (click)="masNotas()"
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
          <dt>Saldo a favor de este pago</dt>
          <dd class="numero">{{ importe(c.sin_aplicar) }}</dd>
        </dl>
      }
      <div class="acciones">
        <ion-button
          [disabled]="
            !listo() ||
            ocupado() ||
            subiendoComprobante() ||
            comprobantePendiente() ||
            !enLinea() ||
            !puedeCobrar()
          "
          (click)="guardar()"
          >{{ intento() && !editando() ? 'Comprobar el mismo pago' : 'Registrar pago' }}</ion-button
        >
        @if (rechazado()) {
          <ion-button fill="outline" [disabled]="ocupado() || !puedeCobrar()" (click)="corregir()"
            >Corregir captura rechazada</ion-button
          >
        }
      </div>
      @if (!enLinea()) {
        <p role="status">Conéctate a internet para confirmar este pago.</p>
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
  private readonly api = inject(ApiClient);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  private readonly sync = inject(SyncService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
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
  readonly notas = signal<EstadoCuentaRespuesta['notas']>([]);
  readonly siguienteNota = signal<string | null>(null);
  readonly cargandoNotas = signal(false);
  readonly listo = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly intento = signal<IntentoPago | null>(null);
  readonly rechazado = signal(false);
  readonly editando = signal(false);
  readonly confirmarSalida = signal(false);
  readonly enLinea = this.red.enLinea;
  readonly puedeCobrar = computed(() =>
    this.acceso.permite({ permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true }),
  );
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
  readonly importe = formatearImporte;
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
  private resolverSalida: ((valor: boolean) => void) | null = null;
  private descartado = false;
  readonly botonesSalida = [
    { text: 'Seguir capturando', role: 'cancel', handler: () => this.terminarSalida(false) },
    { text: 'Salir sin guardar', role: 'destructive', handler: () => this.terminarSalida(true) },
  ];
  constructor() {
    effect((limpiar) => {
      this.apertura();
      const sesion = this.acceso.sesion();
      const identidad = sesion
        ? [sesion.perfil.usuario.id, sesion.perfil.empresa.id, sesion.perfil.membresia.id].join(':')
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
      }
      let vigente = true;
      this.listo.set(false);
      this.local = null;
      if (sesion) void this.inicializar(sesion, () => vigente);
      limpiar(() => {
        vigente = false;
      });
    });
    effect((limpiar) => {
      const sesion = this.acceso.sesion(),
        q = this.busqueda();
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
      this.notas.set([]);
      this.siguienteNota.set(null);
      this.clienteNombre.set('');
      if (!id || !sesion) return;
      this.cargandoNotas.set(true);
      const s = this.api
        .request('GET', '/clientes/' + id + '/estado-de-cuenta', estadoCuentaRespuestaSchema, {
          silenciosa: true,
          params: { limit: 50 },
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
          : 'No se pudo preparar el pago. Vuelve a intentar.',
    );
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
        intento = await intentos.leer(),
        metodos = await firstValueFrom(
          this.api.request('GET', '/pagos/metodos', metodosPagoListaSchema, { silenciosa: true }),
        );
      if (!vigente() || this.acceso.sesion() !== sesion || !datos.vigente(ambito)) return;
      this.local = { datos, ambito, intentos };
      this.metodos.set(metodos.datos);
      this.intento.set(intento);
      if (intento) {
        const e = intento.entrada;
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
        this.clienteId.set(this.ruta.snapshot.queryParamMap.get('cliente_id') ?? '');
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
    if (!this.clienteId()) throw new Error('Elige el cliente del pago.');
    const e = pagoRegistrarEntradaSchema.safeParse({
      cliente_id: this.clienteId(),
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
    if (!cursor || !sesion) return;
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
    if (!cursor || !sesion || this.cargandoNotas()) return;
    this.cargandoNotas.set(true);
    try {
      const d = await firstValueFrom(
        this.api.request(
          'GET',
          '/clientes/' + id + '/estado-de-cuenta',
          estadoCuentaRespuestaSchema,
          { silenciosa: true, params: { limit: 50, cursor_notas: cursor } },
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
