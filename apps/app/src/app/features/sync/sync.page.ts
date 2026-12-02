import { Component, computed, inject } from '@angular/core';
import { IonButton, IonContent, IonIcon, IonProgressBar, IonSkeletonText } from '@ionic/angular';
import { EstadoSyncService } from '../../core/estado-sync.service.js';
import { RevisionComponent } from './revision.component.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';

const NOMBRES_ENTIDAD: Readonly<Record<string, string>> = {
  cliente: 'Clientes',
  contacto: 'Contactos',
  direccion: 'Direcciones',
  etiqueta: 'Etiquetas',
  cliente_etiqueta: 'Etiquetas de clientes',
  nota: 'Notas',
  tarea: 'Tareas',
  actividad: 'Actividades',
  oportunidad: 'Oportunidades',
  pipeline_etapa: 'Etapas',
  plantilla_mensaje: 'Plantillas de mensaje',
  cotizacion: 'Cotizaciones',
  cotizacion_partida: 'Partidas de cotización',
  pedido: 'Pedidos',
  pedido_partida: 'Partidas de pedido',
  nota_venta: 'Notas de venta',
  nota_venta_partida: 'Partidas de venta',
  pago: 'Cobros',
  pago_aplicacion: 'Aplicaciones de cobro',
  producto: 'Productos',
  categoria_producto: 'Categorías',
  unidad_medida: 'Unidades de medida',
  impuesto: 'Impuestos',
  almacen: 'Almacenes',
  existencia: 'Existencias',
};

