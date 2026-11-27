import { Component, DestroyRef, computed, effect, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { liveQuery } from 'dexie';
import { tareaSchema, type Tarea } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';
import { RippleOneUiDirective } from '../../shared/motion-ui.js';
import { CrmComandos } from '../crm/crm-comandos.js';
import { NuevaTareaModalComponent } from './nueva-tarea-modal.component.js';

interface TareaInicioItem {
  tarea: Tarea;
  sinEnviar: boolean;
  completada: boolean;
}

function formatearDiferenciaTiempo(ms: number): string {
  const abs = Math.abs(ms);
  const totalSeg = Math.floor(abs / 1000);
  const dias = Math.floor(totalSeg / 86400);
  const horas = Math.floor((totalSeg % 86400) / 3600);
  const mins = Math.floor((totalSeg % 3600) / 60);
  const segs = totalSeg % 60;

  if (dias > 0) return `${dias} d ${horas} h`;
  if (horas > 0) return `${horas} h ${String(mins).padStart(2, '0')} min`;
  if (mins > 0) return `${mins} min ${String(segs).padStart(2, '0')} s`;
  return `${segs} s`;
}

@Component({
  selector: 'nu-tareas-inicio',
  standalone: true,
  imports: [RouterLink, IonButton, IonIcon, RippleOneUiDirective, NuevaTareaModalComponent],
  providers: [CrmComandos],
  template: `
    @if (visible()) {
      <section class="tarjeta-tareas" aria-labelledby="inicio-tareas-titulo">
        <header class="cabecera">
          <div class="titulo-grupo">
            <div class="titulo-fila">
              <h2 id="inicio-tareas-titulo">Tareas de hoy</h2>
              <span class="reloj-pill nu-cifra" aria-label="Hora actual y próximo vencimiento">
                <ion-icon name="time-outline" aria-hidden="true" />
                <span>{{ relojActual() }}</span>
              </span>
            </div>
            <p class="cap">
              Marca cada una al terminarla. Las vencidas se avisan primero.
              @if (proximoContador(); as prox) {
                <strong class="contador-proximo nu-cifra"> · {{ prox }}</strong>
              }
            </p>
          </div>
          <div class="acciones-cabecera">
            @if (editable()) {
              <ion-button
                class="boton-cruceta"
                shape="round"
                aria-label="Nueva tarea"
                title="Nueva tarea"
                (click)="abrirModal()"
              >
                <ion-icon slot="icon-only" name="add-outline" aria-hidden="true" />
              </ion-button>
            }
            <a [routerLink]="base + '/tareas'" class="enlace-todas">Ver todas</a>
          </div>
        </header>

        <div
          class="cr-b"
          role="progressbar"
          aria-label="Tareas hechas"
          aria-valuemin="0"
          [attr.aria-valuemax]="total()"
          [attr.aria-valuenow]="hechas()"
        >
          <i [style.--w]="porcentaje() + '%'"></i>
        </div>
        <p class="cap resumen-progreso" aria-live="polite">{{ textoProgreso() }}</p>

        @if (aviso()) {
          <p class="aviso-inline" role="status">{{ aviso() }}</p>
        }

        @if (!items().length) {
          <div class="vacio-tareas">
            <p class="cap">No hay tareas programadas para hoy ni vencidas.</p>
            @if (editable()) {
              <ion-button fill="outline" size="small" (click)="abrirModal()">
                <ion-icon slot="start" name="add-outline" aria-hidden="true" />
                Agregar tarea
              </ion-button>
            }
          </div>
        } @else {
          <ul class="cr-t" aria-label="Lista de tareas de hoy">
            @for (item of items(); track item.tarea.id) {
              <li [class.done]="item.completada">
                <button
                  type="button"
                  class="cr-ck"
                  role="checkbox"
                  nuRipple
                  [attr.aria-checked]="item.completada"
                  [attr.aria-label]="item.tarea.titulo"
                  [disabled]="item.completada || !editable() || ocupada() === item.tarea.id"
                  (click)="completar(item)"
                >
                  <i>
                    <ion-icon name="checkmark-outline" aria-hidden="true" />
                  </i>
                </button>
                <div class="texto-tarea">
                  <b>{{ item.tarea.titulo }}</b>
                  <small class="cap nu-cifra">
                    {{ detalleTiempo(item) }}
                    @if (item.sinEnviar) {
                      · Pendiente de enviar
                    }
                  </small>
                </div>
                @if (!item.completada && esVencida(item.tarea)) {
                  <span class="cr-d">Vencida</span>
                }
              </li>
            }
          </ul>
        }
      </section>

      <nu-nueva-tarea-modal
        [abierto]="modalAbierto()"
        [fechaInicial]="hoyDia()"
        (cerrada)="modalAbierto.set(false)"
        (creada)="alCrear($event)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .tarjeta-tareas {
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--oui-r);
      box-shadow: var(--nu-elevacion-panel);
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .cabecera {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .titulo-grupo {
      flex: 1;
      min-width: 0;
    }
    .titulo-fila {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 4px;
    }
    h2 {
      margin: 0;
      font-size: var(--nu-font-20);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-text);
    }
    .reloj-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: 0.8125rem;
      font-weight: var(--nu-font-semibold);
    }
    .reloj-pill ion-icon {
      inline-size: 15px;
      block-size: 15px;
    }
    .contador-proximo {
      color: var(--nu-primary);
      font-weight: var(--nu-font-semibold);
    }
    .acciones-cabecera {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .boton-cruceta {
      --padding-start: 0;
      --padding-end: 0;
      width: 44px;
      height: 44px;
      min-width: 44px;
      min-height: 44px;
      margin: 0;
    }
    .enlace-todas {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 0 10px;
      color: var(--nu-primary);
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-semibold);
      text-decoration: none;
    }
    .enlace-todas:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .cap {
      margin: 0;
      font-size: 0.8125rem;
      line-height: 1.4;
      color: var(--nu-text-muted);
    }
    .cr-b {
      height: 8px;
      border-radius: 8px;
      background: var(--nu-borde-suave);
      overflow: hidden;
    }
    .cr-b i {
      display: block;
      height: 100%;
      width: var(--w, 0%);
      border-radius: 8px;
      background: var(--nu-primary);
      transition: width 0.8s var(--oui-expo);
    }
    .aviso-inline {
      margin: 0;
      padding: 8px 12px;
      border-radius: var(--oui-rc);
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-size: var(--nu-font-14);
    }
    .vacio-tareas {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      padding: 12px 14px;
      border-radius: var(--oui-rc);
      background: var(--nu-bg);
    }
    .cr-t {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 8px;
    }
    .cr-t li {
      display: grid;
      grid-template-columns: auto 1fr auto;
      gap: 6px;
      align-items: center;
      padding: 6px 12px 6px 6px;
      border-radius: var(--oui-rc);
      background: var(--nu-bg);
      transition: opacity var(--oui-t3) var(--oui-emph);
    }
    .cr-t .done {
      opacity: 0.58;
    }
    .cr-t .done b {
      text-decoration: line-through;
    }
    .texto-tarea {
      min-width: 0;
    }
    .texto-tarea b {
      display: block;
      font-size: 0.9375rem;
      font-weight: var(--nu-font-semibold);
      color: var(--nu-text);
      overflow-wrap: anywhere;
    }
    .texto-tarea small {
      display: block;
      margin-top: 2px;
    }
    .cr-ck {
      width: 44px;
      height: 44px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      border: 0;
      background: transparent;
      cursor: pointer;
      position: relative;
      overflow: hidden;
      padding: 0;
    }
    .cr-ck:disabled {
      cursor: default;
    }
    .cr-ck i {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2px solid var(--nu-text-muted);
      display: grid;
      place-items: center;
      transition:
        background var(--oui-t2) var(--oui-emph),
        border-color var(--oui-t2) var(--oui-emph),
        transform var(--oui-t3) var(--oui-spring);
    }
    .cr-ck ion-icon {
      width: 15px;
      height: 15px;
      color: var(--nu-on-status);
      opacity: 0;
      transform: scale(0.4);
      transition:
        opacity var(--oui-t2) var(--oui-emph),
        transform var(--oui-t3) var(--oui-spring);
    }
    .cr-ck[aria-checked='true'] i {
      background: var(--nu-success);
      border-color: var(--nu-success);
      transform: scale(1.08);
    }
    .cr-ck[aria-checked='true'] ion-icon {
      opacity: 1;
      transform: scale(1);
    }
    .cr-d {
      font-size: 0.75rem;
      font-weight: var(--nu-font-semibold);
      padding: 3px 10px;
      border-radius: 999px;
      color: var(--nu-danger);
      background: var(--nu-danger-soft);
      white-space: nowrap;
    }
  `,
})
export class TareasInicioComponent {
  readonly acceso = inject(AccesoService);
  readonly base = inject(BASE_NAVEGACION);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly comandos = inject(CrmComandos);
  private readonly destruir = inject(DestroyRef);

  readonly tareaCreada = output<{ dia: string | null }>();

  readonly items = signal<TareaInicioItem[]>([]);
  readonly zona = signal('UTC');
  readonly ahoraMs = signal(Date.now());
  readonly ocupada = signal<string | null>(null);
  readonly aviso = signal('');
  readonly modalAbierto = signal(false);

  readonly visible = computed(
    () =>
      Boolean(this.acceso.sesion() ?? this.acceso.local()) &&
      this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true }) &&
      this.acceso.permite({ capacidad: 'crm', consulta: true }),
  );
  readonly editable = computed(() =>
    this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', escritura: true }),
  );

  readonly hoyDia = computed(() => diaEnZona(new Date(this.ahoraMs()).toISOString(), this.zona()));

  readonly relojActual = computed(() =>
    new Intl.DateTimeFormat('es-MX', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: this.zona(),
    }).format(new Date(this.ahoraMs())),
  );

  readonly total = computed(() => this.items().length);
  readonly hechas = computed(() => this.items().filter((i) => i.completada).length);
  readonly porcentaje = computed(() => {
    const t = this.total();
    return t > 0 ? Math.round((this.hechas() / t) * 100) : 0;
  });

  readonly textoProgreso = computed(() => {
    const t = this.total();
    const h = this.hechas();
    if (!t) return 'Sin pendientes para hoy';
    if (h === t) return 'Todo listo por hoy';
    return `${h} de ${t} hechas`;
  });

  readonly proximoContador = computed(() => {
    const ahora = this.ahoraMs();
    const pendientesConFecha = this.items()
      .filter((i) => !i.completada && i.tarea.vence_en)
      .map((i) => Date.parse(i.tarea.vence_en!))
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => a - b);
    const siguiente = pendientesConFecha.find((ms) => ms > ahora);
    if (siguiente !== undefined) {
      return `Próxima en ${formatearDiferenciaTiempo(siguiente - ahora)}`;
    }
    const vencida = pendientesConFecha[0];
    if (vencida !== undefined) {
      return `Vencida hace ${formatearDiferenciaTiempo(ahora - vencida)}`;
    }
    return '';
  });

  constructor() {
    const intervalo = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      this.ahoraMs.set(Date.now());
    }, 1000);
    this.destruir.onDestroy(() => clearInterval(intervalo));

    effect((limpiar) => {
      const referencia = this.acceso.sesion() ?? this.acceso.local();
      if (!referencia || !this.visible()) {
        this.items.set([]);
        return;
      }
      let activo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        activo = false;
        retirar?.();
      });

      void this.dispositivo
        .abrir()
        .then((datos) => {
          const ambito = datos.actual();
          if (!activo || !ambito || !datos.vigente(ambito)) return;
          const sub = liveQuery(() =>
            datos.base.transaction('r', datos.base.tables, async () => {
              if (!datos.vigente(ambito)) return null;
              const perfil = this.acceso.sesion()?.perfil ?? this.acceso.local();
              if (!perfil) return null;
              const zona = (await datos.base.meta.get('empresa:zona_horaria'))?.valor ?? 'UTC';
              const habilitadas: unknown = JSON.parse(
                (await datos.base.meta.get('sync:entidades'))?.valor ?? '[]',
              );
              if (!Array.isArray(habilitadas) || !habilitadas.includes('tarea')) {
                return { zona, lista: [] as TareaInicioItem[] };
              }
              const filas = await datos.base
                .entidad('tarea')
                .where('empresa_id')
                .equals(ambito.contexto.empresa_id)
                .filter((f) => !f.eliminado_en)
                .toArray();
              const hoy = diaEnZona(new Date().toISOString(), zona);
              const lista: TareaInicioItem[] = [];
              for (const f of filas) {
                const parsed = tareaSchema.safeParse(f.datos);
                if (!parsed.success) continue;
                const t = parsed.data;
                if (perfil.membresia.rol === 'vendedor' && t.asignada_a !== perfil.membresia.id) {
                  continue;
                }
                const esHoy = Boolean(t.vence_en && diaEnZona(t.vence_en, zona) === hoy);
                const esVencidaPendiente = Boolean(
                  t.estado === 'pendiente' && t.vence_en && diaEnZona(t.vence_en, zona) <= hoy,
                );
                if (t.estado === 'cancelada') continue;
                const completadaHoy = Boolean(
                  t.estado === 'hecha' &&
                  ((t.completada_en && diaEnZona(t.completada_en, zona) === hoy) || esHoy),
                );
                const sinFechaPendiente = t.estado === 'pendiente' && !t.vence_en;
                if (esHoy || esVencidaPendiente || completadaHoy || sinFechaPendiente) {
                  lista.push({
                    tarea: t,
                    sinEnviar: f.estado_sync !== 'sincronizado',
                    completada: t.estado === 'hecha',
                  });
                }
              }
              lista.sort((a, b) => {
                if (a.completada !== b.completada) return a.completada ? 1 : -1;
                const va = a.tarea.vence_en
                  ? Date.parse(a.tarea.vence_en)
                  : Number.MAX_SAFE_INTEGER;
                const vb = b.tarea.vence_en
                  ? Date.parse(b.tarea.vence_en)
                  : Number.MAX_SAFE_INTEGER;
                return va - vb;
              });
              return { zona, lista: lista.slice(0, 8) };
            }),
          ).subscribe({
            next: (res) => {
              if (!activo || !res) return;
              this.zona.set(res.zona);
              this.items.set(res.lista);
            },
          });
          retirar = () => sub.unsubscribe();
        })
        .catch(() => {
          if (activo) this.items.set([]);
        });
    });
  }

  esVencida(t: Tarea): boolean {
    return Boolean(t.vence_en && Date.parse(t.vence_en) < this.ahoraMs());
  }

  detalleTiempo(item: TareaInicioItem): string {
    const t = item.tarea;
    if (item.completada) return 'Completada hoy';
    if (!t.vence_en) return 'Sin vencimiento';
    const ms = Date.parse(t.vence_en);
    const hora = new Intl.DateTimeFormat('es-MX', {
      timeStyle: 'short',
      timeZone: this.zona(),
    }).format(new Date(ms));
    const diff = ms - this.ahoraMs();
    const prefijo =
      diff >= 0
        ? `Faltan ${formatearDiferenciaTiempo(diff)}`
        : `Hace ${formatearDiferenciaTiempo(diff)}`;
    return `${hora} · ${prefijo}`;
  }

  abrirModal(): void {
    this.aviso.set('');
    this.modalAbierto.set(true);
  }

  alCrear(evento: { dia: string | null }): void {
    this.aviso.set('Tarea agregada.');
    this.tareaCreada.emit(evento);
  }

  async completar(item: TareaInicioItem): Promise<void> {
    if (item.completada || this.ocupada()) return;
    if (!this.comandos.red.enLinea()) {
      this.aviso.set('Conéctate a internet para completar la tarea.');
      return;
    }
    if (item.sinEnviar) {
      this.aviso.set('Espera a que se sincronice la tarea antes de completarla.');
      return;
    }
    this.ocupada.set(item.tarea.id);
    this.aviso.set('');
    try {
      await this.comandos.completar(item.tarea);
    } catch (error) {
      this.aviso.set(error instanceof Error ? error.message : 'No se pudo completar la tarea.');
    } finally {
      this.ocupada.set(null);
    }
  }
}
