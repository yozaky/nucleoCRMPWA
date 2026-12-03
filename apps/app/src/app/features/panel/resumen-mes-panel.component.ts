import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { formatearImporte, panelResumenSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { AlertasNavegacionService } from '../../core/alertas-navegacion.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { PanelGuardado, type CopiaPanel } from '../../data/panel-guardado.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';
import { CalendarioTareasComponent } from './calendario-tareas.component.js';
import { avisoCopiaPanel, sinActividadPanel } from './estado-panel.js';
import { IndicadoresPanelComponent } from './indicadores-panel.component.js';
import { TopProductosPanelComponent } from './top-productos-panel.component.js';
import { TopClientesCrmComponent } from '../crm/top-clientes-crm.component.js';
import { VentasPanelComponent } from './ventas-panel.component.js';

@Component({
  selector: 'nu-resumen-mes-panel',
  standalone: true,
  imports: [
    RouterLink,
    IonButton,
    IonIcon,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    VentasPanelComponent,
    IndicadoresPanelComponent,
    CalendarioTareasComponent,
    TopProductosPanelComponent,
    TopClientesCrmComponent,
  ],
  styleUrl: './panel.css',
  styles: `
    .embebido main {
      padding: 0;
      max-width: none;
    }
    .cabecera-compacta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-block-end: 16px;
    }
    .cabecera-compacta h2 {
      margin: 0;
      font-size: var(--nu-font-20);
      font-weight: 600;
    }
    .cabecera-compacta .subtitulo {
      margin: 2px 0 0;
    }
  `,
  template: `<div [class.embebido]="encabezadoCompacto()">
    <main>
      @if (!encabezadoCompacto()) {
        <a class="volver" routerLink="/inicio">
          <ion-icon name="chevron-back-outline" aria-hidden="true" />
          <span>Volver a Inicio</span>
        </a>
        <header class="cabecera-panel" nuMotionEntrada>
          <div>
            <h1>{{ textos.panel.titulo }}</h1>
            <p class="ayuda subtitulo">Ventas, cobros y pendientes confirmados.</p>
          </div>
          <ion-button
            (click)="actualizar()"
            [disabled]="cargando() || !permitido() || !red.enLinea()"
          >
            <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
            Actualizar panel
          </ion-button>
        </header>
      } @else {
        <div class="cabecera-compacta">
          <div>
            <h2>{{ textos.panel.titulo }} del negocio</h2>
            <p class="ayuda subtitulo">
              Ventas del mes, indicadores confirmados y agenda completa.
            </p>
          </div>
          <ion-button
            size="small"
            fill="outline"
            (click)="actualizar()"
            [disabled]="cargando() || !permitido() || !red.enLinea()"
          >
            <ion-icon name="sync-outline" slot="start" aria-hidden="true" />
            Actualizar panel
          </ion-button>
        </div>
      }

      @if (!permitido()) {
        <p role="alert">
          El resumen no está disponible para esta cuenta. Revisa tu acceso desde Inicio.
        </p>
      } @else {
        <div class="contenido-panel" [class.con-agenda]="mostrarAgenda()">
          <div class="resumen" [attr.aria-busy]="cargando()">
            @if (error()) {
              <p role="alert">{{ error() }}</p>
            }
            @if (cargando() && !datos()) {
              <nu-esqueleto-lista [filas]="5" />
            }
            @if (datos(); as copia) {
              @if (avisoCopia(); as aviso) {
                <p class="aviso-copia" role="status">{{ aviso }}</p>
              }
              @if (cargando()) {
                <p class="estado-carga" role="status">Actualizando resumen…</p>
              }
              <p class="meta-resumen" role="status">
                Resumen generado {{ fecha(copia) }}.
                {{
                  copia.resumen.alcance === 'propios'
                    ? 'Solo tus documentos.'
                    : 'Documentos del negocio.'
                }}
              </p>
              @if (sinActividad()) {
                <div class="estado-vacio">
                  <p>No hay actividad en los indicadores disponibles.</p>
                  @if (verVentas()) {
                    <a routerLink="/ventas">Ver ventas</a>
                  }
                </div>
              }
              <section class="ventas" aria-labelledby="panel-ventas" nuMotionEntrada>
                <div class="ventas-cabecera">
                  <div>
                    <h2 id="panel-ventas">Ventas del mes</h2>
                    <p class="ayuda">Notas emitidas con impuestos, del primer día del mes a hoy.</p>
                  </div>
                  <p class="importe">
                    {{
                      copia.resumen.ventas
                        ? importe(copia.resumen.ventas.mes_actual)
                        : 'No disponible'
                    }}
                  </p>
                </div>
                @if (copia.resumen.ventas; as ventas) {
                  <nu-ventas-panel [datos]="ventas" [moneda]="copia.resumen.moneda" />
                }
              </section>
              <section class="seguimiento" aria-labelledby="panel-pendientes">
                <div class="seccion-cabecera">
                  <h2 id="panel-pendientes">Seguimiento</h2>
                </div>
                <nu-indicadores-panel [datos]="copia.resumen" />
              </section>
              <nu-top-productos-panel />
              <nu-top-clientes-crm />
            } @else if (!cargando() && !error()) {
              <div class="estado-vacio">
                <ion-icon name="stats-chart-outline" aria-hidden="true" />
                <h2>No hay un resumen guardado.</h2>
                <p>Conéctate y toca Actualizar panel.</p>
              </div>
            }
          </div>
          @if (mostrarAgenda()) {
            <nu-calendario-tareas />
          }
        </div>
      }
    </main>
  </div>`,
})
export class ResumenMesPanelComponent {
  readonly activo = input(true);
  readonly encabezadoCompacto = input(false);

  readonly textos = TEXTOS_INTERFAZ;
  readonly red = inject(RedService);
  private readonly acceso = inject(AccesoService);
  private readonly alertas = inject(AlertasNavegacionService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly api = inject(ApiClient);
  private readonly revision = signal(0);
  private readonly rechazoRemoto = signal(false);
  private destruido = false;
  private referenciaVisible:
    ReturnType<AccesoService['sesion']> | ReturnType<AccesoService['local']> = null;
  readonly datos = signal<CopiaPanel | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly importe = (valor: string) => formatearImporte(valor, this.datos()?.resumen.moneda);

  readonly avisoCopia = computed(() => {
    const c = this.datos();
    return c ? avisoCopiaPanel(c.resumen, this.red.enLinea()) : '';
  });
  readonly sinActividad = computed(() => {
    const c = this.datos();
    return c ? sinActividadPanel(c.resumen) : false;
  });
  readonly verVentas = computed(() =>
    this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }),
  );
  readonly permitido = computed(() =>
    this.acceso.permite({ permiso: 'panel.ver', capacidad: 'panel', consulta: true }),
  );
  readonly mostrarAgenda = computed(
    () =>
      this.activo() &&
      !this.rechazoRemoto() &&
      this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true }) &&
      this.acceso.permite({ capacidad: 'crm', consulta: true }),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
    effect((limpiar) => {
      this.revision();
      const visible = this.activo(),
        referencia = this.acceso.sesion() ?? this.acceso.local(),
        conectado = this.red.enLinea(),
        permitido = this.permitido();
      if (referencia !== this.referenciaVisible || !visible || !permitido) this.datos.set(null);
      if (referencia !== this.referenciaVisible) this.rechazoRemoto.set(false);
      this.referenciaVisible = referencia;
      this.error.set('');
      this.cargando.set(false);
      if (!visible || !referencia || !permitido) return;
      let vivo = true,
        retirar: (() => void) | undefined;
      let copiaActual: PanelGuardado | undefined,
        bloqueado = false;
      const vigente = () =>
        vivo && !this.destruido && (this.acceso.sesion() ?? this.acceso.local()) === referencia;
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
          const copia = await PanelGuardado.abrir(datos, ambito);
          copiaActual = copia;
          if (!vigente()) return;
          const observar = () => {
            retirar?.();
            retirar = copia.observar(
              (c) => {
                if (vigente() && !bloqueado) {
                  this.datos.set(c);
                  this.alertas.actualizarDesdeResumen(c?.resumen ?? null);
                }
              },
              () => {
                if (vigente() && !bloqueado) {
                  this.datos.set(null);
                  this.alertas.actualizarDesdeResumen(null);
                  this.error.set(
                    'No se pudo leer el resumen guardado. Conéctate y actualiza el panel.',
                  );
                }
              },
            );
          };
          observar();
          if (conectado && this.acceso.sesion()) {
            const r = await firstValueFrom(
              this.api.request('GET', '/panel/resumen', panelResumenSchema, { silenciosa: true }),
            );
            if (!vigente() || !datos.vigente(ambito)) return;
            await copia.guardar(r);
            if (vigente()) {
              this.rechazoRemoto.set(false);
              this.error.set('');
              observar();
            }
          }
        })
        .catch(async (error: unknown) => {
          if (!vigente()) return;
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            bloqueado = true;
            this.rechazoRemoto.set(true);
            retirar?.();
            this.datos.set(null);
            this.alertas.actualizarDesdeResumen(null);
            try {
              await copiaActual?.retirar();
            } catch {
              if (vigente())
                this.error.set(
                  'El acceso cambió y no se pudo retirar la copia guardada. Vuelve a abrir la app con conexión.',
                );
              return;
            }
            if (vigente())
              this.error.set(
                'Tu cuenta ya no permite consultar el resumen. Revisa tu acceso desde Inicio.',
              );
            return;
          }
          this.error.set(
            'No se pudo actualizar el resumen. Revisa tu conexión y vuelve a intentar.',
          );
        })
        .finally(() => {
          if (vigente()) this.cargando.set(false);
        });
    });
  }

  actualizar() {
    if (!this.cargando()) this.revision.update((v) => v + 1);
  }

  fecha(c: CopiaPanel) {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: c.resumen.zona_horaria,
    }).format(new Date(c.resumen.generado_en));
  }
}
