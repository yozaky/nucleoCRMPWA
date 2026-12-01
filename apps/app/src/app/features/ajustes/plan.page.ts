import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonItem, IonLabel, IonList, IonProgressBar } from '@ionic/angular';
import {
  empresaSuscripcionRespuestaSchema,
  formatearImporte,
  MODULOS,
  type Capacidad,
  type EmpresaSuscripcionRespuesta,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { HistorialNegocioComponent } from './historial-negocio.component.js';
import { PagoSuscripcionComponent } from './pago-suscripcion.component.js';
import { TitularFacturacionComponent } from './titular-facturacion.component.js';
import { SessionService } from '../../core/session.service.js';

const CAPACIDADES: Readonly<Record<Capacidad, string>> = {
  crm: 'Clientes y notas',
  ventas: 'Ventas y cobros',
  inventario: 'Inventario',
  crm_avanzado: TEXTOS_INTERFAZ.oportunidades.titulo + ' y tareas',
  cotizacion_pdf: 'PDF de cotizaciones',
  importar_excel: 'Importar Excel y CSV',
  panel: TEXTOS_INTERFAZ.panel.titulo + ' del negocio',
  contador: 'Invitar contador',
  soporte_prioritario: 'Soporte prioritario',
  datos_cfdi: 'Datos para facturación',
};
const RECURSOS = [
  ['usuarios', 'Usuarios'],
  ['clientes', 'Clientes'],
  ['productos', 'Productos'],
  ['archivos_mb', 'Archivos almacenados'],
] as const;
export function formatearUso(valor: string): string {
  const [entero = '0', decimales = ''] = valor.split('.');
  const fraccion = decimales.replace(/0+$/, '');
  return (
    new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(BigInt(entero)) +
    (fraccion ? '.' + fraccion : '')
  );
}
/** Los valores ya están validados. Solo el porcentaje visual entero se convierte a number. */
export function detalleUso(usado: string, maximo: number | null) {
  const [entero = '0', fraccion = ''] = usado.split('.');
  const unidades = BigInt(entero) * 1000000n + BigInt(fraccion.padEnd(6, '0'));
  const tope = maximo === null ? null : BigInt(maximo) * 1000000n;
  const porcentaje =
    tope === null
      ? null
      : tope === 0n
        ? unidades > 0n
          ? 100
          : 0
        : Number((unidades * 100n) / tope > 100n ? 100n : (unidades * 100n) / tope);
  return {
    porcentaje,
    lleno: tope !== null && unidades >= tope,
    rebasado: tope !== null && unidades > tope,
  };
}

@Component({
  selector: 'nu-plan',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonItem,
    IonLabel,
    IonList,
    IonProgressBar,
    EsqueletoListaComponent,
    HistorialNegocioComponent,
    PagoSuscripcionComponent,
    TitularFacturacionComponent,
  ],
  styleUrl: './administracion.css',
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a class="volver" routerLink="/ajustes">Volver a Ajustes</a>
          <h1>Plan y uso</h1>
          <p class="ayuda">Suscripción y capacidad de tu negocio.</p>
        </div>
        <ion-button fill="outline" [disabled]="cargando() || !red.enLinea()" (click)="actualizar()"
          >Sincronizar</ion-button
        >
      </header>
      @if (!red.enLinea() || !acceso.sesion()) {
        <p class="aviso" role="status">
          Conéctate para consultar el plan y su uso actual. Tus datos guardados siguen disponibles.
        </p>
      } @else if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (cargando()) {
        <nu-esqueleto-lista />
      }
      @if (datos(); as d) {
        <section class="resumen-plan" aria-labelledby="plan-actual">
          <div>
            <p class="etiqueta">Plan actual</p>
            <h2 id="plan-actual" class="nombre-plan">{{ d.plan.nombre }}</h2>
            <span class="estado">{{
              regresoGratis() ? 'Activo' : estados[d.estado_efectivo]
            }}</span>
            <p class="ayuda">
              {{
                regresoGratis()
                  ? 'Terminó tu suscripción de pago. Tus registros se conservan.'
                  : modos[d.modo]
              }}
            </p>
          </div>
          <dl class="precios">
            <div>
              <dt>Tarifa mensual</dt>
              <dd>{{ importe(d.plan.precio_mensual_mxn) }}</dd>
            </div>
            <div>
              <dt>Tarifa anual</dt>
              <dd>{{ importe(d.plan.precio_anual_mxn) }}</dd>
            </div>
          </dl>
          @if (!regresoGratis()) {
            <p class="ayuda impuestos">
              Precios del catálogo en MXN más IVA. Periodicidad actual:
              {{ d.suscripcion.periodicidad === 'anual' ? 'anual' : 'mensual' }}.
            </p>
          }
          <div class="cambio-plan">
            @if (visible()) {
              <nu-pago-suscripcion
                [plan]="d.plan.clave"
                [finPeriodo]="d.suscripcion.periodo_actual_fin"
                [zona]="zonaHoraria()"
                [revisionTitular]="revisionTitular()"
                (actualizarPlan)="actualizarPorPago($event)"
              />
              <nu-titular-facturacion
                [revisionPago]="revisionPago()"
                (cambioConfirmado)="titularActualizado()"
              />
            }
          </div>
        </section>
        @if (d.modo !== 'escritura') {
          <p class="aviso" role="status">
            {{
              d.modo === 'lectura'
                ? 'Puedes consultar tus registros. Para agregar o editar datos, actualiza la suscripción con la administración de Núcleo.'
                : 'La suscripción está cancelada y el acceso está limitado a exportación.'
            }}
          </p>
        }
        @if (d.estado_efectivo === 'en_gracia') {
          <p class="aviso" role="status">
            Tu suscripción está en periodo de gracia.
            @if (d.suscripcion.gracia_hasta) {
              Disponible hasta {{ fecha(d.suscripcion.gracia_hasta) }}.
            }
          </p>
        }
        @if (d.suscripcion.cancelar_al_final && !regresoGratis()) {
          <p class="aviso" role="status">
            La suscripción está programada para terminar al final del periodo actual.
          </p>
        }
        @if (
          d.plan.clave === 'gratis' && visible() && acceso.permite({ permiso: 'datos.exportar' })
        ) {
          @if (!regresoGratis()) {
            <ion-button
              class="boton-historial"
              fill="outline"
              [attr.aria-expanded]="historialAbierto()"
              (click)="historialAbierto.set(!historialAbierto())"
            >
              {{ historialAbierto() ? 'Ocultar historial' : 'Consultar historial y exportar' }}
            </ion-button>
          }
          @if (regresoGratis() || historialAbierto()) {
            <nu-historial-negocio [zonaHoraria]="zonaHoraria()" />
          }
        }
        <div class="columnas">
          <section aria-labelledby="uso-titulo">
            <h2 id="uso-titulo">Uso del negocio</h2>
            <p class="ayuda">
              Uso confirmado en el servidor. Los cambios pendientes se reflejan al sincronizar.
            </p>
            <ul class="limites">
              @for (r of recursos(); track r.clave) {
                <li>
                  <div class="linea">
                    <h3>{{ r.titulo }}</h3>
                    <span class="cifra"
                      >{{ r.usado }}{{ r.unidad }} <span class="ayuda">de</span>
                      {{ r.maximo === 'Sin límite' ? 'ilimitados' : r.maximo + r.unidad }}</span
                    >
                  </div>
                  @if (r.porcentaje !== null) {
                    <ion-progress-bar
                      aria-hidden="true"
                      [value]="r.porcentaje / 100"
                      [color]="r.lleno ? 'danger' : 'primary'"
                    />
                  }
                  @if (r.rebasado) {
                    <p class="limite-alerta">
                      Superas el límite actual. Tus registros se conservan; no podrás agregar más.
                    </p>
                  } @else if (r.lleno) {
                    <p class="limite-alerta">Límite alcanzado.</p>
                  }
                </li>
              }
            </ul>
          </section>
          <section aria-labelledby="modulos-titulo">
            <h2 id="modulos-titulo">Módulos de la suscripción</h2>
            <ion-list lines="full">
              @for (m of modulos; track m) {
                <ion-item
                  ><ion-label>{{ capacidades[m] }}</ion-label
                  ><span slot="end" class="disponibilidad">{{
                    d.capacidades.includes(m) ? 'Incluido' : 'No incluido'
                  }}</span></ion-item
                >
              }
            </ion-list>
            <h2 class="funciones-titulo">Funciones incluidas</h2>
            <ul class="funciones">
              @for (f of funciones(); track f) {
                <li>{{ capacidades[f] }}</li>
              } @empty {
                <li>Este plan incluye las funciones básicas de sus módulos.</li>
              }
            </ul>
          </section>
        </div>
        <section class="vigencia" aria-labelledby="vigencia-titulo">
          <h2 id="vigencia-titulo">Vigencia</h2>
          <dl>
            <div>
              <dt>Inicio</dt>
              <dd>{{ fecha(d.suscripcion.inicio_en) }}</dd>
            </div>
            <div>
              <dt>{{ regresoGratis() ? 'Fin del periodo pagado' : 'Fin del periodo actual' }}</dt>
              <dd>
                {{
                  d.suscripcion.periodo_actual_fin
                    ? fecha(d.suscripcion.periodo_actual_fin)
                    : 'Sin fecha de término'
                }}
              </dd>
            </div>
          </dl>
        </section>
      }
    </main></ion-content
  >`,
})
export class PlanPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly sesion = inject(SessionService);
  private readonly revision = signal(0);
  readonly revisionTitular = signal(0);
  readonly revisionPago = signal(0);
  readonly visible = signal(true);
  readonly historialAbierto = signal(false);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly datos = signal<EmpresaSuscripcionRespuesta | null>(null);
  readonly zonaHoraria = computed(() => this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'UTC');
  readonly regresoGratis = computed(() => {
    const datos = this.datos();
    return (
      datos?.plan.clave === 'gratis' &&
      datos.modo === 'escritura' &&
      (datos.estado_efectivo === 'vencida' || datos.estado_efectivo === 'cancelada')
    );
  });
  readonly capacidades = CAPACIDADES;
  readonly modulos = MODULOS;
  readonly importe = formatearImporte;
  readonly estados = {
    prueba: 'En prueba',
    activa: 'Activa',
    en_gracia: 'En gracia',
    vencida: 'Vencida',
    cancelada: 'Cancelada',
  };
  readonly modos = {
    escritura: 'Puedes registrar y editar información.',
    lectura: 'Solo consulta.',
    exportacion: 'Solo exportación.',
  };
  readonly funciones = computed(
    () => this.datos()?.capacidades.filter((c) => !MODULOS.some((m) => m === c)) ?? [],
  );
  readonly recursos = computed(() => {
    const d = this.datos();
    if (!d) return [];
    return RECURSOS.map(([clave, titulo]) => {
      const r = d.limites[clave];
      return {
        clave,
        titulo,
        usado: formatearUso(r.usado),
        maximo: r.maximo === null ? 'Sin límite' : formatearUso(String(r.maximo)),
        unidad: clave === 'archivos_mb' ? ' MB' : '',
        ...detalleUso(r.usado, r.maximo),
      };
    });
  });
  constructor() {
    effect((limpiar) => {
      const contexto = this.acceso.sesion();
      const enLinea = this.red.enLinea();
      this.revision();
      this.datos.set(null);
      this.error.set('');
      this.cargando.set(false);
      if (!contexto) this.historialAbierto.set(false);
      if (!contexto || !enLinea || !this.acceso.permite({ permiso: 'plan.administrar' })) return;
      this.cargando.set(true);
      const consulta = this.api
        .request('GET', '/empresa/suscripcion', empresaSuscripcionRespuestaSchema, {
          silenciosa: true,
        })
        .subscribe({
          next: (d) => {
            if (this.acceso.sesion() !== contexto) return;
            this.datos.set(d);
            this.cargando.set(false);
            if (
              d.plan.id !== contexto.suscripcion.plan.id ||
              d.suscripcion.periodicidad !== contexto.suscripcion.suscripcion.periodicidad
            )
              void this.sesion.renovar().catch(() => {});
          },
          error: (e: unknown) => {
            if (this.acceso.sesion() !== contexto) return;
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo consultar el plan. Vuelve a intentar.',
            );
            this.cargando.set(false);
          },
        });
      limpiar(() => consulta.unsubscribe());
    });
  }
  actualizar() {
    this.revision.update((n) => n + 1);
  }
  actualizarPorPago(confirmado: boolean) {
    this.revisionPago.update((n) => n + 1);
    if (confirmado && this.acceso.sesion()?.suscripcion.plan.clave === 'gratis') {
      // Al actualizar el acceso, la vista se vuelve a cargar una sola vez.
      void this.sesion.renovar().catch(() => this.actualizar());
      return;
    }
    this.actualizar();
  }
  titularActualizado() {
    this.revisionTitular.update((n) => n + 1);
  }
  ionViewWillEnter() {
    this.visible.set(true);
    this.actualizar();
  }
  ionViewWillLeave() {
    this.visible.set(false);
    this.historialAbierto.set(false);
  }
  fecha(valor: string) {
    return new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: this.zonaHoraria(),
    }).format(new Date(valor));
  }
}