@Component({
  selector: 'nu-sync',
  imports: [IonButton, IonContent, IonIcon, IonProgressBar, IonSkeletonText, RevisionComponent],
  template: `
    <ion-content>
      <main class="sincronizacion" tabindex="0" aria-labelledby="titulo-sync">
        <header class="cabecera-sync">
          <div>
            <h1 id="titulo-sync">{{ textos.titulo }}</h1>
            <p class="ayuda">Consulta el estado de los cambios de este dispositivo.</p>
          </div>
          <ion-button
            id="guardado-sincronizar"
            [disabled]="!estado.puedeSincronizar()"
            (click)="estado.sync.sincronizarAhora()"
          >
            {{
              estado.ocupado()
                ? 'Sincronizando…'
                : estado.estadoGuardado() === 'atencion'
                  ? textos.reintentar
                  : 'Sincronizar ahora'
            }}
          </ion-button>
        </header>
        <section class="panel-sync" aria-labelledby="estado-sync">
          <h2 id="estado-sync">Cambios de este dispositivo</h2>
          @if (estado.etiquetaGuardado(); as etiqueta) {
            <p class="estado-guardado" [class.atencion]="estado.estadoGuardado() === 'atencion'">
              {{ etiqueta }}
            </p>
          }
          <p class="estado-actual" role="status" aria-live="polite" aria-atomic="true">
            {{ estado.mensaje() }}
          </p>

          @if (estado.ocupado() || detalle()) {
            <div class="proceso-sync" aria-label="Proceso de sincronización">
              @if (estado.ocupado()) {
                @if (usaBarraDeterminada()) {
                  <div class="barra-info">
                    <span>Subiendo cambios locales</span>
                    <strong class="nu-cifra">
                      {{ detalle()?.enviosHechos ?? 0 }} de
                      {{ detalle()?.totalEnviosInicial ?? 0 }} ({{ porcentajeEnvio() }} %)
                    </strong>
                  </div>
                  <ion-progress-bar
                    type="determinate"
                    [value]="porcentajeEnvio() / 100"
                    aria-label="Progreso de envío"
                  />
                } @else if (avanceDescarga(); as avance) {
                  <div class="barra-info">
                    <span>
                      {{
                        detalle()?.tipoDescarga === 'bootstrap'
                          ? 'Descarga inicial del negocio'
                          : 'Descargando actualizaciones'
                      }}
                    </span>
                    <strong class="nu-cifra">{{ avance.porcentaje }} % estimado</strong>
                  </div>
                  <ion-progress-bar
                    type="determinate"
                    [value]="avance.porcentaje / 100"
                    aria-label="Progreso estimado de descarga"
                  />
                  <p class="paquetes nu-cifra">
                    {{ detalle()?.paginas }} de aprox. {{ avance.total }} paquetes confirmados ·
                    Aprox. {{ avance.pendientes }} por descargar
                  </p>
                } @else {
                  <div class="barra-info">
                    <span>
                      {{
                        detalle()?.etapa === 'catalogos'
                          ? 'Verificando catálogos de cobro…'
                          : detalle()?.tipoDescarga === 'bootstrap'
                            ? 'Descarga inicial del negocio'
                            : 'Descargando actualizaciones'
                      }}
                    </span>
                    <strong class="nu-cifra">
                      @if ((detalle()?.paginas ?? 0) > 0) {
                        {{ detalle()?.paginas }} paquetes confirmados
                      } @else {
                        Calculando avance…
                      }
                    </strong>
                  </div>
                  <ion-progress-bar type="indeterminate" aria-label="Sincronización en curso" />
                }
              }

              @if (detalle(); as det) {
                <ol class="pasos-sync">
                  <li [class.activo]="det.etapa === 'enviando'" [class.hecho]="pasoUnoHecho()">
                    <span class="paso-marca" aria-hidden="true">
                      @if (pasoUnoHecho()) {
                        <ion-icon name="checkmark-outline" />
                      } @else {
                        1
                      }
                    </span>
                    <div class="paso-texto">
                      <strong>1. Subir tus cambios</strong>
                      <span class="nu-cifra">
                        @if (det.totalEnviosInicial > 0) {
                          {{ det.enviosHechos }} de {{ det.totalEnviosInicial }} enviados
                        } @else {
                          Sin cambios locales por subir
                        }
                      </span>
                    </div>
                  </li>
                  <li
                    [class.activo]="det.etapa === 'catalogos' || det.etapa === 'descargando'"
                    [class.hecho]="det.etapa === 'completado'"
                  >
                    <span class="paso-marca" aria-hidden="true">
                      @if (det.etapa === 'completado') {
                        <ion-icon name="checkmark-outline" />
                      } @else {
                        2
                      }
                    </span>
                    <div class="paso-texto">
                      <strong>2. Descargar datos del negocio</strong>
                      <span class="nu-cifra">
                        @if (det.etapa === 'completado') {
                          {{ det.paginas }}
                          {{ det.paginas === 1 ? 'paquete confirmado' : 'paquetes confirmados' }}
                          · 100 % · 0 pendientes
                        } @else if (det.paginas > 0) {
                          @if (!estado.ocupado() || !avanceDescarga()) {
                            {{ det.paginas }}
                            {{ det.paginas === 1 ? 'paquete confirmado' : 'paquetes confirmados' }}
                          }
                        } @else if (det.etapa === 'descargando' || det.etapa === 'catalogos') {
                          Solicitando el primer paquete…
                        } @else {
                          En espera
                        }
                      </span>
                      @if (det.paginas > 0) {
                        <span class="nu-cifra">
                          {{ det.recibidos }} registros recibidos · {{ det.aplicados }} aplicados
                          @if (nombreEntidad()) {
                            · {{ nombreEntidad() }}
                          }
                        </span>
                      }
                    </div>
                  </li>
                  <li [class.hecho]="det.etapa === 'completado'">
                    <span class="paso-marca" aria-hidden="true">
                      @if (det.etapa === 'completado') {
                        <ion-icon name="checkmark-outline" />
                      } @else {
                        3
                      }
                    </span>
                    <div class="paso-texto">
                      <strong>3. Verificación final</strong>
                      <span>
                        {{
                          det.etapa === 'completado'
                            ? 'Ciclo terminado y datos listos sin conexión.'
                            : 'Al concluir la descarga por lotes.'
                        }}
                      </span>
                    </div>
                  </li>
                </ol>
              }
            </div>
          }

          @if (estado.sync.cola(); as cola) {
            <dl>
              <div>
                <dt>Pendientes de enviar</dt>
                <dd class="nu-cifra">{{ cola.pendientes }}</dd>
              </div>
              <div>
                <dt>Enviando</dt>
                <dd class="nu-cifra">{{ cola.enviando }}</dd>
              </div>
              <div [class.requiere-revision]="cola.errores > 0">
                <dt>Por revisar</dt>
                <dd class="nu-cifra">{{ cola.errores }}</dd>
              </div>
            </dl>
          } @else {
            <ion-skeleton-text [animated]="false" aria-label="Leyendo cambios guardados" />
          }
          <p class="ayuda ayuda-pie">
            Los cambios siguen guardados si no se pueden enviar. Mantén Núcleo abierto mientras
            sincroniza.
          </p>
        </section>
        <nu-revision-sync />
      </main>
    </ion-content>
  `,
  styles: `
    .sincronizacion {
      max-width: 76rem;
      margin-inline: auto;
      padding: 16px 24px 28px;
    }
    .cabecera-sync {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      padding: 22px 26px;
      margin-block-end: 20px;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-block-start: 3px solid var(--nu-primary);
      border-radius: var(--nu-radius-panel);
      box-shadow: var(--nu-elevacion-panel);
      position: relative;
      overflow: hidden;
    }
    .cabecera-sync::after {
      content: '';
      position: absolute;
      inset-block-start: -24px;
      inset-inline-end: -24px;
      inline-size: 96px;
      block-size: 96px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--nu-primary) 7%, transparent);
      pointer-events: none;
    }
    .estado-guardado {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin: 10px 0 0;
      padding: 4px 12px;
      border-radius: var(--nu-radius-etiqueta);
      background: var(--nu-primary-soft);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      color: var(--nu-primary);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .estado-guardado.atencion {
      background: var(--nu-danger-soft);
      color: var(--nu-danger);
    }
    .proceso-sync {
      display: grid;
      gap: 12px;
      margin-block: 14px 16px;
      padding: 16px;
      border-radius: var(--oui-rc);
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
    }
    .barra-info {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      font-size: var(--nu-font-14);
    }
    ion-progress-bar {
      height: 8px;
      border-radius: 999px;
      --background: var(--nu-bg);
      --progress-background: var(--nu-primary);
    }
    .paquetes {
      margin: 0;
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    .pasos-sync {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
      gap: 10px;
    }
    .pasos-sync li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
    }
    .pasos-sync li.activo {
      border-color: var(--nu-primary);
      background: var(--nu-primary-soft);
    }
    .pasos-sync li.hecho {
      border-color: color-mix(in srgb, var(--nu-success) 40%, var(--nu-borde-suave));
    }
    .paso-marca {
      display: inline-grid;
      place-items: center;
      inline-size: 26px;
      block-size: 26px;
      border-radius: 50%;
      background: var(--nu-surface-2);
      color: var(--nu-text-muted);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      flex-shrink: 0;
    }
    .pasos-sync li.activo .paso-marca {
      background: var(--nu-primary);
      color: var(--nu-on-primary);
    }
    .pasos-sync li.hecho .paso-marca {
      background: var(--nu-success);
      color: var(--nu-on-primary);
    }
    .paso-texto {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .paso-texto strong {
      font-size: var(--nu-font-14);
      font-weight: var(--nu-font-semibold);
    }
    .paso-texto span {
      font-size: var(--nu-font-12);
      color: var(--nu-text-muted);
    }
    .paso-texto span:empty {
      display: none;
    }
    .ayuda-pie {
      margin-top: 16px;
    }
    h1,
    h2 {
      font-weight: var(--nu-font-semibold);
      margin: 0 0 4px;
      letter-spacing: -0.02em;
    }
    h1 {
      font-size: var(--nu-font-30);
    }
    h2 {
      font-size: var(--nu-font-20);
    }
    p {
      margin: 0;
    }
    .ayuda {
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .panel-sync {
      padding: 22px 24px;
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-panel);
      background: var(--nu-surface);
      box-shadow: var(--nu-elevacion-panel);
    }
    .estado-actual {
      margin-block: 14px;
      padding: 12px 16px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      border-radius: 12px;
      font-weight: var(--nu-font-medium);
    }
    dl {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin: 16px 0 0;
    }
    dl > div {
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--nu-surface-2);
      border: 1px solid var(--nu-borde-suave);
    }
    dt {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-12);
      font-weight: var(--nu-font-semibold);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    dd {
      margin: 6px 0 0;
      font-size: var(--nu-font-24);
      font-weight: var(--nu-font-semibold);
    }
    .requiere-revision dd {
      color: var(--nu-danger);
    }
    ion-skeleton-text {
      height: 72px;
      border-radius: 6px;
      margin-top: 16px;
    }
    ion-button {
      margin: 0;
      min-height: var(--nu-touch-min);
      --box-shadow: none;
    }
    @media (max-width: 767px) {
      .sincronizacion {
        padding: 16px;
      }
      dl {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class SyncPage {
  readonly estado = inject(EstadoSyncService);
  readonly textos = TEXTOS_INTERFAZ.sincronizacion;
  readonly detalle = computed(() => this.estado.sync.detalle?.() ?? null);

  readonly usaBarraDeterminada = computed(() => {
    const det = this.detalle();
    return Boolean(det && det.etapa === 'enviando' && det.totalEnviosInicial > 0);
  });

  readonly porcentajeEnvio = computed(() => {
    const det = this.detalle();
    if (!det || det.totalEnviosInicial <= 0) return 0;
    return Math.min(100, Math.round((det.enviosHechos / det.totalEnviosInicial) * 100));
  });

  readonly avanceDescarga = computed(() => {
    const det = this.detalle();
    if (
      !det ||
      det.etapa !== 'descargando' ||
      !det.totalPaquetes ||
      det.totalPaquetes <= det.paginas
    )
      return null;
    const total = det.totalPaquetes;
    return {
      total,
      pendientes: total - det.paginas,
      porcentaje: Math.min(99, Math.floor((det.paginas / total) * 100)),
    };
  });

  readonly pasoUnoHecho = computed(() => {
    const etapa = this.detalle()?.etapa;
    return etapa === 'catalogos' || etapa === 'descargando' || etapa === 'completado';
  });

  readonly nombreEntidad = computed(() => {
    const clave = this.detalle()?.entidadActual;
    return clave ? (NOMBRES_ENTIDAD[clave] ?? clave) : null;
  });
}
