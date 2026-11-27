import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ScrollingModule } from '@angular/cdk/scrolling';
import {
  IonButton,
  IonContent,
  IonItem,
  IonList,
  IonSegment,
  IonSegmentButton,
  IonLabel,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { avisoBandejaSchema, avisosListaSchema, type AvisoBandeja } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { AvisosService } from '../../core/avisos.service.js';
import {
  AvisosGuardados,
  type CopiaAvisos,
  type EstadoAvisos,
} from '../../data/avisos-guardados.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-aviso-fila',
  imports: [IonItem, IonButton, RouterLink],
  template: `<ion-item role="listitem"
    ><article [attr.data-id]="aviso().id">
      <div class="cabecera-aviso">
        <h2>{{ aviso().titulo }}</h2>
        @if (!aviso().leida_en) {
          <span class="sin-leer">No leída</span>
        }
      </div>
      <p>{{ aviso().cuerpo }}</p>
      <p>
        <time [attr.datetime]="aviso().creado_en">{{ fecha() }}</time>
        @if (aviso().leida_en) {
          <span> · Leída</span>
        }
      </p>
      <div class="acciones">
        @if (!aviso().leida_en) {
          <ion-button
            fill="outline"
            [disabled]="ocupada() || !enLinea()"
            (click)="leer.emit(aviso())"
            >Marcar leída</ion-button
          >
        }
        @if (destino()) {
          <a [routerLink]="destino()">Revisar</a>
        }
      </div>
    </article></ion-item
  >`,
  styles: `
    :host {
      display: block;
    }
    ion-item {
      height: 100%;
      --padding-start: 16px;
      --inner-padding-end: 16px;
    }
    article {
      width: 100%;
      padding-block: 16px;
    }
    .cabecera-aviso {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin-bottom: 8px;
    }
    .sin-leer {
      padding: 2px 8px;
      border-radius: 6px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-12);
    }
    h2 {
      overflow-wrap: anywhere;
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
      margin: 0;
    }
    p {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
      margin: 0 0 8px;
      white-space: normal;
      line-height: 1.45;
    }
    .acciones {
      display: flex;
      gap: 16px;
      align-items: center;
      flex-wrap: wrap;
    }
    a {
      min-height: 44px;
      display: inline-flex;
      align-items: center;
    }
    ion-button {
      min-height: 44px;
      margin: 0;
      --box-shadow: none;
    }
  `,
})
export class AvisoFilaComponent {
  readonly aviso = input.required<AvisoBandeja>();
  readonly fecha = input.required<string>();
  readonly destino = input<string | null>(null);
  readonly ocupada = input(false);
  readonly enLinea = input(false);
  readonly leer = output<AvisoBandeja>();
}
@Component({
  selector: 'nu-notificaciones',
  imports: [
    RouterLink,
    ScrollingModule,
    IonButton,
    IonContent,
    IonList,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    AvisoFilaComponent,
    EsqueletoListaComponent,
  ],
  templateUrl: './notificaciones.page.html',
  styleUrl: './notificaciones.page.css',
})
export class NotificacionesPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly preferencias = inject(PreferenciasService);
  private readonly avisos = inject(AvisosService);
  private readonly visible = signal(false);
  private readonly revision = signal(0);
  private destruida = false;
  private cache: AvisosGuardados | undefined;
  private lecturaRevocada = false;
  readonly probando = signal(false);
  readonly mensajePrueba = signal('');
  readonly estado = signal<EstadoAvisos>('todas');
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly cursor = computed(() => this.cursores().at(-1) ?? null);
  readonly copia = signal<CopiaAvisos | null>(null);
  readonly cargando = signal(false);
  readonly marcando = signal<string | null>(null);
  readonly error = signal('');
  readonly zona = signal('America/Mexico_City');
  readonly ascendente = signal(false);
  readonly filas = computed(() =>
    [...(this.copia()?.lista.datos ?? [])].sort(
      (a, b) => (this.ascendente() ? 1 : -1) * a.creado_en.localeCompare(b.creado_en),
    ),
  );
  readonly alto = computed(() => (this.preferencias.texto() === 'grande' ? 268 : 232));
  private referencia: ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']> =
    null;
  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destruida = true));
    effect((limpiar) => {
      this.revision();
      const visible = this.visible(),
        ref = this.acceso.sesion() ?? this.acceso.local(),
        enLinea = this.red.enLinea(),
        estado = this.estado(),
        cursor = this.cursor(),
        permite = this.acceso.permite({ consulta: true });
      const cambio = ref !== this.referencia;
      this.referencia = ref;
      this.cache = undefined;
      this.error.set('');
      this.cargando.set(false);
      this.lecturaRevocada = false;
      this.marcando.set(null);
      if (cambio || !visible || !permite) this.copia.set(null);
      if (!visible || !ref || !permite) return;
      let vivo = true,
        retirar: (() => void) | undefined,
        c: AvisosGuardados | undefined,
        bloqueado = false;
      const vigente = () =>
        vivo && !this.destruida && (this.acceso.sesion() ?? this.acceso.local()) === ref;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      this.cargando.set(true);
      void this.dispositivo
        .abrir()
        .then(async (datos) => {
          const ambito = datos.actual();
          if (!vigente() || !ambito) return;
          c = await AvisosGuardados.abrir(datos, ambito);
          if (!vigente()) return;
          this.cache = c;
          this.zona.set(
            (await datos.base.meta.get('empresa:zona_horaria'))?.valor ?? 'America/Mexico_City',
          );
          const guardada = await c.leer(estado, cursor);
          if (!vigente()) return;
          this.copia.set(guardada);
          retirar = c.observar(
            estado,
            cursor,
            (copia) => {
              if (vigente() && !bloqueado && !this.lecturaRevocada) this.copia.set(copia);
            },
            () => {
              if (vigente() && !bloqueado && !this.lecturaRevocada) {
                this.copia.set(null);
                this.error.set('No se pudo leer la copia. Conéctate y actualiza la bandeja.');
              }
            },
          );
          if (enLinea && this.acceso.sesion()) {
            const ticket = await c.iniciar(estado, cursor),
              q = { estado, limit: '50', ...(cursor ? { cursor } : {}) };
            const r = await firstValueFrom(
              this.api.request('GET', '/notificaciones', avisosListaSchema, {
                params: q,
                silenciosa: true,
              }),
            );
            if (vigente() && datos.vigente(ambito)) {
              await c.guardar(estado, cursor, r, ticket);
              if (vigente()) this.error.set('');
            }
          }
        })
        .catch(async (e: unknown) => {
          if (!vigente()) return;
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            bloqueado = true;
            retirar?.();
            this.copia.set(null);
            await c?.retirar().catch(() => undefined);
            if (vigente()) this.error.set('Tu acceso cambió. Vuelve a Inicio y revisa tu cuenta.');
          } else
            this.error.set(
              'No se pudo actualizar la bandeja. Revisa tu conexión y vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente()) this.cargando.set(false);
        });
    });
  }
  ionViewWillEnter() {
    this.visible.set(true);
    this.revision.update((n) => n + 1);
  }
  ionViewWillLeave() {
    this.visible.set(false);
  }
  actualizar() {
    if (!this.cargando()) this.revision.update((n) => n + 1);
  }
  async probar() {
    if (!this.red.enLinea() || this.probando() || this.cargando()) return;
    this.probando.set(true);
    this.mensajePrueba.set('');
    this.error.set('');
    try {
      let avisoNavegador = false;
      if (typeof Notification !== 'undefined') {
        let perm = Notification.permission;
        if (perm === 'default') {
          try {
            perm = await Notification.requestPermission();
          } catch {
            // Ignorar rechazo de permiso del navegador
          }
        }
        if (perm === 'granted') {
          try {
            if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
              const reg = await navigator.serviceWorker.ready;
              await reg.showNotification('Aviso de prueba de Núcleo', {
                body: 'Las notificaciones están funcionando correctamente en este dispositivo.',
                icon: '/assets/icon/monograma.svg',
                badge: '/assets/icon/monograma.svg',
                data: { ruta: '/notificaciones' },
              });
              avisoNavegador = true;
            } else {
              new Notification('Aviso de prueba de Núcleo', {
                body: 'Las notificaciones están funcionando correctamente en este dispositivo.',
                icon: '/assets/icon/monograma.svg',
              });
              avisoNavegador = true;
            }
          } catch {
            // Continuar con aviso del servidor
          }
        }
      }

      await firstValueFrom(
        this.api.request('POST', '/notificaciones/probar', avisoBandejaSchema, {
          silenciosa: true,
        }),
      );

      this.actualizar();
      const avisoTexto = avisoNavegador
        ? 'Notificación de prueba enviada y mostrada en pantalla.'
        : 'Notificación de prueba creada en tu bandeja.';
      this.mensajePrueba.set(avisoTexto);
      this.avisos.mostrarMensaje(avisoTexto, { duracionMs: 4000 });
    } catch {
      this.error.set(
        'No se pudo enviar la notificación de prueba. Revisa tu conexión y vuelve a intentar.',
      );
    } finally {
      this.probando.set(false);
    }
  }
  filtrar(valor: unknown) {
    if ((valor === 'todas' || valor === 'no_leidas') && valor !== this.estado()) {
      this.copia.set(null);
      this.estado.set(valor);
      this.cursores.set([null]);
    }
  }
  anteriores() {
    const siguiente = this.copia()?.lista.siguiente_cursor;
    if (siguiente && !this.cargando()) {
      this.copia.set(null);
      this.cursores.update((a) => [...a, siguiente]);
    }
  }
  recientes() {
    if (this.cursores().length > 1 && !this.cargando()) {
      this.copia.set(null);
      this.cursores.update((a) => a.slice(0, -1));
    }
  }
  destino(a: AvisoBandeja) {
    const requisito =
      a.destino === 'cobranza'
        ? { permiso: 'cobranza.ver' as const, capacidad: 'ventas' as const, consulta: true }
        : a.destino === 'tareas'
          ? { permiso: 'crm.tareas' as const, capacidad: 'crm_avanzado' as const, consulta: true }
          : a.destino === 'ajustes/plan'
            ? { permiso: 'plan.administrar' as const }
            : {};
    return this.acceso.permite(requisito) ? '/' + a.destino : null;
  }
  fecha(valor: string) {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.zona(),
    }).format(new Date(valor));
  }
  async leer(aviso: AvisoBandeja) {
    const cache = this.cache,
      ref = this.acceso.sesion() ?? this.acceso.local();
    if (!cache || !this.red.enLinea() || this.marcando() || this.cargando()) return;
    this.marcando.set(aviso.id);
    this.error.set('');
    const vigente = () =>
      !this.destruida &&
      this.cache === cache &&
      (this.acceso.sesion() ?? this.acceso.local()) === ref;
    try {
      const r = await firstValueFrom(
        this.api.request('PATCH', `/notificaciones/${aviso.id}/leer`, avisoBandejaSchema, {
          body: { version: aviso.version },
          silenciosa: true,
        }),
      );
      if (vigente()) await cache.adoptarLectura(r);
    } catch (e: unknown) {
      if (vigente()) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          this.lecturaRevocada = true;
          this.copia.set(null);
          await cache.retirar().catch(() => undefined);
          if (vigente()) this.error.set('Tu acceso cambió. Vuelve a Inicio y revisa tu cuenta.');
        } else
          this.error.set(
            e instanceof ApiError && e.status === 409
              ? 'El aviso cambió. Actualiza la bandeja antes de marcarlo.'
              : 'No se pudo confirmar la lectura. Actualiza la bandeja y vuelve a intentar.',
          );
      }
    } finally {
      if (vigente()) this.marcando.set(null);
    }
  }
  identificar(_i: number, a: AvisoBandeja) {
    return a.id;
  }
}
