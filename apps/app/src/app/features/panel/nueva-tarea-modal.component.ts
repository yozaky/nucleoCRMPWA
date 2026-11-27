import { Component, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonModal,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { tareaCrearEntradaSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { diaEnZona, fechaEnZona } from '../../data/crm-fechas.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';
import { CrmComandos } from '../crm/crm-comandos.js';

@Component({
  selector: 'nu-nueva-tarea-modal',
  standalone: true,
  imports: [
    FormsModule,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonModal,
    IonSelect,
    IonSelectOption,
    MotionModalDirective,
    CampoComponent,
    ControlCampoDirective,
  ],
  providers: [CrmComandos],
  template: `
    <ion-modal
      #modal
      nuMotionModal
      class="nu-modal-compacto modal-tarea"
      aria-label="Nueva tarea"
      [isOpen]="abierto()"
      [backdropDismiss]="!guardando()"
      (didDismiss)="limpiar()"
    >
      <ng-template>
        <header class="nu-modal-cabecera">
          <div class="nu-modal-titulo-bloque">
            <span class="nu-modal-icono" aria-hidden="true">
              <ion-icon name="checkmark-done-outline" />
            </span>
            <div>
              <h2 class="nu-modal-titulo">Nueva tarea</h2>
              <p class="nu-modal-subtitulo">
                Programa un pendiente con fecha límite y recordatorio.
              </p>
            </div>
          </div>
          <button
            type="button"
            class="nu-modal-cerrar"
            aria-label="Cerrar formulario"
            [disabled]="guardando()"
            (click)="cerrarModal()"
          >
            <ion-icon name="close-outline" aria-hidden="true" />
          </button>
        </header>
        <ion-content>
          <form class="nu-modal-cuerpo" (ngSubmit)="guardar()" aria-label="Nueva tarea">
            @if (errorFormulario()) {
              <p class="aviso-error" role="alert">{{ errorFormulario() }}</p>
            }
            <div class="nu-modal-seccion campos">
              <nu-campo nombre="Título de la tarea" [obligatorio]="true">
                <ion-input
                  nuControl
                  label="Título de la tarea"
                  labelPlacement="stacked"
                  fill="outline"
                  name="titulo"
                  [(ngModel)]="titulo"
                  [maxlength]="200"
                  [required]="true"
                  [disabled]="guardando()"
                  (ionBlur)="tocado = true"
                  [class.ion-invalid]="tocado && !titulo.trim()"
                  [class.ion-touched]="tocado"
                  errorText="Escribe el título de la tarea."
                />
              </nu-campo>
              <nu-campo nombre="Prioridad" [obligatorio]="true">
                <ion-select
                  nuControl
                  label="Prioridad"
                  labelPlacement="stacked"
                  fill="outline"
                  interface="popover"
                  name="prioridad"
                  [(ngModel)]="prioridad"
                  [disabled]="guardando()"
                >
                  <ion-select-option value="baja">Baja</ion-select-option>
                  <ion-select-option value="media">Media</ion-select-option>
                  <ion-select-option value="alta">Alta</ion-select-option>
                </ion-select>
              </nu-campo>
            </div>
            <fieldset class="nu-modal-seccion fechas">
              <legend>Fechas y horario del negocio</legend>
              <nu-campo
                nombre="Vence"
                ayuda="Fecha y hora límite en el horario del negocio."
                ejemplo="El viernes a las 5 de la tarde."
              >
                <ion-input
                  nuControl
                  label="Vence"
                  labelPlacement="stacked"
                  fill="outline"
                  type="datetime-local"
                  name="vence"
                  [(ngModel)]="vence"
                  [disabled]="guardando()"
                  (ionBlur)="validarFechas()"
                  aria-describedby="inicio-tarea-error-vence"
                />
                <p
                  id="inicio-tarea-error-vence"
                  class="error"
                  aria-live="polite"
                  [hidden]="!errorVence()"
                >
                  {{ errorVence() }}
                </p>
              </nu-campo>
              <nu-campo
                nombre="Recordar"
                ayuda="Guarda la fecha y hora para consultarlas en la tarea."
              >
                <ion-input
                  nuControl
                  label="Recordar"
                  labelPlacement="stacked"
                  fill="outline"
                  type="datetime-local"
                  name="recordar"
                  [(ngModel)]="recordar"
                  [disabled]="guardando()"
                  (ionBlur)="validarFechas()"
                  aria-describedby="inicio-tarea-error-recordar"
                />
                <p
                  id="inicio-tarea-error-recordar"
                  class="error"
                  aria-live="polite"
                  [hidden]="!errorRecordar()"
                >
                  {{ errorRecordar() }}
                </p>
              </nu-campo>
            </fieldset>
            <div class="acciones">
              <ion-button
                type="button"
                fill="outline"
                [disabled]="guardando()"
                (click)="cerrarModal()"
              >
                Cancelar
              </ion-button>
              <ion-button type="submit" [disabled]="guardando()">
                {{ guardando() ? 'Guardando…' : 'Guardar tarea' }}
              </ion-button>
            </div>
          </form>
        </ion-content>
      </ng-template>
    </ion-modal>
  `,
  styles: `
    .campos,
    .fechas {
      display: grid;
      gap: 14px;
      margin: 0;
    }
    .fechas legend {
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--nu-primary-soft);
      color: var(--nu-primary);
      font-weight: var(--nu-font-semibold);
      font-size: var(--nu-font-14);
    }
    .acciones {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      flex-wrap: wrap;
    }
    .aviso-error {
      margin: 0;
      padding: 12px 16px;
      border-radius: var(--oui-rc);
      border-inline-start: 4px solid var(--nu-danger);
      background: var(--nu-danger-soft);
      color: var(--nu-danger);
      font-size: var(--nu-font-14);
    }
    .error {
      margin: 6px 0 0;
      color: var(--nu-danger);
      font-size: var(--nu-font-14);
    }
  `,
})
export class NuevaTareaModalComponent {
  private readonly acceso = inject(AccesoService);
  private readonly comandos = inject(CrmComandos);
  private readonly modal = viewChild<IonModal>('modal');

  readonly abierto = input(false);
  readonly fechaInicial = input('');
  readonly cerrada = output<void>();
  readonly creada = output<{ dia: string | null }>();

  readonly guardando = signal(false);
  readonly errorFormulario = signal('');
  readonly errorVence = signal('');
  readonly errorRecordar = signal('');

  titulo = '';
  vence = '';
  recordar = '';
  prioridad = 'media';
  tocado = false;

  constructor() {
    effect(() => {
      if (this.abierto()) {
        const dia = this.fechaInicial();
        if (/^\d{4}-\d{2}-\d{2}$/.test(dia) && !this.vence) {
          this.vence = `${dia}T12:00`;
        }
      }
    });
  }

  private zona(): string {
    return this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'UTC';
  }

  validarFechas() {
    this.errorVence.set('');
    this.errorRecordar.set('');
    let vence: string | null = null;
    let recordar: string | null = null;
    try {
      vence = fechaEnZona(this.vence, this.zona());
    } catch {
      this.errorVence.set(
        'Elige una fecha y hora de vencimiento válidas en el horario del negocio.',
      );
    }
    try {
      recordar = fechaEnZona(this.recordar, this.zona());
      if (recordar && vence && recordar > vence) {
        this.errorRecordar.set('Elige una hora igual o anterior al vencimiento.');
      }
    } catch {
      this.errorRecordar.set(
        'Elige una fecha y hora de recordatorio válidas en el horario del negocio.',
      );
    }
    return this.errorVence() || this.errorRecordar()
      ? null
      : { vence_en: vence, recordar_en: recordar };
  }

  async cerrarModal(): Promise<void> {
    await this.modal()?.dismiss(undefined, 'cancel');
  }

  limpiar(): void {
    this.titulo = '';
    this.vence = '';
    this.recordar = '';
    this.prioridad = 'media';
    this.tocado = false;
    this.errorFormulario.set('');
    this.errorVence.set('');
    this.errorRecordar.set('');
    this.cerrada.emit();
  }

  async guardar(): Promise<void> {
    this.tocado = true;
    if (this.guardando()) return;
    this.errorFormulario.set('');
    const fechas = this.validarFechas();
    if (!fechas) return;
    const valida = tareaCrearEntradaSchema.safeParse({
      titulo: this.titulo,
      prioridad: this.prioridad,
      ...fechas,
    });
    if (!valida.success) {
      this.errorFormulario.set(valida.error.issues[0]?.message ?? 'Revisa los datos de la tarea.');
      return;
    }
    this.guardando.set(true);
    try {
      const creada = await this.comandos.tarea(valida.data);
      const dia = creada.vence_en ? diaEnZona(creada.vence_en, this.zona()) : null;
      await this.modal()?.dismiss(undefined, 'guardado');
      this.creada.emit({ dia });
    } catch (error) {
      this.errorFormulario.set(
        error instanceof Error ? error.message : 'No se pudo guardar la tarea.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
}
