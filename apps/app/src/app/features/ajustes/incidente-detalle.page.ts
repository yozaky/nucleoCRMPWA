import { Component, signal, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import {
  IonContent,
  IonButton,
  IonSelect,
  IonSelectOption,
  IonInput,
  IonTextarea,
  IonCheckbox,
  IonAlert,
} from '@ionic/angular';
import { incidenteDetalleSchema, incidenteActualizarSchema } from 'shared';
import { VistaPrivada } from './vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-incidente-detalle',
  imports: [
    RouterLink,
    IonContent,
    IonButton,
    IonSelect,
    IonSelectOption,
    IonInput,
    IonTextarea,
    IonCheckbox,
    IonAlert,
    EsqueletoListaComponent,
  ],
  styleUrls: ['./administracion.css', '../crm/privacidad-cliente.css'],
  styles: `
    .formulario {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--nu-space-24);
      max-inline-size: 48rem;
    }
    .formulario ion-button {
      justify-self: start;
    }
    .texto {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    ion-checkbox {
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: 44px;
    }
    ion-checkbox::part(label) {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a routerLink="/ajustes/incidentes">Volver a incidentes</a>
          <h1>Incidente de seguridad</h1>
        </div>
        <ion-button
          fill="outline"
          [disabled]="!vista.puedeConsultar() || vista.ocupado() || vista.cargando()"
          (click)="vista.cargar()"
          >Actualizar incidente</ion-button
        >
      </header>
      @if (vista.error()) {
        <p class="error" role="alert">{{ vista.error() }}</p>
      }
      @if (vista.mensaje()) {
        <p class="resultado" role="status">{{ vista.mensaje() }}</p>
      }
      @if (!vista.red.enLinea()) {
        <p class="aviso" role="status">
          Sin conexión. Conéctate para consultar o registrar seguimiento.
        </p>
      }
      @if (vista.requiereConsulta()) {
        <p class="aviso">Actualiza el incidente antes de reintentar. Tu captura se conserva.</p>
      }
      @if (vista.cargando() && !vista.datos()) {
        <nu-esqueleto-lista />
      }
      @if (vista.datos(); as d) {
        <p class="estado">{{ titulo(d.estado) }} · Severidad {{ d.severidad }}</p>
        <p>Detectado: {{ fechaHora(d.detectado_en) }}</p>
        <p class="texto descripcion">{{ d.descripcion }}</p>
        <section aria-labelledby="gestiones-incidente">
          <h2 id="gestiones-incidente">Última gestión registrada</h2>
          <p class="texto">{{ d.acciones ?? 'Aún no hay acciones registradas.' }}</p>
          <p>
            {{
              d.notificado_en
                ? 'Notificación externa declarada: ' + fechaHora(d.notificado_en)
                : 'Sin constancia de notificación externa.'
            }}
          </p>
        </section>
        @if (d.estado === 'cerrado') {
          <p class="aviso">Incidente cerrado. La ficha conserva su registro y permite consulta.</p>
        }
        @if (!vista.puedeEditar()) {
          <p class="aviso">Tu acceso actual permite consultar este incidente.</p>
        }
        <section aria-labelledby="registrar-gestion">
          <h2 id="registrar-gestion">Registrar seguimiento</h2>
          <p class="ayuda">
            Describe contención, evaluación y medidas tomadas. Evita datos personales o secretos.
            Esto no envía mensajes.
          </p>
          <div class="formulario">
            <ion-select
              label="Estado después de la gestión"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="estado() || d.estado"
              [disabled]="!habilitado()"
              (ionChange)="estado.set($event.detail.value)"
              ><ion-select-option value="abierto">Abierto</ion-select-option
              ><ion-select-option value="contenido">Contenido</ion-select-option
              ><ion-select-option value="cerrado">Cerrado</ion-select-option></ion-select
            >
            <ion-select
              label="Severidad revisada"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="severidad() || d.severidad"
              [disabled]="!habilitado()"
              (ionChange)="severidad.set($event.detail.value)"
              ><ion-select-option value="baja">Baja</ion-select-option
              ><ion-select-option value="media">Media</ion-select-option
              ><ion-select-option value="alta">Alta</ion-select-option></ion-select
            >
            <ion-textarea
              label="Acciones y evaluación realizadas"
              labelPlacement="stacked"
              fill="outline"
              [autoGrow]="true"
              maxlength="10000"
              [value]="acciones()"
              [disabled]="!habilitado()"
              (ionInput)="acciones.set($event.detail.value ?? '')"
              (ionBlur)="tocado.set(true)"
            />
            <ion-input
              label="Fecha de notificación externa (opcional)"
              type="datetime-local"
              labelPlacement="stacked"
              fill="outline"
              helperText="Hora del dispositivo. Registra solo un aviso ya realizado; la fecha registrada se conserva."
              [value]="notificacion()"
              [disabled]="!habilitado() || !!d.notificado_en"
              (ionInput)="notificacion.set($event.detail.value ?? '')"
            />
            @if (notificacion() && !d.notificado_en) {
              <ion-checkbox
                [checked]="confirmada()"
                [disabled]="!habilitado()"
                (ionChange)="confirmada.set($event.detail.checked)"
                >Confirmo que la notificación ya se realizó por un medio externo.</ion-checkbox
              >
            }
            @if (tocado() && !entrada()) {
              <p class="error">
                Escribe las acciones con al menos 10 caracteres y confirma la notificación si
                indicaste una fecha.
              </p>
            }
            <ion-button [disabled]="!habilitado() || !entrada()" (click)="guardar()"
              >Guardar seguimiento</ion-button
            >
          </div>
        </section>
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
export class IncidenteDetallePage {
  private readonly ruta = inject(ActivatedRoute);
  readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.paramMap.get('id'),
  });
  readonly estado = signal('');
  readonly severidad = signal('');
  readonly acciones = signal('');
  readonly notificacion = signal('');
  readonly confirmada = signal(false);
  readonly tocado = signal(false);
  readonly vista = new VistaPrivada(
    () => `/privacidad/incidentes/${this.id()}`,
    incidenteDetalleSchema,
    () => this.limpiar(),
  );
  ionViewWillEnter() {
    this.vista.entrar();
  }
  ionViewWillLeave() {
    this.vista.salir();
  }
  private limpiar() {
    this.estado.set('');
    this.severidad.set('');
    this.acciones.set('');
    this.notificacion.set('');
    this.confirmada.set(false);
    this.tocado.set(false);
  }
  titulo(e: string) {
    return e === 'abierto' ? 'Abierto' : e === 'contenido' ? 'Contenido' : 'Cerrado';
  }
  fechaHora(v: string) {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(v),
    );
  }
  habilitado() {
    return this.vista.habilitado() && this.vista.datos()?.estado !== 'cerrado';
  }
  entrada() {
    const d = this.vista.datos();
    let notificado = d?.notificado_en ?? null;
    if (!notificado && this.notificacion()) {
      const f = new Date(this.notificacion());
      if (!Number.isFinite(f.getTime())) return null;
      notificado = f.toISOString();
    }
    const e = incidenteActualizarSchema.safeParse({
      version: d?.version,
      estado: this.estado() || d?.estado,
      severidad: this.severidad() || d?.severidad,
      acciones: this.acciones(),
      notificado_en: notificado,
      ...(d?.notificado_en || this.confirmada() ? { notificacion_confirmada: true } : {}),
    });
    return e.success ? e.data : null;
  }
  async guardar() {
    const d = this.vista.datos(),
      e = this.entrada();
    if (!d || !e || !this.habilitado()) return;
    if (
      !(await this.vista.confirmar(
        e.estado === 'cerrado' ? 'Cerrar incidente' : 'Guardar seguimiento',
        e.estado === 'cerrado'
          ? 'Se registrará el cierre y la ficha quedará solo para consulta. No se enviará ningún aviso externo.'
          : 'Se registrarán las acciones y la evaluación. La notificación, si se indica, debe haberse realizado por otro medio.',
      ))
    )
      return;
    const r = await this.vista.escribir(
      'PATCH',
      `/privacidad/incidentes/${d.id}`,
      incidenteDetalleSchema,
      e,
      'Seguimiento registrado.',
    );
    if (r) {
      this.vista.datos.set(r);
      this.limpiar();
    }
  }
  puedeSalir() {
    return (
      !this.vista.ocupado() &&
      ((!this.acciones() && !this.estado() && !this.severidad() && !this.notificacion()) ||
        this.vista.confirmar(
          'Descartar seguimiento',
          'La gestión capturada se descartará.',
          'Descartar seguimiento',
        ))
    );
  }
}
