import { Component, computed, effect, input, signal } from '@angular/core';
import {
  IonButton,
  IonCheckbox,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonTextarea,
} from '@ionic/angular';
import { arcoSeguimientoSchema, arcoDetalleSchema, type ArcoDetalle } from 'shared';
import type { VistaPrivada } from './vista-privada.js';
const ACCIONES = [
  { clave: 'iniciar', nombre: 'Iniciar atención' },
  { clave: 'verificar_identidad', nombre: 'Registrar verificación de identidad' },
  { clave: 'revisar_plazo', nombre: 'Revisar fecha de respuesta' },
  { clave: 'ampliar', nombre: 'Ampliar plazo' },
  { clave: 'atender', nombre: 'Registrar atención' },
  { clave: 'rechazar', nombre: 'Registrar rechazo' },
] as const;
type Accion = (typeof ACCIONES)[number]['clave'];
@Component({
  selector: 'nu-arco-seguimiento',
  imports: [IonButton, IonCheckbox, IonInput, IonSelect, IonSelectOption, IonTextarea],
  styleUrls: ['./administracion.css', '../crm/privacidad-cliente.css'],
  styles: `
    .campos {
      grid-template-columns: 1fr;
      max-inline-size: 48rem;
    }
    ion-checkbox {
      min-block-size: 44px;
      --size: 24px;
    }
    .campo {
      margin-block-end: var(--nu-space-16);
    }
    :host {
      display: block;
    }
  `,
  template: `<section aria-labelledby="registrar-seguimiento">
    <h2 id="registrar-seguimiento">Registrar seguimiento</h2>
    <p class="ayuda">
      Registra la gestión realizada y la respuesta entregada por el medio acordado. Esta acción no
      envía mensajes ni cambia datos del cliente.
    </p>
    @if (cerrada()) {
      <p class="aviso">
        Solicitud resuelta. Se conserva el historial y no se registran nuevos movimientos.
      </p>
    }
    @if (vista().requiereConsulta()) {
      <p class="aviso">Tu captura se conserva. Actualiza la solicitud antes de continuar.</p>
    }
    <div class="campos">
      <ion-select
        label="Acción de seguimiento"
        labelPlacement="stacked"
        fill="outline"
        interface="popover"
        [value]="accion()"
        [disabled]="!habilitado()"
        (ionChange)="elegir($event.detail.value)"
      >
        @for (a of acciones; track a.clave) {
          <ion-select-option [value]="a.clave" [disabled]="!permitida(a.clave)">{{
            a.nombre
          }}</ion-select-option>
        }
      </ion-select>
      @if (accion() === 'verificar_identidad') {
        <ion-checkbox
          class="ion-text-wrap"
          [checked]="confirmada()"
          [disabled]="!habilitado()"
          (ionChange)="confirmada.set($event.detail.checked)"
          >Confirmo que verifiqué la identidad del titular o su representante</ion-checkbox
        >
        <p class="ayuda">
          Es una declaración de quien atiende. No adjuntes identificaciones ni documentos sensibles.
        </p>
      }
      @if (accion() === 'revisar_plazo') {
        <ion-input
          label="Fecha de respuesta revisada"
          labelPlacement="stacked"
          fill="outline"
          type="date"
          [value]="fecha()"
          [disabled]="!habilitado()"
          (ionInput)="fecha.set($event.detail.value ?? '')"
        />
        <p class="ayuda">
          Revisa los días no laborables y circunstancias del caso. La propuesta inicial es
          orientativa.
        </p>
      }
      @if (
        accion() === 'verificar_identidad' || accion() === 'revisar_plazo' || accion() === 'ampliar'
      ) {
        <ion-textarea
          label="Motivo o constancia de la gestión"
          labelPlacement="stacked"
          fill="outline"
          [autoGrow]="true"
          [rows]="3"
          [maxlength]="10000"
          [value]="motivo()"
          [disabled]="!habilitado()"
          [errorText]="errorTexto(motivo())"
          [class.ion-invalid]="!!errorTexto(motivo())"
          [class.ion-touched]="tocado()"
          (ionBlur)="tocado.set(true)"
          (ionInput)="motivo.set($event.detail.value ?? '')"
        />
      }
      @if (accion() === 'atender' || accion() === 'rechazar') {
        <ion-textarea
          label="Resolución y medio de respuesta"
          labelPlacement="stacked"
          fill="outline"
          [autoGrow]="true"
          [rows]="4"
          [maxlength]="10000"
          [value]="resolucion()"
          [disabled]="!habilitado()"
          [errorText]="errorTexto(resolucion())"
          [class.ion-invalid]="!!errorTexto(resolucion())"
          [class.ion-touched]="tocado()"
          (ionBlur)="tocado.set(true)"
          (ionInput)="resolucion.set($event.detail.value ?? '')"
        />
        <p class="ayuda">
          La solicitud quedará resuelta y el movimiento se conservará. Las acciones sobre el cliente
          se realizan y confirman por separado.
        </p>
      }
    </div>
    @if (accion() && !permitida(accion())) {
      <p class="aviso">
        Esta acción ya no está disponible. Revisa el historial y selecciona otra gestión si
        corresponde.
      </p>
    }
    <ion-button [disabled]="!habilitado() || !accion() || !permitida(accion())" (click)="guardar()"
      >Registrar seguimiento</ion-button
    >
  </section>`,
})
export class ArcoSeguimientoComponent {
  readonly vista = input.required<VistaPrivada<ArcoDetalle>>();
  readonly accion = signal<Accion | ''>('');
  readonly motivo = signal('');
  readonly resolucion = signal('');
  readonly fecha = signal('');
  readonly confirmada = signal(false);
  readonly tocado = signal(false);
  readonly acciones = ACCIONES;
  readonly cerrada = computed(() =>
    ['atendida', 'rechazada'].includes(this.vista().datos()?.solicitud.estado ?? ''),
  );
  readonly habilitado = computed(() => this.vista().habilitado() && !this.cerrada());
  readonly sucio = computed(
    () => !!(this.accion() || this.motivo() || this.resolucion() || this.confirmada()),
  );
  private readonly contexto = computed(() =>
    JSON.stringify([this.vista().clave(), this.vista().datos()?.solicitud.id]),
  );
  constructor() {
    effect(() => {
      this.contexto();
      this.limpiar();
    });
  }
  private limpiar() {
    this.accion.set('');
    this.motivo.set('');
    this.resolucion.set('');
    this.fecha.set('');
    this.confirmada.set(false);
    this.tocado.set(false);
  }
  errorTexto(v: string) {
    return this.tocado() && !v.trim() ? 'Escribe el motivo o la respuesta.' : '';
  }
  permitida(accion: string) {
    const s = this.vista().datos()?.solicitud;
    if (!s || this.cerrada()) return false;
    return accion === 'iniciar'
      ? s.estado === 'recibida'
      : accion === 'verificar_identidad'
        ? !s.identidad_verificada_en
        : accion === 'ampliar'
          ? !s.ampliada_en
          : accion === 'atender'
            ? !!s.identidad_verificada_en
            : true;
  }
  elegir(v: unknown) {
    if (!this.habilitado() || !ACCIONES.some((a) => a.clave === v)) return;
    this.accion.set(v as Accion);
    this.tocado.set(false);
    if (v === 'revisar_plazo') this.fecha.set(this.vista().datos()?.solicitud.fecha_limite ?? '');
  }
  async guardar() {
    const vista = this.vista(),
      s = vista.datos()?.solicitud,
      accion = this.accion();
    this.tocado.set(true);
    if (!s || !accion || !this.habilitado() || !this.permitida(accion)) return;
    const e = arcoSeguimientoSchema.safeParse({
      version: s.version,
      accion,
      ...(accion === 'verificar_identidad'
        ? { confirmada: this.confirmada(), motivo: this.motivo() }
        : accion === 'revisar_plazo'
          ? { fecha_limite: this.fecha(), motivo: this.motivo() }
          : accion === 'ampliar'
            ? { motivo: this.motivo() }
            : accion === 'atender' || accion === 'rechazar'
              ? { resolucion: this.resolucion() }
              : {}),
    });
    if (!e.success) {
      vista.error.set(
        'Completa la gestión; verifica la fecha, el motivo y la confirmación de identidad cuando corresponda.',
      );
      return;
    }
    const titulo = ACCIONES.find((a) => a.clave === accion)?.nombre ?? 'Registrar seguimiento';
    if (
      !(await vista.confirmar(
        titulo,
        'Confirma que corresponde a la gestión realizada. El movimiento quedará en el historial; no se enviará ningún mensaje.',
        titulo,
      ))
    )
      return;
    const d = await vista.escribir(
      'PATCH',
      '/privacidad/solicitudes-arco/' + s.id,
      arcoDetalleSchema,
      e.data,
      'Seguimiento registrado. Revisa el estado y el historial.',
    );
    if (d) {
      if (d.solicitud.id !== s.id || d.solicitud.version !== s.version + 1) {
        vista.requiereConsulta.set(true);
        vista.error.set(
          'No se pudo confirmar la versión. Actualiza la solicitud antes de continuar.',
        );
        return;
      }
      this.limpiar();
      vista.datos.set(d);
    }
  }
  async puedeSalir() {
    return (
      !this.vista().ocupado() &&
      (!this.sucio() ||
        this.vista().confirmar(
          'Descartar captura de seguimiento',
          'La captura que no registraste se perderá.',
          'Descartar captura',
        ))
    );
  }
}
