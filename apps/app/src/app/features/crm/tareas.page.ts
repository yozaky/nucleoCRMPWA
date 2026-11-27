import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonContent,
  IonButton,
  IonIcon,
  IonInput,
  IonList,
  IonItem,
  IonLabel,
  IonModal,
  IonAlert,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';
import { tareaCrearEntradaSchema, type Tarea } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { CrmLocal, type FiltroCrm } from '../../data/crm-local.js';
import { diaEnZona, fechaEnZona } from '../../data/crm-fechas.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { FechaHoraCampoComponent } from '../../shared/fecha-hora-campo.component.js';
import { MotionEntradaDirective, MotionModalDirective } from '../../shared/motion-ui.js';
import { PrioridadBotonesComponent } from '../../shared/prioridad-botones.component.js';
import { CrmComandos } from './crm-comandos.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';

@Component({
  selector: 'nu-tareas',
  imports: [
    FormsModule,
    IonContent,
    IonButton,
    IonIcon,
    IonInput,
    IonList,
    IonItem,
    IonLabel,
    IonModal,
    IonAlert,
    IonSegment,
    IonSegmentButton,
    EsqueletoListaComponent,
    MotionEntradaDirective,
    MotionModalDirective,
    CampoComponent,
    ControlCampoDirective,
    PrioridadBotonesComponent,
    FechaHoraCampoComponent,
  ],
  providers: [CrmComandos],
  templateUrl: './tareas.page.html',
  styleUrls: ['./crm-ui.css', './tareas.page.css'],
})
export class TareasPage {
  readonly acceso = inject(AccesoService);
  readonly comandos = inject(CrmComandos);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly alertas = inject(AlertController);
  readonly filtro = signal<'hoy' | 'vencidas' | 'mias'>('mias');
  readonly orden = signal<NonNullable<FiltroCrm['orden']>>('titulo');
  readonly descendente = signal(false);
  readonly filas = signal<Tarea[]>([]);
  readonly pendientes = signal<string[]>([]);
  readonly cursores = signal<(string | null)[]>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly guardando = signal(false);
  readonly formulario = signal(false);
  readonly errorFormulario = signal('');
  readonly porCompletar = signal<Tarea | null>(null);
  readonly botonesCompletar = [
    { text: 'Volver', role: 'cancel' },
    { text: 'Completar tarea', role: 'confirm' },
  ];
  private readonly revision = signal(0);
  private readonly modal = viewChild<IonModal>('modalTarea');
  readonly puedeCerrarFormulario = async (_datos?: unknown, rol?: string) =>
    rol === 'guardado' || (await this.puedeSalir());
  readonly vacio = computed(
    () =>
      ({
        hoy: 'No hay tareas pendientes con vencimiento hoy.',
        vencidas: 'No hay tareas vencidas.',
        mias: 'Todavía no tienes tareas pendientes.',
      })[this.filtro()],
  );
  private readonly zonaLocal = signal('UTC');
  readonly zona = computed(
    () => this.acceso.sesion()?.perfil.empresa.zona_horaria ?? this.zonaLocal(),
  );
  readonly editable = computed(() =>
    this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', escritura: true }),
  );
  titulo = '';
  vence = '';
  recordar = '';
  prioridad = 'media';
  tocado = false;
  readonly errorVence = signal('');
  readonly errorRecordar = signal('');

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
      if (recordar && vence && recordar > vence)
        this.errorRecordar.set('Elige una hora igual o anterior al vencimiento.');
    } catch {
      this.errorRecordar.set(
        'Elige una fecha y hora de recordatorio válidas en el horario del negocio.',
      );
    }
    return this.errorVence() || this.errorRecordar()
      ? null
      : { vence_en: vence, recordar_en: recordar };
  }
  constructor() {
    effect((limpiar) => {
      this.revision();
      const tareas = this.filtro(),
        desde = this.cursores().at(-1) ?? null;
      const orden = this.orden(),
        descendente = this.descendente();
      this.acceso.sesion();
      this.acceso.local();
      this.filas.set([]);
      this.siguiente.set(null);
      this.cargando.set(true);
      this.error.set('');
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      const fallo = () => {
        if (vivo) {
          this.cargando.set(false);
          this.error.set('No se pudieron leer las tareas. Revisa tu acceso y la sincronización.');
        }
      };
      void this.dispositivo
        .abrir()
        .then(async (d) => {
          if (!vivo) return;
          const zona = (await d.base.meta.get('empresa:zona_horaria'))?.valor ?? 'UTC';
          if (!vivo) return;
          this.zonaLocal.set(zona);
          retirar = new CrmLocal(d, this.acceso).observar(
            'tarea',
            null,
            desde,
            (p) => {
              if (vivo) {
                this.filas.set(p.filas);
                this.pendientes.set(p.pendientes);
                this.siguiente.set(p.siguiente);
                this.cargando.set(false);
              }
            },
            fallo,
            { tareas, orden, descendente },
          );
        })
        .catch(fallo);
    });
  }
  cambiar(filtro: unknown) {
    if (
      (filtro !== 'hoy' && filtro !== 'vencidas' && filtro !== 'mias') ||
      filtro === this.filtro()
    )
      return;
    this.filtro.set(filtro);
    this.cursores.set([null]);
  }
  ordenar(campo: NonNullable<FiltroCrm['orden']>) {
    this.descendente.set(this.orden() === campo ? !this.descendente() : false);
    this.orden.set(campo);
    this.cursores.set([null]);
  }
  recargar() {
    this.revision.update((n) => n + 1);
  }
  async cerrarFormulario() {
    const cerrado = await this.modal()?.dismiss(undefined, 'cancel');
    if (cerrado === undefined && (await this.puedeSalir())) {
      this.limpiarFormulario();
    }
    return cerrado;
  }
  limpiarFormulario() {
    this.titulo = '';
    this.vence = '';
    this.recordar = '';
    this.prioridad = 'media';
    this.tocado = false;
    this.errorFormulario.set('');
    this.formulario.set(false);
  }
  async guardar() {
    this.tocado = true;
    if (this.guardando() || !this.editable()) return;
    this.errorFormulario.set('');
    const fechas = this.validarFechas();
    if (!fechas) return;
    try {
      const entrada = {
        titulo: this.titulo,
        prioridad: this.prioridad,
        ...fechas,
      };
      const valida = tareaCrearEntradaSchema.safeParse(entrada);
      if (!valida.success) {
        this.errorFormulario.set(
          valida.error.issues[0]?.message ?? 'Revisa los datos de la tarea.',
        );
        return;
      }
      this.guardando.set(true);
      await this.comandos.tarea(valida.data);
      await this.modal()?.dismiss(undefined, 'guardado');
      this.aviso.set('Tarea guardada en este dispositivo. Pendiente de enviar.');
    } catch (e) {
      this.errorFormulario.set(
        e instanceof Error ? e.message : 'No se pudo guardar la tarea. Revisa la conexión.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
  async completar(e: CustomEvent<{ role?: string }>) {
    const t = this.porCompletar();
    this.porCompletar.set(null);
    if (!t || e.detail.role !== 'confirm') return;
    if (
      this.guardando() ||
      !this.editable() ||
      !this.comandos.red.enLinea() ||
      this.pendientes().includes(t.id)
    )
      return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.comandos.completar(t);
      this.aviso.set('Tarea completada.');
    } catch (e) {
      this.error.set(
        e instanceof Error ? e.message : 'No se pudo completar. Vuelve a abrir la tarea.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
  /** Cierto si la tarea tiene vencimiento ya pasado (comparación de fechas ISO). */
  vencida(t: Tarea): boolean {
    return !!t.vence_en && t.vence_en < new Date().toISOString();
  }
  vencimientoTexto(t: Tarea): string {
    if (!t.vence_en) return 'Sin vencimiento';
    const ahora = new Date().toISOString();
    const hoy = diaEnZona(ahora, this.zona());
    const vence = diaEnZona(t.vence_en, this.zona());
    const dias = (Date.parse(hoy) - Date.parse(vence)) / 86_400_000;
    if (dias === 0) return t.vence_en < ahora ? 'Venció hoy' : 'Vence hoy';
    if (dias === 1) return 'Venció ayer';
    return t.vence_en < ahora
      ? `Venció ${this.fecha(t.vence_en)}`
      : `Vence ${this.fecha(t.vence_en)}`;
  }
  fecha(v: string) {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.zona(),
    }).format(new Date(v));
  }
  avanzar() {
    const s = this.siguiente();
    if (s) this.cursores.update((c) => [...c, s]);
  }
  volver() {
    this.cursores.update((c) => (c.length > 1 ? c.slice(0, -1) : c));
  }
  async puedeSalir() {
    if (this.guardando()) return false;
    if (
      !this.formulario() ||
      (!this.titulo.trim() && !this.vence && !this.recordar && this.prioridad === 'media')
    )
      return true;
    const a = await this.alertas.create({
      header: 'Descartar tarea',
      message: 'La tarea todavía no se ha guardado.',
      buttons: [
        { text: 'Seguir aquí', role: 'cancel' },
        { text: 'Descartar tarea', role: 'destructive' },
      ],
    });
    const cierre = a.onDidDismiss();
    await a.present();
    return (await cierre).role === 'destructive';
  }
  etiquetaPrioridad(prioridad: string): string {
    const labels: Record<string, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
    return labels[prioridad] ?? prioridad;
  }
}
