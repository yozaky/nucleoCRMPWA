import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import {
  idSchema,
  privacidadClienteRespuestaSchema,
  type PrivacidadClienteRespuesta,
  type ConsentimientoClienteRespuesta,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { SyncService } from '../../core/sync.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

const CONSULTAR = { permiso: 'privacidad.administrar', consulta: true } as const;
const FINALIDADES = [
  { clave: 'principal', nombre: 'Operación del negocio' },
  { clave: 'comunicaciones', nombre: 'Mensajes de seguimiento y cobro' },
  { clave: 'marketing', nombre: 'Promociones' },
] as const;
type Finalidad = (typeof FINALIDADES)[number]['clave'];
type Medio = ConsentimientoClienteRespuesta['medio'];

@Component({
  selector: 'nu-privacidad-cliente',
  imports: [
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    EsqueletoListaComponent,
  ],
  styleUrls: ['../ajustes/administracion.css', './privacidad-cliente.css'],
  template: `<ion-content
    ><main class="administracion privacidad-cliente" [attr.aria-busy]="cargando() || ocupado()">
      <header>
        <div>
          <a [routerLink]="['/clientes', id()]">Volver al cliente</a>
          <h1>Privacidad del cliente</h1>
          <a routerLink="/ajustes/solicitudes-datos">Ver solicitudes del negocio</a>
          @if (datos(); as d) {
            <p class="nombre">{{ d.cliente.nombre }}</p>
          }
        </div>
        <ion-button
          fill="outline"
          [disabled]="!puedeConsultar() || cargando() || ocupado()"
          (click)="actualizar()"
          >Actualizar datos</ion-button
        >
      </header>
      @if (!red.enLinea() || !acceso.sesion()) {
        <p class="aviso" role="status">
          Conéctate para consultar o registrar decisiones. Tu selección se conserva mientras
          permanezcas en esta vista.
        </p>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      <p class="resultado" role="status" aria-live="polite">{{ mensaje() }}</p>
      @if (cargando() && !datos()) {
        <nu-esqueleto-lista [filas]="4" />
      }
      @if (datos(); as d) {
        @if (!puedeEditar()) {
          <p class="aviso">Consulta disponible. Tu acceso actual no permite registrar cambios.</p>
        }
        @if (requiereConsulta()) {
          <p class="aviso">
            Actualiza los datos antes de registrar otro cambio. Tu selección se conserva.
          </p>
        }
        @if (d.cliente.bloqueado_en || d.cliente.anonimizado_en) {
          <p class="aviso">
            Cliente bloqueado o anonimizado. Solo puedes retirar contacto o revocar autorizaciones.
          </p>
        }
        <section class="contacto" aria-labelledby="contacto-privado">
          <div>
            <h2 id="contacto-privado">Contacto</h2>
            <p class="estado-contacto">
              {{
                d.cliente.acepta_contacto
                  ? 'Contacto habilitado en la ficha'
                  : 'No acepta recibir mensajes'
              }}
            </p>
            <p class="ayuda">El estado de contacto no sustituye una decisión por finalidad.</p>
          </div>
          <ion-button
            color="danger"
            fill="outline"
            [disabled]="!habilitado() || !d.cliente.acepta_contacto"
            (click)="oponerse()"
            >Retirar contacto</ion-button
          >
        </section>
        <section class="acciones-datos" aria-labelledby="acciones-datos">
          <h2 id="acciones-datos">Acciones sobre los datos</h2>
          <a [routerLink]="['/clientes', d.cliente.id, 'privacidad', 'conservacion']"
            >Conservación de datos</a
          >
          <p class="ayuda">
            El bloqueo retira al cliente de la operación y detiene el contacto. Conserva ventas,
            pagos y saldos. Se registra por separado de la resolución de una solicitud.
          </p>
          <ion-button
            color="danger"
            fill="outline"
            [disabled]="!habilitado() || !!d.cliente.bloqueado_en || !!d.cliente.anonimizado_en"
            (click)="bloquear()"
            >Bloquear cliente</ion-button
          >
          <ion-select
            label="Finalidad que se revoca"
            labelPlacement="stacked"
            fill="outline"
            interface="popover"
            [value]="finalidadRetiro()"
            [disabled]="!habilitado()"
            (ionChange)="elegirRetiro($event.detail.value)"
          >
            @for (f of finalidades; track f.clave) {
              <ion-select-option [value]="f.clave">{{ f.nombre }}</ion-select-option>
            }
          </ion-select>
          <p class="ayuda">
            Revoca todas las autorizaciones previas de la finalidad elegida y conserva su evidencia.
          </p>
          <ion-button
            color="danger"
            fill="outline"
            [disabled]="!habilitado() || !finalidadRetiro()"
            (click)="revocarFinalidad()"
            >Revocar finalidad</ion-button
          >
        </section>
        <div class="bloques">
          <section aria-labelledby="entrega-aviso">
            <h2 id="entrega-aviso">Entrega del aviso</h2>
            @if (d.ultima_entrega; as e) {
              <p>{{ fecha(e.entregado_en) }} · {{ medios[e.medio] }}</p>
              <p class="ayuda">{{ edicion(e.aviso_version) }}</p>
            } @else {
              <p>No hay una entrega registrada.</p>
            }
            <p class="ayuda">
              Entregar el aviso no significa que la persona dio su consentimiento.
            </p>
            @if (d.aviso_vigente; as a) {
              <a [routerLink]="['/privacidad/aviso', a.publicacion_id]">Leer aviso publicado</a>
              <p class="ayuda">
                {{ edicion(a.version) }}. Borrador: requiere revisión de un abogado.
              </p>
            } @else {
              <p class="ayuda">
                Publica el aviso del negocio para registrar una entrega o decisión.
              </p>
              <a routerLink="/ajustes/aviso-negocio">Preparar aviso del negocio</a>
            }
            <ion-select
              label="Medio de entrega"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="medioEntrega()"
              [disabled]="!nuevos()"
              (ionChange)="seleccionarMedio($event.detail.value, true)"
            >
              @for (m of opcionesMedio; track m.clave) {
                <ion-select-option [value]="m.clave">{{ m.nombre }}</ion-select-option>
              }
            </ion-select>
            <ion-button
              fill="outline"
              [disabled]="!nuevos() || !medioEntrega()"
              (click)="entregar()"
              >Registrar entrega</ion-button
            >
          </section>
          <section aria-labelledby="decisiones-actuales">
            <h2 id="decisiones-actuales">Decisiones por finalidad</h2>
            <ion-list>
              @for (f of finalidades; track f.clave) {
                <ion-item lines="full"
                  ><ion-label class="ion-text-wrap"
                    ><h3>{{ f.nombre }}</h3>
                    <p>{{ estado(actual(f.clave)) }}</p>
                    @if (actual(f.clave); as c) {
                      <p>{{ fecha(c.revocado_en ?? c.otorgado_en) }}</p>
                    }
                  </ion-label></ion-item
                >
              }
            </ion-list>
            <p class="ayuda">
              Se muestra la decisión más reciente de cada finalidad. Las anteriores se conservan en
              el historial.
            </p>
          </section>
        </div>
        <section aria-labelledby="registrar-decision">
          <h2 id="registrar-decision">Registrar una decisión</h2>
          <p class="ayuda">
            Registra lo que la persona indicó después de conocer el aviso. No marques una
            autorización por omisión.
          </p>
          <div class="campos">
            <ion-select
              label="Finalidad"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="finalidad()"
              [disabled]="!nuevos()"
              (ionChange)="seleccionarFinalidad($event.detail.value)"
            >
              @for (f of finalidades; track f.clave) {
                <ion-select-option [value]="f.clave">{{ f.nombre }}</ion-select-option>
              }
            </ion-select>
            <ion-select
              label="Decisión de la persona"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="decision()"
              [disabled]="!nuevos()"
              (ionChange)="seleccionarDecision($event.detail.value)"
            >
              <ion-select-option value="si">Otorgó consentimiento</ion-select-option
              ><ion-select-option value="no">No otorgó consentimiento</ion-select-option>
            </ion-select>
            <ion-select
              label="Medio de la decisión"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="medioDecision()"
              [disabled]="!nuevos()"
              (ionChange)="seleccionarMedio($event.detail.value, false)"
            >
              @for (m of opcionesMedio; track m.clave) {
                <ion-select-option [value]="m.clave">{{ m.nombre }}</ion-select-option>
              }
            </ion-select>
          </div>
          <ion-button
            [disabled]="!nuevos() || !finalidad() || !decision() || !medioDecision()"
            (click)="registrar()"
            >Registrar decisión</ion-button
          >
        </section>
        <section aria-labelledby="historial-privacidad">
          <h2 id="historial-privacidad">Historial de decisiones</h2>
          @if (!d.historial.datos.length) {
            <p>Aún no hay decisiones registradas.</p>
          } @else {
            <div class="tabla">
              <table>
                <caption class="ayuda">
                  Decisiones más recientes primero, hasta 50 por página.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Finalidad</th>
                    <th scope="col">Decisión</th>
                    <th scope="col">Registro</th>
                    <th scope="col">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of d.historial.datos; track c.id) {
                    <tr>
                      <th scope="row">{{ nombreFinalidad(c.finalidad) }}</th>
                      <td>{{ estado(c) }}</td>
                      <td>
                        {{ fecha(c.otorgado_en) }}<br /><span class="ayuda"
                          >{{ medios[c.medio] }} · {{ edicion(c.aviso_version) }}</span
                        >
                        @if (c.revocado_en) {
                          <p class="ayuda">Revocado: {{ fecha(c.revocado_en) }}</p>
                        }
                      </td>
                      <td>
                        @if (c.otorgado && !c.revocado_en) {
                          <ion-button
                            size="small"
                            fill="outline"
                            color="danger"
                            [attr.aria-label]="
                              'Revocar ' +
                              nombreFinalidad(c.finalidad) +
                              ' del ' +
                              fecha(c.otorgado_en)
                            "
                            [disabled]="!habilitado()"
                            (click)="revocar(c)"
                            >Revocar</ion-button
                          >
                        } @else {
                          <span class="ayuda">Sin acción</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <ion-list class="historial-movil">
              @for (c of d.historial.datos; track c.id) {
                <ion-item lines="full"
                  ><ion-label class="ion-text-wrap"
                    ><h3>{{ nombreFinalidad(c.finalidad) }}</h3>
                    <p>{{ estado(c) }} · {{ medios[c.medio] }}</p>
                    <p>{{ fecha(c.otorgado_en) }}</p>
                    <p>{{ edicion(c.aviso_version) }}</p>
                    @if (c.revocado_en) {
                      <p>Revocado: {{ fecha(c.revocado_en) }}</p>
                    }
                    @if (c.otorgado && !c.revocado_en) {
                      <ion-button
                        fill="outline"
                        color="danger"
                        [attr.aria-label]="
                          'Revocar ' + nombreFinalidad(c.finalidad) + ' del ' + fecha(c.otorgado_en)
                        "
                        [disabled]="!habilitado()"
                        (click)="revocar(c)"
                        >Revocar</ion-button
                      >
                    }
                  </ion-label></ion-item
                >
              }
            </ion-list>
          }
          <nav class="paginacion" aria-label="Páginas del historial">
            <ion-button
              fill="outline"
              [disabled]="!puedeConsultar() || ocupado() || cargando() || !cursores().length"
              (click)="anterior()"
              >Anteriores</ion-button
            ><ion-button
              fill="outline"
              [disabled]="
                !puedeConsultar() || ocupado() || cargando() || !d.historial.siguiente_cursor
              "
              (click)="siguiente()"
              >Más antiguas</ion-button
            >
          </nav>
        </section>
      } @else if (!cargando() && !error()) {
        <p>Conéctate con una cuenta que pueda administrar la privacidad del cliente.</p>
      }
      <ion-alert
        [isOpen]="dialogo() !== null"
        [header]="dialogo()?.titulo"
        [message]="dialogo()?.mensaje"
        [buttons]="botones()"
        (didDismiss)="cerrarDialogo($event)"
      /></main
  ></ion-content>`,
})
export class PrivacidadClientePage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly sesion = inject(SessionService);
  private readonly sync = inject(SyncService);
  private readonly ruta = inject(ActivatedRoute);
  readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.paramMap.get('id'),
  });
  readonly datos = signal<PrivacidadClienteRespuesta | null>(null);
  readonly finalidades = FINALIDADES;
  readonly medios: Record<Medio, string> = {
    app: 'En la aplicación',
    verbal: 'Verbal',
    formulario: 'Formulario',
    importado: 'Importado',
  };
  readonly opcionesMedio = (['app', 'verbal', 'formulario', 'importado'] as const).map((clave) => ({
    clave,
    nombre: this.medios[clave],
  }));
  readonly finalidad = signal<Finalidad | ''>('');
  readonly finalidadRetiro = signal<Finalidad | ''>('');
  readonly decision = signal<'si' | 'no' | ''>('');
  readonly medioDecision = signal<Medio | ''>('');
  readonly medioEntrega = signal<Medio | ''>('');
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly requiereConsulta = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly cursores = signal<Array<string | null>>([]);
  private cursor: string | null = null;
  private readonly activa = signal(true);
  private destruido = false;
  private lectura = 0;
  private ultimaIdentidad = '';
  private readonly identidad = computed(() => {
    const p = this.acceso.sesion()?.perfil ?? this.acceso.local();
    return p
      ? JSON.stringify([
          p.usuario.id,
          p.empresa.id,
          p.membresia,
          this.id(),
          this.sesion.contextoActual(),
        ])
      : '';
  });
  readonly puedeConsultar = computed(
    () => this.red.enLinea() && !!this.acceso.sesion() && this.permitido(),
  );
  readonly puedeEditar = computed(
    () => this.puedeConsultar() && this.acceso.permite({ ...CONSULTAR, escritura: true }),
  );
  readonly habilitado = computed(
    () =>
      this.activa() &&
      this.puedeEditar() &&
      !!this.datos() &&
      !this.ocupado() &&
      !this.cargando() &&
      !this.requiereConsulta(),
  );
  readonly nuevos = computed(
    () =>
      this.habilitado() &&
      !!this.datos()?.aviso_vigente &&
      !this.datos()?.cliente.bloqueado_en &&
      !this.datos()?.cliente.anonimizado_en,
  );
  readonly sucio = computed(
    () => !!(this.finalidad() || this.decision() || this.medioDecision() || this.medioEntrega()),
  );
  readonly dialogo = signal<{ titulo: string; mensaje: string; verbo: string } | null>(null);
  private resolver: ((valor: boolean) => void) | null = null;
  readonly botones = computed(() => [
    { text: 'Volver', role: 'cancel' },
    { text: this.dialogo()?.verbo ?? 'Continuar', role: 'confirmar' },
  ]);
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.resolver?.(false);
    });
    effect(() => {
      const clave = this.identidad(),
        permitido = this.permitido(),
        activa = this.activa(),
        enLinea = this.red.enLinea();
      untracked(() => {
        if (clave !== this.ultimaIdentidad || !permitido) {
          this.ultimaIdentidad = clave;
          this.reiniciar();
        }
        if (!enLinea && this.datos()) this.requiereConsulta.set(true);
        if (activa && clave && permitido && enLinea && !this.datos() && !this.cargando())
          void this.cargar();
      });
    });
  }
  private permitido() {
    return (
      this.acceso.permite(CONSULTAR) &&
      this.acceso.permite({ permiso: 'clientes.ver', consulta: true })
    );
  }
  ionViewWillEnter() {
    this.activa.set(true);
  }
  ionViewWillLeave() {
    this.activa.set(false);
    this.reiniciar();
  }
  private vigente(clave: string) {
    return !this.destruido && this.activa() && clave === this.identidad() && this.permitido();
  }
  private limpiarSeleccion() {
    this.finalidad.set('');
    this.decision.set('');
    this.medioDecision.set('');
    this.medioEntrega.set('');
  }
  private reiniciar() {
    this.finalidadRetiro.set('');
    this.lectura++;
    this.datos.set(null);
    this.limpiarSeleccion();
    this.cargando.set(false);
    this.ocupado.set(false);
    this.requiereConsulta.set(false);
    this.error.set('');
    this.mensaje.set('');
    this.cursores.set([]);
    this.cursor = null;
    this.dialogo.set(null);
    this.resolver?.(false);
    this.resolver = null;
  }
  seleccionarFinalidad(v: unknown) {
    if (FINALIDADES.some((f) => f.clave === v)) this.finalidad.set(v as Finalidad);
  }
  seleccionarDecision(v: unknown) {
    if (v === 'si' || v === 'no') this.decision.set(v);
  }
  seleccionarMedio(v: unknown, entrega: boolean) {
    if (this.opcionesMedio.some((m) => m.clave === v))
      (entrega ? this.medioEntrega : this.medioDecision).set(v as Medio);
  }
  actual(f: Finalidad) {
    return this.datos()?.actuales.find((c) => c.finalidad === f) ?? null;
  }
  nombreFinalidad(f: string) {
    return FINALIDADES.find((p) => p.clave === f)?.nombre ?? f;
  }
  estado(c: ConsentimientoClienteRespuesta | null) {
    return !c
      ? 'Sin decisión registrada'
      : c.revocado_en
        ? 'Consentimiento revocado'
        : c.otorgado
          ? 'Consentimiento otorgado'
          : 'No otorgó consentimiento';
  }
  edicion(v: string) {
    return v.startsWith('negocio-') ? `Aviso del negocio · edición ${v.split('-').at(-1)}` : v;
  }
  fecha(v: string) {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: this.datos()?.zona_horaria ?? 'America/Mexico_City',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(v));
  }
  private async cargar(cursor: string | null = null): Promise<boolean> {
    if (!this.activa() || !this.puedeConsultar() || this.cargando() || this.ocupado()) return false;
    const clave = this.identidad(),
      lectura = ++this.lectura;
    this.cargando.set(true);
    this.error.set('');
    try {
      const id = idSchema.parse(this.id());
      const d = await firstValueFrom(
        this.api.request('GET', `/clientes/${id}/privacidad`, privacidadClienteRespuestaSchema, {
          silenciosa: true,
          params: { limit: 50, ...(cursor ? { cursor } : {}) },
        }),
      );
      if (!this.vigente(clave) || lectura !== this.lectura) return false;
      if (d.cliente.id !== id) throw Error('Cliente distinto.');
      this.datos.set(d);
      this.cursor = cursor;
      this.requiereConsulta.set(false);
      return true;
    } catch (e: unknown) {
      if (this.vigente(clave) && lectura === this.lectura) {
        if (e instanceof ApiError && [403, 404].includes(e.status)) this.reiniciar();
        else this.requiereConsulta.set(true);
        this.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo consultar la privacidad. Vuelve a abrir el cliente.',
        );
      }
      return false;
    } finally {
      if (this.vigente(clave) && lectura === this.lectura) this.cargando.set(false);
    }
  }
  async actualizar() {
    if (await this.cargar()) {
      this.cursores.set([]);
      this.mensaje.set('Datos actualizados. Revisa tu selección antes de registrar cambios.');
    }
  }
  async siguiente() {
    const siguiente = this.datos()?.historial.siguiente_cursor,
      previo = this.cursor;
    if (siguiente && (await this.cargar(siguiente))) this.cursores.update((c) => [...c, previo]);
  }
  async anterior() {
    const c = this.cursores();
    if (c.length && (await this.cargar(c.at(-1) ?? null))) this.cursores.set(c.slice(0, -1));
  }
  private confirmar(titulo: string, mensaje: string, verbo: string) {
    if (this.resolver) return Promise.resolve(false);
    this.dialogo.set({ titulo, mensaje, verbo });
    return new Promise<boolean>((r) => (this.resolver = r));
  }
  cerrarDialogo(e: CustomEvent<{ role?: string }>) {
    this.dialogo.set(null);
    const r = this.resolver;
    this.resolver = null;
    r?.(e.detail.role === 'confirmar');
  }
  async puedeSalir() {
    return (
      !this.ocupado() &&
      (!this.sucio() ||
        this.confirmar(
          'Descartar selección',
          'La selección que no registraste se perderá al salir.',
          'Descartar selección',
        ))
    );
  }
  private async accion(
    sufijo: string,
    body: unknown,
    titulo: string,
    detalle: string,
    mensaje: string,
    limpiar = false,
  ) {
    const clave = this.identidad(),
      anterior = this.datos();
    if (!this.habilitado() || !anterior || !(await this.confirmar(titulo, detalle, titulo))) return;
    if (!this.vigente(clave) || !this.habilitado() || this.datos() !== anterior) return;
    this.ocupado.set(true);
    this.error.set('');
    this.mensaje.set('');
    try {
      const d = await firstValueFrom(
        this.api.request(
          'POST',
          `/clientes/${anterior.cliente.id}/privacidad/${sufijo}`,
          privacidadClienteRespuestaSchema,
          { body, silenciosa: true },
        ),
      );
      if (!this.vigente(clave)) return;
      if (d.cliente.id !== anterior.cliente.id || d.cliente.version < anterior.cliente.version)
        throw Error('Respuesta distinta.');
      this.datos.set(d);
      this.cursor = null;
      this.cursores.set([]);
      this.requiereConsulta.set(false);
      if (limpiar) this.limpiarSeleccion();
      if (sufijo === 'entrega') this.medioEntrega.set('');
      this.mensaje.set(mensaje);
      this.sync.sincronizarAhora();
    } catch (e: unknown) {
      if (this.vigente(clave)) {
        if (e instanceof ApiError && [403, 404].includes(e.status)) {
          this.reiniciar();
          this.error.set(e.message);
        } else {
          this.requiereConsulta.set(true);
          this.error.set(
            e instanceof ApiError && e.code === 'VERSION_CONFLICT'
              ? 'El cliente o aviso cambió. Tu selección se conserva; actualiza los datos antes de continuar.'
              : 'No se pudo confirmar el cambio. Tu selección se conserva; actualiza los datos antes de reintentar.',
          );
        }
      }
    } finally {
      if (this.vigente(clave)) this.ocupado.set(false);
    }
  }
  async entregar() {
    const d = this.datos(),
      medio = this.medioEntrega();
    if (!this.nuevos() || !d?.aviso_vigente || !medio) return;
    await this.accion(
      'entrega',
      { version: d.cliente.version, aviso_version_id: d.aviso_vigente.id, medio },
      'Registrar entrega',
      'Confirma que la persona recibió el aviso publicado por el medio seleccionado. Esto no registra consentimiento.',
      'Entrega registrada. No se modificaron los consentimientos.',
    );
  }
  async registrar() {
    const d = this.datos(),
      finalidad = this.finalidad(),
      decision = this.decision(),
      medio = this.medioDecision();
    if (!this.nuevos() || !d?.aviso_vigente || !finalidad || !decision || !medio) return;
    await this.accion(
      'consentimientos',
      {
        cliente_version: d.cliente.version,
        aviso_version_id: d.aviso_vigente.id,
        finalidad,
        otorgado: decision === 'si',
        medio,
      },
      'Registrar decisión',
      `${this.nombreFinalidad(finalidad)}: ${decision === 'si' ? 'otorgó consentimiento' : 'no otorgó consentimiento'}. Confirma que corresponde a lo indicado por la persona.`,
      'Decisión registrada. Se conservaron las anteriores.',
      true,
    );
  }
  async revocar(c: ConsentimientoClienteRespuesta) {
    const d = this.datos();
    if (!d || !c.otorgado || c.revocado_en) return;
    await this.accion(
      `consentimientos/${c.id}/revocar`,
      { cliente_version: d.cliente.version, version: c.version },
      'Revocar consentimiento',
      `Se registrará el retiro para ${this.nombreFinalidad(c.finalidad)}. La autorización original se conserva; una decisión posterior no se modifica.`,
      'Consentimiento revocado. La evidencia se conservó.',
    );
  }
  async oponerse() {
    const d = this.datos();
    if (!d?.cliente.acepta_contacto) return;
    await this.accion(
      'oposicion',
      { version: d.cliente.version },
      'Retirar contacto',
      'Se detendrán los mensajes de seguimiento y cobro para este cliente. No se enviará ningún mensaje al confirmar.',
      'Contacto retirado. No se generarán nuevos recordatorios de cobro.',
    );
  }
  elegirRetiro(valor: unknown) {
    this.finalidadRetiro.set(
      FINALIDADES.some((f) => f.clave === valor) ? (valor as Finalidad) : '',
    );
  }
  async bloquear() {
    const c = this.datos()?.cliente;
    if (!c || c.bloqueado_en || c.anonimizado_en) return;
    await this.accion(
      'bloquear',
      { version: c.version },
      'Bloquear cliente',
      'Se retirará al cliente de listas, seguimiento y documentos operativos. Se conservarán las ventas, los pagos y los saldos. Esta acción no anonimiza sus datos.',
      'Cliente bloqueado. Ventas y saldos conservados.',
    );
  }
  async revocarFinalidad() {
    const c = this.datos()?.cliente,
      finalidad = this.finalidadRetiro();
    if (!c || !finalidad) return;
    await this.accion(
      'revocar-finalidad',
      { version: c.version, finalidad },
      'Revocar finalidad',
      `Se retirarán las autorizaciones de ${this.nombreFinalidad(finalidad)}. Las decisiones originales se conservan.`,
      'Finalidad revocada. Evidencia conservada.',
    );
  }
}
