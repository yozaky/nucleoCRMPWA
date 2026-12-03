import { DOCUMENT } from '@angular/common';
import { VistaTabla } from '../../shared/vista-tabla.js';
import {
  Component,
  DestroyRef,
  InjectionToken,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import {
  IonAvatar,
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  compararImportes,
  formatearImporte,
  idSchema,
  recordatorioCobroSchema,
  recordatorioCobroRespuestaSchema,
  recordatoriosCobroListaSchema,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { fechaCobranza } from './presentacion-cobranza.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
type Lista = ReturnType<typeof recordatoriosCobroListaSchema.parse>;
type Cobro = Lista['datos'][number];
const CONSULTAR = { permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true } as const;
const ATENDER = { permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true } as const;
export const ABRIR_WHATSAPP_COBRO = new InjectionToken<(url: string) => void>(
  'ABRIR_WHATSAPP_COBRO',
  {
    factory: () => {
      const documento = inject(DOCUMENT);
      return (url) => {
        if (!documento.defaultView) throw new Error('No hay navegador disponible.');
        documento.defaultView.location.assign(url);
      };
    },
  },
);
@Component({
  selector: 'nu-cobros-hoy',
  imports: [
    RouterLink,
    IonAvatar,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonModal,
    IonSegment,
    IonSegmentButton,
    EsqueletoListaComponent,
    MotionModalDirective,
  ],
  styleUrl: './cobranza.css',
  styles: `
    .encabezado {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-16);
      align-items: center;
      justify-content: space-between;
      margin-block-end: var(--nu-space-16);
    }
    .importe {
      margin-inline-start: var(--nu-space-12);
    }
    .tipo {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .vencida {
      color: var(--nu-danger);
    }
    .texto-mensaje {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-height: 1.5;
      padding: 16px;
      margin: 0;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
      border-radius: 12px;
    }
    [role='alert'] {
      color: var(--nu-danger);
    }
    .acciones-mensaje {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-12);
      align-items: center;
    }
  `,
  template: `<ion-content
      ><main>
        <a class="volver" routerLink="/cobranza">
          <ion-icon name="chevron-back-outline" aria-hidden="true" />
          <span>{{ textos.volver }}</span>
        </a>
        <div class="encabezado">
          <div>
            <h1>Cobros de hoy</h1>
            <p class="ayuda subtitulo">
              Revisa los avisos de cobro y el mensaje para cada cliente.
            </p>
          </div>
          <ion-button
            fill="outline"
            [disabled]="cargando() || !puedeConsultar()"
            (click)="actualizar()"
            >Sincronizar</ion-button
          >
        </div>
        <ion-input
          label="Buscar cliente o folio"
          labelPlacement="stacked"
          fill="outline"
          type="search"
          [maxlength]="200"
          [debounce]="300"
          [value]="q()"
          (ionInput)="buscar($event.detail.value ?? '')"
        />
        <ion-segment
          aria-label="Estado de los recordatorios"
          [value]="vista()"
          (ionChange)="cambiarVista($event.detail.value)"
          ><ion-segment-button value="pendientes">Pendientes</ion-segment-button
          ><ion-segment-button value="enviados">Confirmados</ion-segment-button></ion-segment
        >
        @if (!red.enLinea() || !acceso.sesion()) {
          <p role="status">Conéctate para consultar los recordatorios y comprobar el contacto.</p>
        }
        @if (error(); as mensaje) {
          <div role="alert">
            <p>{{ mensaje }}</p>
            <ion-button fill="outline" [disabled]="cargando()" (click)="actualizar()"
              >Reintentar</ion-button
            >
          </div>
        }
        @if (aviso()) {
          <p role="status">{{ aviso() }}</p>
        }
        @if (cargando()) {
          <nu-esqueleto-lista />
        }
        @if (datos(); as lista) {
          <p class="ayuda">
            Avisos del {{ fecha(lista.fecha) }}. Se muestran notas con deuda y contacto vigentes.
          </p>
          <p role="status">
            {{ lista.datos.length }}
            {{ lista.datos.length === 1 ? 'recordatorio' : 'recordatorios' }} en esta página
          </p>
          @if (!tabla()) {
            <div class="movil">
              <ion-list>
                @for (r of lista.datos; track r.id) {
                  <ion-item [button]="true" [detail]="true" (click)="ver(r)"
                    ><ion-avatar slot="start" aria-hidden="true">{{
                      iniciales(r.cliente_nombre)
                    }}</ion-avatar
                    ><ion-label
                      ><h2>{{ r.cliente_nombre }}</h2>
                      <p>{{ r.nota_folio }} · {{ fecha(r.fecha_vencimiento) }}</p>
                      <p class="tipo" [class.vencida]="r.tipo === 'vencida'">
                        {{ estado(r) }}
                      </p></ion-label
                    ><span slot="end" class="numero importe">{{
                      importe(r.saldo, r.moneda)
                    }}</span></ion-item
                  >
                }
              </ion-list>
            </div>
          } @else {
            <div class="escritorio" tabindex="0" role="region" aria-label="Recordatorios de cobro">
              <table>
                <caption>
                  Recordatorios de esta página
                </caption>
                <thead>
                  <tr>
                    <th [attr.aria-sort]="direccion('cliente_nombre')">
                      <button (click)="ordenar('cliente_nombre')">Cliente</button>
                    </th>
                    <th>Nota y vencimiento</th>
                    <th>Estado</th>
                    <th class="numero" [attr.aria-sort]="direccion('saldo')">
                      <button (click)="ordenar('saldo')">Saldo</button>
                    </th>
                    <th>Mensaje</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of ordenados(); track r.id) {
                    <tr>
                      <td>{{ r.cliente_nombre }}</td>
                      <td>
                        {{ r.nota_folio }}<br /><span class="ayuda">{{
                          fecha(r.fecha_vencimiento)
                        }}</span>
                      </td>
                      <td [class.vencida]="r.tipo === 'vencida'">{{ estado(r) }}</td>
                      <td class="numero">{{ importe(r.saldo, r.moneda) }}</td>
                      <td>
                        <ion-button
                          fill="clear"
                          [attr.aria-label]="
                            'Ver mensaje de ' + r.cliente_nombre + ', ' + r.nota_folio
                          "
                          (click)="ver(r)"
                          >Ver mensaje</ion-button
                        >
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @if (!lista.datos.length) {
            <p>No hay recordatorios con estos filtros. Toca Sincronizar para comprobar cambios.</p>
          }
        }
        @if (cursores().length > 1 || datos()?.siguiente_cursor) {
          <div class="acciones">
            <ion-button
              fill="outline"
              [disabled]="cargando() || cursores().length < 2 || !puedeConsultar()"
              (click)="anterior()"
              >Anterior</ion-button
            ><ion-button
              fill="outline"
              [disabled]="cargando() || !datos()?.siguiente_cursor || !puedeConsultar()"
              (click)="avanzar()"
              >Siguiente</ion-button
            >
          </div>
        }
      </main></ion-content
    >
    @if (seleccion(); as r) {
      <ion-modal
        nuMotionModal
        class="nu-modal-compacto"
        [isOpen]="true"
        aria-label="Mensaje de cobro"
        (didDismiss)="cerrarSi(r.id)"
        ><ng-template>
          <header class="nu-modal-cabecera">
            <div class="nu-modal-titulo-bloque">
              <span class="nu-modal-icono nu-modal-icono-alerta" aria-hidden="true">
                <ion-icon name="notifications-outline" />
              </span>
              <div>
                <h2 class="nu-modal-titulo">Mensaje de cobro</h2>
                <p class="nu-modal-subtitulo">{{ r.cliente_nombre }} · {{ r.nota_folio }}</p>
              </div>
            </div>
            <button
              type="button"
              class="nu-modal-cerrar"
              aria-label="Cerrar"
              (click)="cerrarMensaje()"
            >
              <ion-icon name="close-outline" aria-hidden="true" />
            </button>
          </header>
          <ion-content
            ><section class="nu-modal-cuerpo">
              <div class="nu-modal-seccion">
                <p class="ayuda" [class.vencida]="r.tipo === 'vencida'">{{ estado(r) }}</p>
                <dl class="datos">
                  <dt>Vencimiento</dt>
                  <dd>{{ fecha(r.fecha_vencimiento) }}</dd>
                  <dt>Saldo actual al consultar</dt>
                  <dd class="numero">{{ importe(r.saldo, r.moneda) }}</dd>
                </dl>
              </div>
              <div class="nu-modal-seccion">
                <p class="texto-mensaje">{{ r.mensaje_sugerido }}</p>
                @if (puedeAtender()) {
                  <p class="ayuda">
                    Se abrirá el chat con el mensaje actualizado. Revisa el texto y envíalo desde
                    WhatsApp.
                  </p>
                  <div class="acciones-mensaje">
                    <ion-button [disabled]="ocupado() !== null" (click)="abrirWhatsapp()">
                      <ion-icon name="logo-whatsapp" slot="start" aria-hidden="true" />
                      {{ ocupado() === 'whatsapp' ? 'Preparando mensaje…' : 'Enviar por WhatsApp' }}
                    </ion-button>
                    <ion-button
                      fill="outline"
                      [disabled]="ocupado() !== null"
                      (click)="confirmarEnvio()"
                      >{{
                        ocupado() === 'confirmar' ? 'Registrando…' : 'Marcar enviado'
                      }}</ion-button
                    >
                  </div>
                  <p class="ayuda">Marca el aviso solo después de enviar el mensaje en WhatsApp.</p>
                } @else if (r.estado === 'enviado') {
                  <p class="ayuda">
                    El envío fue confirmado manualmente. No se verifica la recepción.
                  </p>
                }
                @if (errorOperacion()) {
                  <p role="alert">{{ errorOperacion() }}</p>
                  <ion-button fill="outline" (click)="actualizar()">Sincronizar</ion-button>
                }
              </div>
              <div class="nu-modal-seccion acciones-mensaje">
                <a
                  [routerLink]="['/cobranza/clientes', r.cliente_id]"
                  [queryParams]="{ moneda: r.moneda ?? 'MXN' }"
                  >Ver estado de cuenta</a
                >
                @if (acceso.permite(atender)) {
                  <a href="" (click)="registrarCobro($event, r)">{{ textos.registrar }}</a>
                }
              </div>
            </section></ion-content
          >
        </ng-template></ion-modal
      >
    }`,
})
export class CobrosHoyPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly textos = TEXTOS_INTERFAZ.cobranza;
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  readonly atender = ATENDER;
  private readonly api = inject(ApiClient);
  private readonly documento = inject(DOCUMENT);
  private readonly navegar = inject(ABRIR_WHATSAPP_COBRO);
  private readonly modales = inject(ModalFormularioService);
  readonly q = signal('');
  readonly vista = signal<'pendientes' | 'enviados'>('pendientes');
  readonly cursores = signal<Array<string | null>>([null]);
  readonly datos = signal<Lista | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly errorOperacion = signal('');
  readonly seleccion = signal<Cobro | null>(null);
  readonly ocupado = signal<'whatsapp' | 'confirmar' | null>(null);
  private readonly activa = signal(true);
  private readonly revision = signal(0);
  private secuencia = 0;
  private destruido = false;
  readonly importe = formatearImporte;
  readonly fecha = fechaCobranza;
  readonly iniciales = (n: string) =>
    n
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();
  readonly puedeConsultar = computed(
    () =>
      this.activa() &&
      this.red.enLinea() &&
      !!this.acceso.sesion() &&
      this.acceso.permite(CONSULTAR),
  );
  readonly puedeAtender = computed(
    () =>
      this.puedeConsultar() &&
      this.acceso.permite(ATENDER) &&
      ['pendiente', 'notificado'].includes(this.seleccion()?.estado ?? ''),
  );
  readonly orden = signal<'cliente_nombre' | 'saldo'>('cliente_nombre');
  readonly descendente = signal(false);
  readonly ordenados = computed(() =>
    [...(this.datos()?.datos ?? [])].sort(
      (a, b) =>
        (this.orden() === 'saldo'
          ? compararImportes(a.saldo, b.saldo)
          : a.cliente_nombre.localeCompare(b.cliente_nombre, 'es-MX')) *
          (this.descendente() ? -1 : 1) || a.id.localeCompare(b.id),
    ),
  );
  private readonly contextoLectura = computed(() =>
    JSON.stringify([
      this.acceso.sesion(),
      this.red.enLinea(),
      this.activa(),
      this.q(),
      this.vista(),
      this.cursores(),
      this.revision(),
    ]),
  );
  constructor() {
    const eventos = inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.activa.set(false);
        this.cerrarMensaje();
      }
    });
    const visible = () => {
      if (this.documento.visibilityState === 'visible' && this.activa() && this.red.enLinea())
        this.actualizar();
    };
    this.documento.addEventListener('visibilitychange', visible);
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.cerrarMensaje();
      eventos.unsubscribe();
      this.documento.removeEventListener('visibilitychange', visible);
    });
    effect((limpiar) => {
      const contexto = this.contextoLectura(),
        cursor = this.cursores().at(-1),
        sesion = this.acceso.sesion();
      this.cerrarMensaje();
      this.datos.set(null);
      this.error.set('');
      this.cargando.set(false);
      if (!this.puedeConsultar()) return;
      this.cargando.set(true);
      let vigente = true;
      const s = this.api
        .request('GET', '/recordatorios-cobro', recordatoriosCobroListaSchema, {
          silenciosa: true,
          params: {
            limit: 50,
            ...(this.q() ? { q: this.q() } : {}),
            ...(cursor ? { cursor } : {}),
            ...(this.vista() === 'enviados' ? { estado: 'enviado' } : {}),
          },
        })
        .subscribe({
          next: (d) => {
            if (!vigente || this.destruido || contexto !== this.contextoLectura()) return;
            if (d.datos.some((r) => r.empresa_id !== sesion?.perfil.empresa.id)) {
              this.error.set('Los avisos no corresponden a este negocio. Actualiza tu sesión.');
              this.cargando.set(false);
              return;
            }
            this.datos.set(d);
            this.cargando.set(false);
          },
          error: (e: unknown) => {
            if (vigente && contexto === this.contextoLectura()) {
              this.error.set(
                e instanceof ApiError
                  ? e.message
                  : 'No se pudieron consultar los recordatorios. Vuelve a intentar.',
              );
              this.cargando.set(false);
            }
          },
        });
      limpiar(() => {
        vigente = false;
        s.unsubscribe();
      });
    });
  }
  estado(r: Cobro) {
    return r.estado === 'enviado'
      ? 'Envío confirmado'
      : r.tipo === 'antes'
        ? 'Por vencer'
        : r.tipo === 'vence_hoy'
          ? 'Vence hoy'
          : 'Vencida';
  }
  ionViewWillEnter() {
    this.activa.set(true);
    this.actualizar();
  }
  ionViewWillLeave() {
    this.activa.set(false);
    this.cerrarMensaje();
  }
  actualizar(conservarAviso = false) {
    this.cerrarMensaje();
    if (!conservarAviso) this.aviso.set('');
    this.revision.update((n) => n + 1);
  }
  buscar(q: string) {
    this.cerrarMensaje();
    this.cursores.set([null]);
    this.q.set(q);
  }
  cambiarVista(v: unknown) {
    if (v === 'pendientes' || v === 'enviados') {
      this.cerrarMensaje();
      this.cursores.set([null]);
      this.vista.set(v);
    }
  }
  avanzar() {
    const c = this.datos()?.siguiente_cursor;
    if (c && !this.cargando() && this.puedeConsultar()) {
      this.cerrarMensaje();
      this.cursores.update((v) => [...v, c]);
    }
  }
  anterior() {
    if (this.cursores().length > 1 && !this.cargando()) {
      this.cerrarMensaje();
      this.cursores.update((v) => v.slice(0, -1));
    }
  }
  ordenar(c: 'cliente_nombre' | 'saldo') {
    this.descendente.set(this.orden() === c ? !this.descendente() : false);
    this.orden.set(c);
  }
  direccion(c: 'cliente_nombre' | 'saldo') {
    return this.orden() === c ? (this.descendente() ? 'descending' : 'ascending') : 'none';
  }
  ver(r: Cobro) {
    const actual = this.datos()?.datos.find((f) => f.id === r.id);
    if (!actual || !this.puedeConsultar()) return;
    this.cerrarMensaje();
    this.seleccion.set(actual);
  }
  cerrarSi(id: string) {
    if (this.seleccion()?.id === id) this.cerrarMensaje();
  }
  cerrarMensaje() {
    this.secuencia++;
    this.seleccion.set(null);
    this.ocupado.set(null);
    this.errorOperacion.set('');
  }
  async registrarCobro(evento: Event, recordatorio: Cobro) {
    evento.preventDefault();
    this.cerrarMensaje();
    if (await this.modales.abrirPago(recordatorio.cliente_id, recordatorio.moneda ?? 'MXN'))
      this.actualizar();
  }
  private contextoAccion() {
    const r = this.seleccion();
    return JSON.stringify([this.contextoLectura(), r?.id, r?.version]);
  }
  async abrirWhatsapp() {
    const r = this.seleccion();
    if (!r || !this.puedeAtender() || this.ocupado()) return;
    const secuencia = this.secuencia,
      contexto = this.contextoAccion(),
      vigente = () =>
        !this.destruido &&
        secuencia === this.secuencia &&
        contexto === this.contextoAccion() &&
        this.puedeAtender();
    this.ocupado.set('whatsapp');
    this.errorOperacion.set('');
    try {
      const f = await firstValueFrom(
        this.api.request(
          'POST',
          `/recordatorios-cobro/${idSchema.parse(r.id)}/whatsapp`,
          recordatorioCobroRespuestaSchema,
          { body: { version: r.version }, silenciosa: true },
        ),
      );
      if (!vigente()) return;
      if (
        f.id !== r.id ||
        f.empresa_id !== r.empresa_id ||
        f.cliente_id !== r.cliente_id ||
        f.nota_venta_id !== r.nota_venta_id ||
        f.version !== r.version ||
        !['pendiente', 'notificado'].includes(f.estado) ||
        !f.enlace_whatsapp
      )
        throw new Error('Respuesta de otro aviso.');
      this.seleccion.set(f);
      this.datos.update((d) =>
        d ? { ...d, datos: d.datos.map((x) => (x.id === f.id ? f : x)) } : null,
      );
      this.navegar(f.enlace_whatsapp);
    } catch (e) {
      if (vigente())
        this.errorOperacion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo preparar el mensaje. Actualiza los avisos antes de abrir WhatsApp.',
        );
    } finally {
      if (!this.destruido && secuencia === this.secuencia && contexto === this.contextoAccion())
        this.ocupado.set(null);
    }
  }
  async confirmarEnvio() {
    const r = this.seleccion();
    if (!r || !this.puedeAtender() || this.ocupado()) return;
    const secuencia = this.secuencia,
      contexto = this.contextoAccion(),
      vigente = () =>
        !this.destruido &&
        secuencia === this.secuencia &&
        contexto === this.contextoAccion() &&
        this.puedeAtender();
    this.ocupado.set('confirmar');
    this.errorOperacion.set('');
    try {
      const f = await firstValueFrom(
        this.api.request(
          'POST',
          `/recordatorios-cobro/${idSchema.parse(r.id)}/marcar-enviado`,
          recordatorioCobroSchema,
          { body: { version: r.version }, silenciosa: true },
        ),
      );
      if (!vigente()) return;
      if (
        f.id !== r.id ||
        f.empresa_id !== r.empresa_id ||
        f.cliente_id !== r.cliente_id ||
        f.nota_venta_id !== r.nota_venta_id ||
        f.estado !== 'enviado' ||
        f.version !== r.version + 1
      )
        throw new Error('No se pudo comprobar la confirmación.');
      this.aviso.set('Se registró tu confirmación de envío.');
      this.actualizar(true);
    } catch (e) {
      if (vigente())
        this.errorOperacion.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo confirmar el cambio. Actualiza los avisos para comprobar su estado.',
        );
    } finally {
      if (!this.destruido && secuencia === this.secuencia && contexto === this.contextoAccion())
        this.ocupado.set(null);
    }
  }
}
