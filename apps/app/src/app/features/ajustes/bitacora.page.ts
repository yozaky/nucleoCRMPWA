import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonContent,
  IonButton,
  IonSelect,
  IonSelectOption,
  IonInput,
  IonList,
  IonItem,
  IonLabel,
} from '@ionic/angular';
import {
  bitacoraListaRespuestaSchema,
  bitacoraConsultaSchema,
  bitacoraAuditoriaSchema,
} from 'shared';
import { VistaPrivada } from './vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { VistaTabla } from '../../shared/vista-tabla.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
const ACCIONES: Record<string, string> = {
  crear: 'Creación',
  actualizar: 'Actualización',
  eliminar: 'Eliminación',
  exportar: 'Exportación',
  login: 'Inicio de sesión',
  login_fallido: 'Intento de acceso fallido',
  cambio_rol: 'Cambio de rol',
  cambio_plan: 'Cambio de plan',
  arco: 'Gestión ARCO',
  consultar: 'Consulta',
};
@Component({
  selector: 'nu-bitacora',
  imports: [
    RouterLink,
    IonContent,
    IonButton,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonList,
    IonItem,
    IonLabel,
    EsqueletoListaComponent,
  ],
  styleUrls: ['./administracion.css', '../crm/privacidad-cliente.css'],
  styles: `
    .filtros {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--nu-space-16);
      margin-block: var(--nu-space-24);
    }
    .referencia {
      overflow-wrap: anywhere;
      font-variant-numeric: tabular-nums;
    }
    .paginacion {
      margin-block: var(--nu-space-24);
    }
    :host .tabla {
      display: block;
      overflow: auto;
      max-block-size: min(60vh, 36rem);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-surface);
    }
    caption {
      padding: var(--nu-space-12);
    }
    @media (min-width: 992px) {
      .filtros {
        grid-template-columns: 1fr 1fr auto;
        align-items: end;
      }
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a routerLink="/ajustes">Volver a Ajustes</a>
          <h1>{{ textos.titulo }}</h1>
        </div>
      </header>
      <p>
        Consulta quién registró los cambios y cuándo. Los identificadores permiten relacionarlos con
        el registro original.
      </p>
      <p class="ayuda">
        Horarios del dispositivo. No se muestran datos de clientes, contraseñas ni contenido de
        formularios.
      </p>
      @if (vista.error()) {
        <p class="error" role="alert">{{ vista.error() }}</p>
      }
      @if (errorFiltro()) {
        <p class="error" role="alert">{{ errorFiltro() }}</p>
      }
      @if (!vista.red.enLinea()) {
        <p class="aviso" role="status">
          Sin conexión. Se muestra la última consulta de esta vista; conéctate para actualizar.
        </p>
      }
      <div class="filtros">
        <ion-select
          label="Acción"
          labelPlacement="stacked"
          fill="outline"
          interface="popover"
          [value]="accion()"
          [disabled]="vista.cargando()"
          (ionChange)="accion.set($event.detail.value)"
        >
          <ion-select-option value="">Todas las acciones</ion-select-option>
          @for (a of acciones; track a) {
            <ion-select-option [value]="a">{{ nombreAccion(a) }}</ion-select-option>
          }
        </ion-select>
        <ion-input
          label="Tipo de registro (opcional)"
          labelPlacement="stacked"
          fill="outline"
          maxlength="80"
          helperText="Por ejemplo: cliente, solicitud_arco o consentimiento."
          [value]="tipo()"
          [disabled]="vista.cargando()"
          (ionInput)="tipo.set($event.detail.value ?? '')"
        />
        <ion-button
          fill="outline"
          [disabled]="!vista.puedeConsultar() || vista.cargando()"
          (click)="consultar()"
          >{{ textos.consultar }}</ion-button
        >
      </div>
      @if (vista.cargando() && !vista.datos()) {
        <nu-esqueleto-lista />
      }
      @if (vista.datos(); as d) {
        @if (!d.datos.length) {
          <p class="vacio">
            No hay movimientos con estos filtros. Cambia los filtros y vuelve a consultar.
          </p>
        } @else if (!tabla()) {
          <div class="historial-movil">
            <ion-list aria-label="Movimientos del negocio">
              @for (f of d.datos; track f.id) {
                <ion-item
                  ><ion-label class="ion-text-wrap"
                    ><h2>{{ nombreAccion(f.accion) }} · {{ f.entidad_tipo ?? 'Sistema' }}</h2>
                    <p>{{ fecha(f.ocurrio_en) }}</p>
                    <p class="referencia">Registro {{ f.id }}</p>
                    <p class="referencia">
                      {{ f.usuario_id ? 'Usuario: ' + f.usuario_id : 'Proceso del sistema' }}
                    </p>
                    @if (f.entidad_id) {
                      <p class="referencia">Referencia: {{ f.entidad_id }}</p>
                    }
                  </ion-label></ion-item
                >
              }
            </ion-list>
          </div>
        } @else {
          <div
            class="tabla"
            tabindex="0"
            role="region"
            aria-label="Tabla de movimientos del negocio"
          >
            <table>
              <caption>
                Movimientos del negocio, del más reciente al más antiguo
              </caption>
              <thead>
                <tr>
                  <th scope="col">Fecha y hora</th>
                  <th scope="col">Acción y tipo</th>
                  <th scope="col">Usuario</th>
                  <th scope="col">Referencia</th>
                </tr>
              </thead>
              <tbody>
                @for (f of d.datos; track f.id) {
                  <tr>
                    <td>{{ fecha(f.ocurrio_en) }}</td>
                    <td>
                      {{ nombreAccion(f.accion) }}<br />{{ f.entidad_tipo ?? 'Sistema' }}
                      <p class="referencia">Registro {{ f.id }}</p>
                    </td>
                    <td class="referencia">{{ f.usuario_id ?? 'Proceso del sistema' }}</td>
                    <td class="referencia">{{ f.entidad_id ?? 'Sin referencia' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <nav class="paginacion" [attr.aria-label]="textos.paginacion">
          <ion-button
            fill="outline"
            [disabled]="!vista.puedeConsultar() || vista.cargando() || !cursores().length"
            (click)="anterior()"
            >Más recientes</ion-button
          ><ion-button
            fill="outline"
            [disabled]="!vista.puedeConsultar() || vista.cargando() || !d.siguiente_cursor"
            (click)="siguiente()"
            >Más antiguos</ion-button
          >
        </nav>
      }
    </main></ion-content
  >`,
})
export class BitacoraPage {
  readonly tabla = inject(VistaTabla).visible;
  readonly textos = TEXTOS_INTERFAZ.bitacora;
  readonly accion = signal('');
  readonly tipo = signal('');
  readonly errorFiltro = signal('');
  readonly cursores = signal<Array<string | null>>([]);
  private cursor: string | null = null;
  private filtros: Record<string, string> = {};
  readonly acciones = bitacoraAuditoriaSchema.shape.accion.options;
  readonly vista = new VistaPrivada(
    () => '/bitacora',
    bitacoraListaRespuestaSchema,
    () => {
      this.accion.set('');
      this.tipo.set('');
      this.cursores.set([]);
      this.cursor = null;
      this.filtros = {};
    },
    'bitacora.ver',
  );
  ionViewWillEnter() {
    this.vista.entrar();
  }
  ionViewWillLeave() {
    this.vista.salir();
  }
  nombreAccion(a: string) {
    return ACCIONES[a] ?? a;
  }
  fecha(v: string) {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(v),
    );
  }
  async consultar() {
    const e = bitacoraConsultaSchema.safeParse({
      ...(this.accion() ? { accion: this.accion() } : {}),
      ...(this.tipo().trim() ? { entidad_tipo: this.tipo().trim() } : {}),
      limit: '50',
    });
    if (!e.success) {
      this.errorFiltro.set(
        'Revisa el tipo: usa letras minúsculas, números y guion bajo, hasta 80 caracteres.',
      );
      return;
    }
    this.errorFiltro.set('');
    const filtros = {
      ...(e.data.accion ? { accion: e.data.accion } : {}),
      ...(e.data.entidad_tipo ? { entidad_tipo: e.data.entidad_tipo } : {}),
    };
    if (await this.vista.cargar({ ...filtros, limit: '50' })) {
      this.filtros = filtros;
      this.cursor = null;
      this.cursores.set([]);
    }
  }
  async siguiente() {
    const c = this.vista.datos()?.siguiente_cursor;
    if (!c || this.vista.cargando()) return;
    const anterior = this.cursor;
    if (await this.vista.cargar({ ...this.filtros, limit: '50', cursor: c })) {
      this.cursores.update((v) => [...v, anterior]);
      this.cursor = c;
    }
  }
  async anterior() {
    const c = this.cursores().at(-1);
    if (c === undefined || this.vista.cargando()) return;
    if (await this.vista.cargar({ ...this.filtros, limit: '50', ...(c ? { cursor: c } : {}) })) {
      this.cursor = c;
      this.cursores.update((v) => v.slice(0, -1));
    }
  }
}
