import { Component, signal, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import {
  IonContent,
  IonButton,
  IonInput,
  IonTextarea,
  IonCheckbox,
  IonAlert,
} from '@ionic/angular';
import { conservacionRespuestaSchema, conservacionEntradaSchema } from 'shared';
import { VistaPrivada } from '../ajustes/vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-conservacion',
  imports: [
    RouterLink,
    IonContent,
    IonButton,
    IonInput,
    IonTextarea,
    IonCheckbox,
    IonAlert,
    EsqueletoListaComponent,
  ],
  styleUrls: ['../ajustes/administracion.css', './privacidad-cliente.css'],
  styles: `
    .form-conservacion {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--nu-space-24);
      max-inline-size: 48rem;
    }
    section {
      margin-block: var(--nu-space-24);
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
    .form-conservacion ion-button {
      justify-self: start;
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a [routerLink]="['/clientes', id(), 'privacidad']">Volver a privacidad</a>
          <h1>Conservación de datos</h1>
        </div>
        <ion-button
          fill="outline"
          [disabled]="!vista.puedeConsultar() || vista.ocupado() || vista.cargando()"
          (click)="vista.cargar()"
          >Actualizar datos</ion-button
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
          Sin conexión. Conéctate para consultar o cambiar la programación.
        </p>
      }
      @if (vista.requiereConsulta()) {
        <p class="aviso">Actualiza los datos antes de continuar. Tu captura se conserva.</p>
      }
      @if (vista.cargando() && !vista.datos()) {
        <nu-esqueleto-lista />
      }
      @if (vista.datos(); as d) {
        <h2>{{ d.cliente.nombre }}</h2>
        <p>
          Programa el retiro de datos de la operación después de revisar las obligaciones de
          conservación del negocio. La app no fija un plazo legal.
        </p>
        <p class="ayuda">
          Se limpian ficha, contactos, direcciones y textos de seguimiento. Se conservan ventas,
          pagos, partidas y evidencia privada. Revisa por separado textos comerciales, adjuntos,
          exportaciones y respaldos.
        </p>
        <section aria-labelledby="estado-conservacion">
          <h2 id="estado-conservacion">Programación actual</h2>
          @if (d.programacion; as p) {
            <p class="estado">
              {{
                p.estado === 'programada'
                  ? 'Programada'
                  : p.estado === 'cancelada'
                    ? 'Cancelada'
                    : 'Ejecutada'
              }}
              · {{ fechaLocal(p.fecha) }}
            </p>
            <p class="texto">{{ p.motivo }}</p>
            @if (p.ejecutada_en) {
              <p>Retiro ejecutado: {{ fechaHora(p.ejecutada_en) }}</p>
            }
            <ion-button
              color="danger"
              fill="outline"
              [disabled]="!vista.habilitado() || p.estado !== 'programada'"
              (click)="cancelar()"
              >Cancelar programación</ion-button
            >
          } @else {
            <p>No hay una programación registrada.</p>
          }
        </section>
        @if (!d.cliente.bloqueado_en) {
          <p class="aviso">Primero bloquea al cliente desde su privacidad.</p>
        }
        @if (d.cliente.anonimizado_en) {
          <p class="aviso">El retiro operativo ya fue ejecutado. No se puede programar otra vez.</p>
        }
        @if (!vista.puedeEditar()) {
          <p class="aviso">Tu acceso actual permite consultar esta programación.</p>
        }
        <section aria-labelledby="programar-conservacion">
          <h2 id="programar-conservacion">Programar retiro operativo</h2>
          <div class="form-conservacion">
            <ion-input
              type="date"
              label="Fecha revisada de retiro"
              labelPlacement="stacked"
              fill="outline"
              [value]="fecha()"
              [disabled]="!habilitado()"
              (ionInput)="fecha.set($event.detail.value ?? '')"
              (ionBlur)="tocado.set(true)"
            />
            <ion-textarea
              label="Motivo y alcance de la revisión"
              labelPlacement="stacked"
              fill="outline"
              [autoGrow]="true"
              maxlength="2000"
              [value]="motivo()"
              [disabled]="!habilitado()"
              (ionInput)="motivo.set($event.detail.value ?? '')"
              (ionBlur)="tocado.set(true)"
            />
            <ion-checkbox
              [checked]="revisada()"
              [disabled]="!habilitado()"
              (ionChange)="revisada.set($event.detail.checked)"
              >Revisé la conservación y los registros que requieren tratamiento
              separado.</ion-checkbox
            >
            @if (tocado() && !entrada()) {
              <p class="error">
                Indica fecha, motivo de al menos 10 caracteres y confirma la revisión.
              </p>
            }
            <p class="ayuda">
              Al llegar la fecha se retirarán los datos de la operación. Si eliges hoy puede
              ejecutarse de inmediato. El retiro no se puede deshacer desde la app.
            </p>
            <ion-button [disabled]="!habilitado() || !entrada()" (click)="programar()"
              >Programar retiro</ion-button
            >
          </div>
        </section>
      }
      <ion-alert
        [isOpen]="vista.dialogo() !== null"
        [header]="vista.dialogo()?.titulo"
        [message]="vista.dialogo()?.mensaje"
        [buttons]="vista.botones()"
        (didDismiss)="vista.cerrarDialogo($event)"
      /></main
  ></ion-content>`,
})
export class ConservacionPage {
  private readonly ruta = inject(ActivatedRoute);
  readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.paramMap.get('id'),
  });
  readonly fecha = signal('');
  readonly motivo = signal('');
  readonly revisada = signal(false);
  readonly tocado = signal(false);
  readonly vista = new VistaPrivada(
    () => `/clientes/${this.id()}/privacidad/conservacion`,
    conservacionRespuestaSchema,
    () => this.limpiar(),
  );
  ionViewWillEnter() {
    this.vista.entrar();
  }
  ionViewWillLeave() {
    this.vista.salir();
  }
  private limpiar() {
    this.fecha.set('');
    this.motivo.set('');
    this.revisada.set(false);
    this.tocado.set(false);
  }
  habilitado() {
    const c = this.vista.datos()?.cliente;
    return this.vista.habilitado() && !!c?.bloqueado_en && !c.anonimizado_en;
  }
  entrada() {
    const d = this.vista.datos();
    const e = conservacionEntradaSchema.safeParse({
      cliente_version: d?.cliente.version,
      version: d?.programacion?.version ?? null,
      fecha: this.fecha(),
      motivo: this.motivo(),
      revision_confirmada: this.revisada(),
    });
    return e.success ? e.data : null;
  }
  fechaHora(valor: string) {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.vista.datos()?.zona_horaria ?? 'America/Mexico_City',
    }).format(new Date(valor));
  }
  fechaLocal(valor: string) {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(valor + 'T12:00:00Z'),
    );
  }
  async programar() {
    const e = this.entrada(),
      d = this.vista.datos();
    if (!e || !d || !this.habilitado()) return;
    if (
      !(await this.vista.confirmar(
        'Programar retiro',
        'Confirma que revisaste la conservación de todos los registros y las copias separadas. Al llegar la fecha se retirarán los datos operativos; ventas, pagos y evidencia privada se conservan.',
      ))
    )
      return;
    const r = await this.vista.escribir(
      'PUT',
      `/clientes/${d.cliente.id}/privacidad/conservacion`,
      conservacionRespuestaSchema,
      e,
      'Programación registrada.',
    );
    if (r) {
      this.vista.datos.set(r);
      this.limpiar();
    }
  }
  async cancelar() {
    const d = this.vista.datos();
    if (!d?.programacion || !this.vista.habilitado() || d.programacion.estado !== 'programada')
      return;
    if (
      !(await this.vista.confirmar(
        'Cancelar programación',
        'Se detendrá el retiro programado. El cliente seguirá bloqueado.',
      ))
    )
      return;
    const r = await this.vista.escribir(
      'POST',
      `/clientes/${d.cliente.id}/privacidad/conservacion/cancelar`,
      conservacionRespuestaSchema,
      { version: d.programacion.version },
      'Programación cancelada.',
    );
    if (r) this.vista.datos.set(r);
  }
  puedeSalir() {
    return !this.fecha() && !this.motivo() && !this.revisada()
      ? true
      : this.vista.confirmar(
          'Salir sin guardar',
          'La fecha y el motivo capturados se descartarán.',
          'Salir sin guardar',
        );
  }
}
