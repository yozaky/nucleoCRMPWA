import { Component, signal, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonContent,
  IonButton,
  IonSelect,
  IonSelectOption,
  IonInput,
  IonTextarea,
  IonList,
  IonItem,
  IonLabel,
  IonAlert,
} from '@ionic/angular';
import {
  incidenteListaSchema,
  incidenteDetalleSchema,
  incidenteCrearSchema,
  crearId,
  type IncidenteCrear,
} from 'shared';
import { VistaPrivada } from './vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-incidentes',
  imports: [
    RouterLink,
    IonContent,
    IonButton,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonTextarea,
    IonList,
    IonItem,
    IonLabel,
    IonAlert,
    EsqueletoListaComponent,
  ],
  styleUrls: ['./administracion.css', '../crm/privacidad-cliente.css'],
  styles: `
    .formulario {
      display: grid;
      gap: var(--nu-space-24);
      max-inline-size: 48rem;
    }
    .formulario ion-button {
      justify-self: start;
    }
    .filtro {
      max-inline-size: 24rem;
      margin-block: var(--nu-space-24);
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a routerLink="/ajustes">Volver a Ajustes</a>
          <h1>Incidentes de seguridad</h1>
        </div>
        <ion-button
          fill="outline"
          [disabled]="!vista.puedeConsultar() || vista.cargando() || vista.ocupado()"
          (click)="consultar()"
          >Actualizar registros</ion-button
        >
      </header>
      <p>
        Registra detección, contención y evaluación. Evita nombres, contraseñas y datos sensibles.
        La app no envía avisos a personas ni autoridades.
      </p>
      @if (vista.error()) {
        <p class="error" role="alert">{{ vista.error() }}</p>
      }
      @if (vista.requiereConsulta()) {
        <p class="aviso">Actualiza los registros antes de reintentar. La captura se conserva.</p>
      }
      @if (!vista.red.enLinea()) {
        <p class="aviso" role="status">
          Sin conexión. Conéctate para registrar o consultar cambios.
        </p>
      }
      @if (nueva()) {
        <section>
          <h2>Registrar incidente</h2>
          <div class="formulario">
            <ion-input
              label="Fecha y hora de detección"
              type="datetime-local"
              labelPlacement="stacked"
              fill="outline"
              helperText="Hora de este dispositivo."
              [value]="fecha()"
              [disabled]="!editable()"
              (ionInput)="fecha.set($event.detail.value ?? '')"
              (ionBlur)="tocado.set(true)"
            />
            <ion-select
              label="Severidad inicial"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="severidad()"
              [disabled]="!editable()"
              (ionChange)="severidad.set($event.detail.value)"
              ><ion-select-option value="baja">Baja</ion-select-option
              ><ion-select-option value="media">Media</ion-select-option
              ><ion-select-option value="alta">Alta</ion-select-option></ion-select
            >
            <ion-textarea
              label="Descripción sin datos personales"
              labelPlacement="stacked"
              fill="outline"
              [autoGrow]="true"
              maxlength="10000"
              [value]="descripcion()"
              [disabled]="!editable()"
              (ionInput)="descripcion.set($event.detail.value ?? '')"
              (ionBlur)="tocado.set(true)"
            />
            <p class="ayuda">
              Indica lo observado y el alcance inicial, con al menos 10 caracteres. Conserva
              evidencias técnicas por un medio restringido.
            </p>
            @if (tocado() && !entrada()) {
              <p class="error">
                Indica fecha de detección, severidad y una descripción de al menos 10 caracteres.
              </p>
            }
            @if (intento()) {
              <p class="aviso">
                Se conserva la misma captura para confirmar el registro sin duplicarlo.
              </p>
            }
            <ion-button [disabled]="!vista.habilitado() || !entrada()" (click)="registrar()">{{
              intento() ? 'Reintentar registro' : 'Registrar incidente'
            }}</ion-button>
            <ion-button fill="outline" (click)="cancelarCaptura()">Volver a registros</ion-button>
          </div>
        </section>
      } @else {
        <ion-button fill="outline" [disabled]="!vista.habilitado()" (click)="nueva.set(true)"
          >Nuevo incidente</ion-button
        >
        <div class="filtro">
          <ion-select
            label="Estado de incidentes"
            labelPlacement="stacked"
            fill="outline"
            interface="popover"
            [value]="estado()"
            [disabled]="vista.cargando()"
            (ionChange)="filtrar($event.detail.value)"
            ><ion-select-option value="">Todos</ion-select-option
            ><ion-select-option value="abierto">Abierto</ion-select-option
            ><ion-select-option value="contenido">Contenido</ion-select-option
            ><ion-select-option value="cerrado">Cerrado</ion-select-option></ion-select
          >
        </div>
        @if (vista.cargando() && !vista.datos()) {
          <nu-esqueleto-lista />
        }
        @if (vista.datos(); as d) {
          @if (!d.datos.length) {
            <p>
              No hay incidentes con este estado. Puedes registrar uno cuando detectes un hecho que
              requiera revisión.
            </p>
          }
          <div class="historial-movil">
            <ion-list>
              @for (f of d.datos; track f.id) {
                <ion-item [routerLink]="['/ajustes/incidentes', f.id]" [detail]="true"
                  ><ion-label class="ion-text-wrap"
                    ><h2>{{ titulo(f.estado) }} · Severidad {{ f.severidad }}</h2>
                    <p>Detección: {{ fechaHora(f.detectado_en) }}</p></ion-label
                  ></ion-item
                >
              }
            </ion-list>
          </div>
          <div class="tabla">
            <table>
              <caption>
                Incidentes registrados en el negocio
              </caption>
              <thead>
                <tr>
                  <th scope="col">Detección</th>
                  <th scope="col">Severidad</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Detalle</th>
                </tr>
              </thead>
              <tbody>
                @for (f of d.datos; track f.id) {
                  <tr>
                    <td>{{ fechaHora(f.detectado_en) }}</td>
                    <td>{{ f.severidad }}</td>
                    <td>{{ titulo(f.estado) }}</td>
                    <td><a [routerLink]="['/ajustes/incidentes', f.id]">Ver incidente</a></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <nav class="paginacion" aria-label="Páginas de incidentes">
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
      }
    </main>
    <ion-alert
      [isOpen]="vista.dialogo() !== null"
      [header]="vista.dialogo()?.titulo"
      [message]="vista.dialogo()?.mensaje"
      [buttons]="vista.botones()"
      (didDismiss)="vista.cerrarDialogo($event)"
  /></ion-content>`,
})
export class IncidentesPage {
  readonly tocado = signal(false);
  private readonly router = inject(Router);
  private idCaptura = crearId();
  private cursor: string | null = null;
  readonly nueva = signal(false);
  readonly descripcion = signal('');
  readonly fecha = signal('');
  readonly severidad = signal('');
  readonly estado = signal('');
  readonly cursores = signal<Array<string | null>>([]);
  readonly intento = signal<IncidenteCrear | null>(null);
  readonly vista = new VistaPrivada(
    () => '/privacidad/incidentes',
    incidenteListaSchema,
    () => {
      this.limpiar();
      this.estado.set('');
      this.cursores.set([]);
      this.cursor = null;
    },
  );
  ionViewWillEnter() {
    this.vista.entrar();
  }
  ionViewWillLeave() {
    this.vista.salir();
  }
  private limpiar() {
    this.tocado.set(false);
    this.nueva.set(false);
    this.descripcion.set('');
    this.fecha.set('');
    this.severidad.set('');
    this.intento.set(null);
    this.idCaptura = crearId();
  }
  editable() {
    return this.vista.habilitado() && !this.intento();
  }
  entrada() {
    if (this.intento()) return this.intento();
    const f = new Date(this.fecha());
    if (!Number.isFinite(f.getTime())) return null;
    const e = incidenteCrearSchema.safeParse({
      id: this.idCaptura,
      descripcion: this.descripcion(),
      severidad: this.severidad(),
      detectado_en: f.toISOString(),
    });
    return e.success ? e.data : null;
  }
  titulo(e: string) {
    return e === 'abierto' ? 'Abierto' : e === 'contenido' ? 'Contenido' : 'Cerrado';
  }
  fechaHora(v: string) {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(v),
    );
  }
  async consultar() {
    if (await this.vista.cargar(this.estado() ? { estado: this.estado() } : {})) {
      this.cursor = null;
      this.cursores.set([]);
    }
  }
  async filtrar(v: unknown) {
    if (typeof v !== 'string' || !['', 'abierto', 'contenido', 'cerrado'].includes(v)) return;
    const anterior = this.estado();
    this.estado.set(v);
    if (!(await this.vista.cargar(v ? { estado: v } : {}))) this.estado.set(anterior);
    else {
      this.cursor = null;
      this.cursores.set([]);
    }
  }
  async siguiente() {
    const c = this.vista.datos()?.siguiente_cursor;
    if (!c) return;
    const ant = this.cursor;
    if (
      await this.vista.cargar({ ...(this.estado() ? { estado: this.estado() } : {}), cursor: c })
    ) {
      this.cursores.update((v) => [...v, ant]);
      this.cursor = c;
    }
  }
  async anterior() {
    const c = this.cursores().at(-1);
    if (c === undefined) return;
    if (
      await this.vista.cargar({
        ...(this.estado() ? { estado: this.estado() } : {}),
        ...(c ? { cursor: c } : {}),
      })
    ) {
      this.cursor = c;
      this.cursores.update((v) => v.slice(0, -1));
    }
  }
  async registrar() {
    const e = this.entrada();
    if (!e || !this.vista.habilitado()) return;
    if (
      !(await this.vista.confirmar(
        'Registrar incidente',
        'Se guardará un registro privado del negocio. Esta acción no envía avisos externos.',
      ))
    )
      return;
    this.intento.set(e);
    const r = await this.vista.escribir(
      'POST',
      '/privacidad/incidentes',
      incidenteDetalleSchema,
      e,
      'Incidente registrado.',
    );
    if (r) {
      this.limpiar();
      await this.router.navigate(['/ajustes/incidentes', r.id]);
    }
  }
  sucio() {
    return !!this.descripcion() || !!this.fecha() || !!this.severidad() || !!this.intento();
  }
  puedeSalir() {
    return (
      !this.vista.ocupado() &&
      (!this.sucio() ||
        this.vista.confirmar(
          'Descartar captura',
          'La captura de este incidente se descartará. Si no pudiste confirmar una respuesta, consulta los registros antes de crear otro.',
          'Descartar captura',
        ))
    );
  }
  async cancelarCaptura() {
    if (await this.puedeSalir()) this.limpiar();
  }
}
