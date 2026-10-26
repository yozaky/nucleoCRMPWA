import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import { formatearImporte, panelResumenSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { PanelGuardado, type CopiaPanel } from '../../data/panel-guardado.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { VentasPanelComponent } from './ventas-panel.component.js';
@Component({
  selector: 'nu-panel',
  imports: [RouterLink, IonButton, IonContent, EsqueletoListaComponent, VentasPanelComponent],
  styleUrl: './panel.css',
  template: `<ion-content
    ><main>
      <a routerLink="/inicio">Volver a Inicio</a>
      <header>
        <div>
          <h1>Panel del negocio</h1>
          <p class="ayuda">Ventas, cobranza y pendientes confirmados.</p>
        </div>
        <ion-button (click)="actualizar()" [disabled]="cargando() || !permitido() || !red.enLinea()"
          >Actualizar panel</ion-button
        >
      </header>
      @if (!permitido()) {
        <p role="alert">
          El panel no está disponible para esta cuenta. Revisa tu acceso desde Inicio.
        </p>
      } @else {
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        @if (cargando() && !datos()) {
          <nu-esqueleto-lista [filas]="5" />
        }
        @if (datos(); as copia) {
          <p class="ayuda" role="status">
            Resumen generado {{ fecha(copia) }}.
            {{
              copia.resumen.alcance === 'propios'
                ? 'Solo tus documentos.'
                : 'Documentos del negocio.'
            }}
          </p>
          <section class="ventas" aria-labelledby="panel-ventas">
            <h2 id="panel-ventas">Ventas del mes</h2>
            <p class="importe">
              {{
                copia.resumen.ventas ? importe(copia.resumen.ventas.mes_actual) : 'No disponible'
              }}
            </p>
            <p class="ayuda">Notas emitidas con impuestos, del primer día del mes a hoy.</p>
            @if (copia.resumen.ventas; as ventas) {
              <nu-ventas-panel [datos]="ventas" />
            }
          </section>
          <section aria-labelledby="panel-pendientes">
            <h2 id="panel-pendientes">Seguimiento</h2>
            <dl class="indicadores">
              <div>
                <dt>Por cobrar</dt>
                <dd>
                  {{
                    copia.resumen.cobranza
                      ? importe(copia.resumen.cobranza.pendiente)
                      : 'No disponible'
                  }}
                </dd>
              </div>
              <div>
                <dt>Cotizaciones abiertas</dt>
                <dd>{{ copia.resumen.cotizaciones?.abiertas ?? 'No disponible' }}</dd>
              </div>
              <div>
                <dt>Productos bajo mínimo</dt>
                <dd>{{ copia.resumen.inventario?.bajo_minimo ?? 'No disponible' }}</dd>
              </div>
              <div>
                <dt>Tareas de hoy</dt>
                <dd>{{ copia.resumen.tareas?.hoy ?? 'No disponible' }}</dd>
              </div>
            </dl>
          </section>
        } @else if (!cargando() && !error()) {
          <p>No hay un resumen guardado. Conéctate y toca Actualizar panel.</p>
        }
      }
    </main></ion-content
  >`,
})
export class PanelPage {
  readonly red = inject(RedService);
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly api = inject(ApiClient);
  private readonly visible = signal(false);
  private readonly revision = signal(0);
  private destruido = false;
  readonly datos = signal<CopiaPanel | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly importe = formatearImporte;
  readonly permitido = computed(() =>
    this.acceso.permite({ permiso: 'panel.ver', capacidad: 'panel', consulta: true }),
  );
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
    effect((limpiar) => {
      this.revision();
      const visible = this.visible(),
        referencia = this.acceso.sesion() ?? this.acceso.local(),
        conectado = this.red.enLinea(),
        permitido = this.permitido();
      this.datos.set(null);
      this.error.set('');
      this.cargando.set(false);
      if (!visible || !referencia || !permitido) return;
      let vivo = true,
        retirar: (() => void) | undefined;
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
          if (!vigente()) return;
          const observar = () => {
            retirar?.();
            retirar = copia.observar(
              (c) => {
                if (vigente()) this.datos.set(c);
              },
              () => {
                if (vigente()) {
                  this.datos.set(null);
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
              this.error.set('');
              observar();
            }
          }
        })
        .catch(() => {
          if (vigente())
            this.error.set(
              'No se pudo actualizar el panel. Revisa tu conexión y vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente()) this.cargando.set(false);
        });
    });
  }
  ionViewWillEnter() {
    this.visible.set(true);
    this.revision.update((v) => v + 1);
  }
  ionViewWillLeave() {
    this.visible.set(false);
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
