import { CdkTrapFocus, LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { compararImportes } from 'shared';
import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonProgressBar,
  IonRadio,
  IonRadioGroup,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { AvatarInicialesComponent } from '../shared/avatar-iniciales.component.js';
import { EstadoLocalComponent } from '../shared/estado-local.component.js';
import {
  EstadoEtiquetaComponent,
  type EstadoEtiqueta,
} from '../shared/estado-etiqueta.component.js';
import { EsqueletoListaComponent } from '../shared/esqueleto-lista.component.js';
import { ImporteComponent } from '../shared/importe.component.js';
import { VacioComponent } from '../shared/vacio.component.js';
import { CampoComponent, ControlCampoDirective } from '../shared/campo.component.js';
import { OneUiPersonalizacionComponent } from '../shared/oneui-personalizacion.component.js';
import { ejecutarFlip, RippleOneUiDirective } from '../shared/motion-ui.js';

@Component({
  selector: 'nu-estilos',
  standalone: true,
  imports: [
    CampoComponent,
    ControlCampoDirective,
    CdkTrapFocus,
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonModal,
    IonProgressBar,
    IonRadio,
    IonRadioGroup,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
    AvatarInicialesComponent,
    EstadoEtiquetaComponent,
    EstadoLocalComponent,
    EsqueletoListaComponent,
    ImporteComponent,
    VacioComponent,
    OneUiPersonalizacionComponent,
    RippleOneUiDirective,
  ],
  template: `
    <ion-content>
      <div class="contenido p-6">
        <header class="hero-oneui mb-6">
          <h1 class="m-0 t-big-oneui">Estilos</h1>
          <p class="mt-2 mb-2 text-sm text-nu-text-muted">
            Galería One UI 9 sobre Ionic con ejemplos sintéticos para validar el diseño.
          </p>
          <a routerLink="/ajustes">Personalizar tema en Ajustes</a>
        </header>

        <section aria-labelledby="galeria-oneui-titulo">
          <h2 id="galeria-oneui-titulo">Galería One UI 9</h2>
          <div class="oui-grid">
            <article class="oui-demo">
              <h3>Tabs y Segmentos</h3>
              <p class="detalle">Indicador elástico en píldora.</p>
              <ion-segment
                [value]="tabActiva()"
                (ionChange)="tabActiva.set($any($event).detail.value)"
              >
                <ion-segment-button value="resumen">Resumen</ion-segment-button>
                <ion-segment-button value="actividad">Actividad</ion-segment-button>
                <ion-segment-button value="ajustes">Ajustes</ion-segment-button>
              </ion-segment>
              <p class="detalle">
                @switch (tabActiva()) {
                  @case ('resumen') {
                    Tienes 3 tareas pendientes para hoy.
                  }
                  @case ('actividad') {
                    Última sincronización: hace 5 min.
                  }
                  @default {
                    Preferencias de la cuenta.
                  }
                }
              </p>
            </article>

            <article class="oui-demo">
              <h3>Stepper</h3>
              <p class="detalle">La línea se rellena al avanzar.</p>
              <ol class="oui-stp" aria-label="Pasos de ejemplo">
                @for (n of [1, 2, 3, 4]; track n) {
                  <li [class.on]="n <= pasoStepper()">
                    <b>{{ n }}</b>
                    @if (n < 4) {
                      <s></s>
                    }
                  </li>
                }
              </ol>
              <div class="acciones">
                <ion-button fill="outline" (click)="moverStepper(-1)">Atrás</ion-button>
                <ion-button (click)="moverStepper(1)">Siguiente</ion-button>
              </div>
              <p class="detalle" aria-live="polite">Paso {{ pasoStepper() }} de 4</p>
            </article>

            <article class="oui-demo">
              <h3>Controles One UI 9</h3>
              <p class="detalle">Switch, checkbox, radio y progreso con respuesta táctil.</p>
              <ion-list lines="none" class="oui-lst-demo">
                <ion-item>
                  <ion-toggle justify="space-between" [checked]="true">Notificaciones</ion-toggle>
                </ion-item>
                <ion-item>
                  <ion-checkbox justify="space-between" [checked]="true"
                    >Acepto condiciones</ion-checkbox
                  >
                </ion-item>
              </ion-list>
              <ion-radio-group value="m" class="acciones">
                <ion-radio value="s">S</ion-radio>
                <ion-radio value="m">M</ion-radio>
                <ion-radio value="l">L</ion-radio>
              </ion-radio-group>
              <ion-progress-bar [value]="progresoDemo()" />
              <div class="acciones">
                <button
                  type="button"
                  class="oui-btn oui-btn--tonal"
                  nuRipple
                  (click)="subirProgreso()"
                >
                  +20 %
                </button>
              </div>
            </article>

            <article class="oui-demo oui-w2">
              <h3>Personalización en vivo (disponible en Ajustes)</h3>
              <nu-oneui-personalizacion />
            </article>
          </div>
        </section>

        <section aria-labelledby="colores">
          <h2 id="colores">Colores</h2>
          <ul class="paleta">
            @for (token of tokens; track token) {
              <li>
                <span
                  class="muestra"
                  [style.background]="'var(' + token + ')'"
                  aria-hidden="true"
                ></span
                ><code>{{ token }}</code>
              </li>
            }
          </ul>
        </section>
        <section aria-labelledby="tipografia">
          <h2 id="tipografia">Tipografía</h2>
          <div class="escala">
            @for (tamano of tamanos; track tamano) {
              <p [style.font-size]="'var(--nu-font-' + tamano + ')'">{{ tamano }} px · Núcleo</p>
            }
          </div>
          <p>Importes exactos, con cifras tabulares:</p>
          <div class="importes">
            <nu-importe monto="1234.50" /><nu-importe monto="-0.01" /><nu-importe
              monto="999999999999.99"
            />
          </div>
        </section>
        <section aria-labelledby="botones">
          <h2 id="botones">Botones y formulario</h2>
          <form class="oui-demo" (submit)="guardar($event)" novalidate>
            <ion-input
              label="Nombre del cliente"
              labelPlacement="stacked"
              fill="outline"
              autocomplete="name"
              inputmode="text"
              required
              [formControl]="nombre"
              helperText="Usa un nombre de prueba."
              errorText="Escribe el nombre del cliente."
            />
            <div class="acciones mt-4">
              <ion-button type="submit"
                ><ion-icon name="add-outline" slot="start" aria-hidden="true" />Guardar
                ejemplo</ion-button
              >
              <ion-button fill="outline" (click)="modalAbierto.set(true)">Vista previa</ion-button>
              <ion-button fill="clear" (click)="limpiar()">Limpiar</ion-button>
            </div>
          </form>
          <p class="aviso-formulario text-sm text-nu-text-muted">{{ aviso() }}</p>
        </section>
        <section aria-labelledby="campos-con-ayuda">
          <h2 id="campos-con-ayuda">Campos con ayuda en línea</h2>
          <div class="campos-con-ayuda oui-demo">
            <nu-campo
              nombre="Referencia del cliente"
              [obligatorio]="true"
              ayuda="Usa una referencia interna para distinguir clientes con el mismo nombre."
              ejemplo="Mostrador 02"
            >
              <ion-input
                nuControl
                label="Referencia del cliente"
                labelPlacement="stacked"
                fill="outline"
                [formControl]="referencia"
                required
                helperText="Usa solo datos de prueba."
                errorText="Escribe una referencia para continuar."
              />
            </nu-campo>
            <nu-campo
              nombre="Condición de venta"
              ayuda="Crédito significa que el cliente puede pagar después de la venta."
              ejemplo="Crédito a 15 días."
            >
              <ion-select
                nuControl
                label="Condición de venta"
                labelPlacement="stacked"
                fill="outline"
                interface="popover"
                value="contado"
                helperText="Elige cómo se acordó el cobro."
              >
                <ion-select-option value="contado">Contado</ion-select-option>
                <ion-select-option value="credito">Crédito</ion-select-option>
              </ion-select>
            </nu-campo>
            <nu-campo
              nombre="Observaciones de ejemplo"
              ayuda="Anota únicamente información necesaria para atender al cliente."
              ejemplo="Entrega por la mañana."
            >
              <ion-textarea
                nuControl
                label="Observaciones de ejemplo"
                labelPlacement="stacked"
                fill="outline"
                helperText="Evita datos sensibles."
              />
            </nu-campo>
          </div>
        </section>
        <section aria-labelledby="estados">
          <h2 id="estados">Estados de documento</h2>
          <div class="estados">
            @for (estado of estados; track estado) {
              <nu-estado-etiqueta [estado]="estado" />
            }
          </div>
        </section>
        <section aria-labelledby="estado-local">
          <h2 id="estado-local">Estado local</h2>
          <div class="estados">
            <nu-estado-local [pendiente]="true" />
            <nu-estado-local [revisar]="true" />
          </div>
        </section>
        <section aria-labelledby="lista" class="nu-vista-lista">
          <h2 id="lista">Lista</h2>
          <p class="detalle">La misma colección se muestra como tabla desde 992 px.</p>
          <div class="acciones" aria-label="Orden de clientes">
            <ion-button fill="outline" (click)="ordenar('nombre')"
              >Cliente ({{
                columna() === 'nombre' ? (ascendente() ? 'A a Z' : 'Z a A') : 'ordenar'
              }})</ion-button
            >
            <ion-button fill="outline" (click)="ordenar('saldo')">Saldo</ion-button>
          </div>
          <p class="detalle">
            Orden actual: {{ columna() === 'nombre' ? 'nombre' : 'saldo' }},
            {{ ascendente() ? 'ascendente' : 'descendente' }}.
          </p>
          <ion-list lines="full" class="lista-oneui">
            @for (cliente of clientes(); track cliente.nombre) {
              <ion-item
                ><nu-avatar-iniciales slot="start" [nombre]="cliente.nombre" /><ion-label
                  ><span class="nombre">{{ cliente.nombre }}</span
                  ><span class="detalle">Cliente de ejemplo</span></ion-label
                ><nu-importe slot="end" [monto]="cliente.saldo"
              /></ion-item>
            }
          </ion-list>
        </section>
        <section aria-labelledby="tabla" class="nu-vista-tabla">
          <h2 id="tabla">Tabla</h2>
          <p class="detalle">Mismos clientes y orden que la lista móvil. Datos sintéticos.</p>
          <div class="nu-tabla-contenedor">
            <table class="nu-tabla">
              <caption class="sr-only">
                Saldos sintéticos de clientes
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    [attr.aria-sort]="
                      columna() === 'nombre' ? (ascendente() ? 'ascending' : 'descending') : null
                    "
                  >
                    <button type="button" (click)="ordenar('nombre')">
                      Cliente ({{
                        columna() === 'nombre' ? (ascendente() ? 'A a Z' : 'Z a A') : 'ordenar'
                      }})
                    </button>
                  </th>
                  <th
                    scope="col"
                    class="nu-columna-numero"
                    [attr.aria-sort]="
                      columna() === 'saldo' ? (ascendente() ? 'ascending' : 'descending') : null
                    "
                  >
                    <button type="button" (click)="ordenar('saldo')">Saldo</button>
                  </th>
                </tr>
              </thead>
              <tbody>
                @for (cliente of clientes(); track cliente.nombre) {
                  <tr>
                    <th scope="row">{{ cliente.nombre }}</th>
                    <td class="nu-columna-numero"><nu-importe [monto]="cliente.saldo" /></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
        <section aria-labelledby="avisos">
          <h2 id="avisos">Avisos</h2>
          <div class="aviso">
            <ion-icon name="alert-circle-outline" aria-hidden="true" />
            <p>Sin conexión. Tus cambios se enviarán cuando haya internet.</p>
            <span class="nu-cifra">2 pendientes</span>
          </div>
          <p class="text-nu-danger">No se pudo guardar. Revisa tu conexión e intenta de nuevo.</p>
        </section>
        <section aria-labelledby="vacio">
          <h2 id="vacio">Lista vacía</h2>
          <nu-vacio
            mensaje="Todavía no tienes clientes."
            accion="Crear cliente de ejemplo"
            icono="people-outline"
            (accionElegida)="anunciarVacio()"
          />
        </section>
        <section aria-labelledby="carga">
          <h2 id="carga">Carga de lista</h2>
          <nu-esqueleto-lista [filas]="2" />
        </section>
        <section aria-labelledby="iconos">
          <h2 id="iconos">Iconos</h2>
          <div class="iconos">
            <ion-icon name="people-outline" aria-label="Clientes" /><ion-icon
              name="cube-outline"
              aria-label="Productos"
            /><ion-icon name="document-text-outline" aria-label="Documentos" />
          </div>
        </section>
      </div>
    </ion-content>
    <ion-modal
      [isOpen]="modalAbierto()"
      (didDismiss)="modalAbierto.set(false)"
      aria-label="Vista previa del documento"
    >
      <ng-template>
        <div class="marco-modal" cdkTrapFocus [cdkTrapFocusAutoCapture]="true">
          <ion-header
            ><ion-toolbar
              ><ion-title>Vista previa</ion-title
              ><ion-buttons slot="end"
                ><button
                  type="button"
                  class="cerrar-modal"
                  aria-label="Cerrar vista previa"
                  (click)="modalAbierto.set(false)"
                >
                  <ion-icon
                    name="close-outline"
                    slot="icon-only"
                    aria-hidden="true"
                  /></button></ion-buttons></ion-toolbar
          ></ion-header>
          <ion-content
            ><section class="p-6">
              <h2 class="mt-0">Nota de venta de ejemplo</h2>
              <p>Los datos son sintéticos.</p>
              <nu-importe monto="1234.50" /></section
          ></ion-content>
        </div>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .hero-oneui {
      padding: 12px 0 8px;
    }
    .t-big-oneui {
      font-size: clamp(2.25rem, 6vw, 3rem);
      font-weight: 700;
      line-height: 1.1;
    }
    .oui-grid {
      display: grid;
      gap: 16px;
      grid-template-columns: 1fr;
    }
    @media (min-width: 768px) {
      .oui-grid {
        grid-template-columns: repeat(2, 1fr);
      }
      .oui-w2 {
        grid-column: span 2;
      }
    }
    .oui-stp {
      display: flex;
      align-items: center;
      gap: 0;
      padding: 0;
      margin: 0;
    }
    .oui-stp li {
      list-style: none;
      display: flex;
      align-items: center;
      flex: 1;
    }
    .oui-stp li:last-child {
      flex: none;
    }
    .oui-stp b {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      border: 2px solid var(--nu-borde-suave);
      flex: none;
      transition: all var(--oui-t3) var(--oui-emph);
    }
    .oui-stp .on b {
      background: var(--nu-primary);
      border-color: var(--nu-primary);
      color: var(--nu-on-primary);
    }
    .oui-stp s {
      flex: 1;
      height: 3px;
      background: var(--nu-borde-suave);
      margin: 0 6px;
      border-radius: 3px;
      position: relative;
      overflow: hidden;
      text-decoration: none;
    }
    .oui-stp s::after {
      content: '';
      position: absolute;
      inset: 0;
      background: var(--nu-primary);
      transform: scaleX(0);
      transform-origin: left;
      transition: transform var(--oui-t3) var(--oui-emph);
    }
    .oui-stp .on s::after {
      transform: none;
    }
    .oui-lst-demo {
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
    }
    .campos-con-ayuda {
      display: grid;
      gap: var(--nu-space-24);
      max-width: 48rem;
    }
    .marco-modal {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .cerrar-modal {
      display: inline-grid;
      place-items: center;
      min-width: var(--nu-touch-min);
      min-height: var(--nu-touch-min);
      border: 0;
      border-radius: 999px;
      background: var(--nu-surface-2);
      color: var(--nu-primary);
      cursor: pointer;
    }
    .contenido {
      max-inline-size: 72rem;
    }
    section {
      margin-block-end: var(--nu-space-32);
    }
    h2 {
      margin-block-start: 0;
    }
    .paleta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: var(--nu-space-8) var(--nu-space-24);
      padding: 0;
      list-style: none;
    }
    .paleta li {
      display: flex;
      align-items: center;
      gap: var(--nu-space-8);
      min-height: var(--nu-space-24);
    }
    code {
      font-family: var(--nu-font-family);
      font-size: var(--nu-font-14);
    }
    .muestra {
      width: var(--nu-space-24);
      height: var(--nu-space-24);
      border-radius: 8px;
      border: var(--nu-border-width) solid var(--nu-border);
      flex-shrink: 0;
    }
    .escala {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-16);
      align-items: baseline;
    }
    .escala p {
      margin: 0;
    }
    .importes {
      max-width: 20rem;
    }
    .importes nu-importe {
      display: block;
    }
    form {
      max-width: 40rem;
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-8);
    }
    ion-button {
      margin: 0;
    }
    .estados {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-8);
    }
    .lista-oneui {
      padding: 0;
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
    }
    .nombre {
      display: block;
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
      overflow-wrap: anywhere;
    }
    .nu-vista-lista ion-label {
      white-space: normal;
      min-inline-size: 0;
    }
    .detalle {
      display: block;
      font-size: var(--nu-font-14);
      color: var(--nu-text-muted);
    }
    .aviso {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--nu-space-8);
      padding: var(--nu-space-14, 14px);
      border-radius: var(--oui-rc);
      border: 1px solid var(--nu-borde-suave);
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
    }
    .aviso p {
      margin: 0;
      flex: 1 1 16rem;
    }
    ion-icon {
      width: 24px;
      height: 24px;
    }
    .iconos {
      display: flex;
      gap: var(--nu-space-16);
      color: var(--nu-primary);
    }
    @media (max-width: 767px) {
      ion-item nu-importe {
        font-size: var(--nu-font-14);
      }
    }
  `,
})
export class EstilosPage {
  private readonly announcer = inject(LiveAnnouncer);
  readonly tabActiva = signal<'resumen' | 'actividad' | 'ajustes'>('resumen');
  readonly pasoStepper = signal(1);
  readonly progresoDemo = signal(0.6);
  readonly tokens = [
    '--nu-bg',
    '--nu-surface',
    '--nu-surface-2',
    '--nu-border',
    '--nu-text',
    '--nu-text-muted',
    '--nu-primary',
    '--nu-on-primary',
    '--nu-primary-soft',
    '--nu-accent',
    '--nu-accent-soft',
    '--nu-success',
    '--nu-success-soft',
    '--nu-warning',
    '--nu-warning-soft',
    '--nu-danger',
    '--nu-danger-soft',
  ];
  readonly tamanos = [12, 14, 16, 18, 20, 24, 30];
  readonly estados: EstadoEtiqueta[] = [
    'borrador',
    'pendiente',
    'enviada',
    'aceptada',
    'rechazada',
    'convertida',
    'confirmado',
    'emitida',
    'parcial',
    'pagada',
    'surtido',
    'cancelado',
    'cancelada',
    'vencida',
  ];
  readonly nombre = new FormControl('Comercial Prueba', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/u)],
  });
  readonly referencia = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  readonly aviso = signal('');
  readonly modalAbierto = signal(false);
  readonly ascendente = signal(true);
  readonly columna = signal<'nombre' | 'saldo'>('nombre');
  readonly clientes = computed(() => {
    const clientes = [
      { nombre: 'Comercial Prueba', saldo: '1234.50' },
      { nombre: 'Tienda Ejemplo', saldo: '-25.00' },
    ];
    return clientes.sort(
      (a, b) =>
        (this.columna() === 'nombre'
          ? a.nombre.localeCompare(b.nombre, 'es-MX')
          : compararImportes(a.saldo, b.saldo)) * (this.ascendente() ? 1 : -1),
    );
  });

  moverStepper(delta: number): void {
    this.pasoStepper.update((p) => Math.max(1, Math.min(4, p + delta)));
  }

  subirProgreso(): void {
    this.progresoDemo.update((v) => (v >= 1 ? 0.2 : Math.min(1, Number((v + 0.2).toFixed(2)))));
  }

  ordenar(columna: 'nombre' | 'saldo'): void {
    const filas = typeof document !== 'undefined' ? document.querySelectorAll('tbody tr') : [];
    ejecutarFlip(filas, () => {
      this.ascendente.set(this.columna() === columna ? !this.ascendente() : true);
      this.columna.set(columna);
    });
    void this.announcer.announce(
      `Clientes ordenados por ${columna === 'nombre' ? 'nombre' : 'saldo'}, ${this.ascendente() ? 'ascendente' : 'descendente'}.`,
    );
  }

  guardar(evento: Event): void {
    evento.preventDefault();
    this.nombre.markAsTouched();
    if (this.nombre.invalid) return;
    this.aviso.set('Ejemplo guardado en esta vista.');
    void this.announcer.announce(this.aviso());
  }
  limpiar(): void {
    this.nombre.reset('');
    this.aviso.set('');
  }
  anunciarVacio(): void {
    this.aviso.set('Acción de ejemplo seleccionada.');
    void this.announcer.announce(this.aviso());
  }
}
