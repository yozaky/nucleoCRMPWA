import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonIcon } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
import { BASE_NAVEGACION } from '../../core/destinos.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { diaEnZona } from '../../data/crm-fechas.js';
import {
  type AgendaTareas,
  desplazarDias,
  desplazarMes,
  fechaCivil,
  observarAgenda,
  semanaDesdeLunes,
} from './agenda-tareas.js';
import { NuevaTareaModalComponent } from './nueva-tarea-modal.component.js';

const mes = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full', timeZone: 'UTC' });
const flechas: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

function formatearRestante(ms: number): string {
  const abs = Math.abs(ms);
  const seg = Math.floor(abs / 1000);
  const d = Math.floor(seg / 86400);
  const h = Math.floor((seg % 86400) / 3600);
  const m = Math.floor((seg % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${Math.max(1, m)} min`;
}

@Component({
  selector: 'nu-calendario-tareas',
  imports: [IonButton, IonIcon, RouterLink, NuevaTareaModalComponent],
  templateUrl: './calendario-tareas.component.html',
  styleUrl: './calendario-tareas.css',
})
export class CalendarioTareasComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly inyector = inject(Injector);
  private readonly destruir = inject(DestroyRef);
  readonly base = inject(BASE_NAVEGACION);

  readonly agenda = signal<AgendaTareas | null>(null);
  readonly estado = signal<'cargando' | 'lista' | 'no-disponible' | 'error'>('cargando');
  readonly seleccion = signal('');
  readonly ahoraMs = signal(Date.now());
  readonly modalNuevaAbierto = signal(false);
  readonly direccionMes = signal<0 | 1 | -1>(0);
  readonly animacionTick = signal(0);

  readonly prioridades = { baja: 'Baja', media: 'Media', alta: 'Alta' };
  readonly diasSemana = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

  readonly visible = computed(
    () =>
      Boolean(this.acceso.sesion() ?? this.acceso.local()) &&
      this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true }) &&
      this.acceso.permite({ capacidad: 'crm', consulta: true }),
  );

  readonly editable = computed(() =>
    this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', escritura: true }),
  );

  readonly dias = computed(() => {
    const seleccion = this.seleccion();
    const agenda = this.agenda();
    if (!seleccion || !agenda) return [];
    const prefijo = seleccion.slice(0, 7);
    const inicio = fechaCivil(prefijo + '-01');
    inicio.setUTCMonth(inicio.getUTCMonth() + 1, 0);
    const hoy = this.hoy();
    const dias = [];
    for (let numero = 1; numero <= inicio.getUTCDate(); numero++) {
      const dia = prefijo + '-' + String(numero).padStart(2, '0');
      const cantidad = agenda.porDia.get(dia)?.length ?? 0;
      const esHoy = dia === hoy;
      dias.push({
        dia,
        numero,
        esHoy,
        cantidad,
        etiqueta: `${this.fecha(dia)}${esHoy ? ', hoy' : ''}, ${cantidad} ${cantidad === 1 ? 'tarea' : 'tareas'}`,
      });
    }
    return dias;
  });

  readonly primerDia = computed(() => semanaDesdeLunes(this.seleccion().slice(0, 7) + '-01') + 1);
  readonly mes = computed(() => mes.format(fechaCivil(this.seleccion())));
  readonly delDia = computed(() => this.agenda()?.porDia.get(this.seleccion()) ?? []);
  private readonly horaLocal = computed(
    () => new Intl.DateTimeFormat('es-MX', { timeStyle: 'short', timeZone: this.agenda()?.zona }),
  );

  constructor() {
    const intervalo = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      this.ahoraMs.set(Date.now());
    }, 30000);
    this.destruir.onDestroy(() => clearInterval(intervalo));

    effect((limpiar) => {
      const referencia = this.acceso.sesion() ?? this.acceso.local();
      const permitido = this.visible();
      this.agenda.set(null);
      this.seleccion.set('');
      this.estado.set(referencia && permitido ? 'cargando' : 'no-disponible');
      if (!referencia || !permitido) return;
      let activo = true;
      let cancelar: (() => void) | undefined;
      const vigente = () => activo && referencia === (this.acceso.sesion() ?? this.acceso.local());
      limpiar(() => {
        activo = false;
        cancelar?.();
      });
      const error = () => {
        if (!vigente()) return;
        this.agenda.set(null);
        this.estado.set('error');
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente()) return;
          const suscripcion = observarAgenda(datos, this.acceso).subscribe({
            next: (agenda) => {
              if (!vigente()) return;
              this.agenda.set(agenda);
              if (agenda && !this.seleccion()) this.seleccion.set(this.hoy());
              this.estado.set(agenda ? 'lista' : 'no-disponible');
            },
            error,
          });
          cancelar = () => suscripcion.unsubscribe();
        })
        .catch(error);
    });
  }

  hoy() {
    return diaEnZona(new Date().toISOString(), this.agenda()?.zona ?? 'UTC');
  }

  fecha(dia: string) {
    return fecha.format(fechaCivil(dia));
  }

  hora(instante: string) {
    return this.horaLocal().format(new Date(instante));
  }

  restante(instante: string): string {
    const diff = Date.parse(instante) - this.ahoraMs();
    if (!Number.isFinite(diff)) return '';
    return diff >= 0 ? `en ${formatearRestante(diff)}` : `venció hace ${formatearRestante(diff)}`;
  }

  moverMes(cantidad: number) {
    this.direccionMes.set(cantidad > 0 ? 1 : -1);
    this.animacionTick.update((n) => n + 1);
    this.seleccionar(desplazarMes(this.seleccion(), cantidad));
  }

  seleccionar(dia: string) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dia) && !dia.startsWith('0000-')) this.seleccion.set(dia);
  }

  cambiarFecha(evento: Event) {
    const entrada = evento.target as HTMLInputElement;
    this.seleccionar(entrada.value);
    entrada.value = this.seleccion();
  }

  alCrearTarea(evento: { dia: string | null }): void {
    if (evento.dia) {
      this.seleccionar(evento.dia);
    }
  }

  moverFoco(evento: KeyboardEvent, dia: string) {
    const tecla = evento.key;
    let siguiente: string;
    if (tecla === 'PageUp' || tecla === 'PageDown')
      siguiente = desplazarMes(dia, tecla === 'PageUp' ? -1 : 1);
    else if (tecla === 'Home' || tecla === 'End')
      siguiente = desplazarDias(dia, (tecla === 'Home' ? 0 : 6) - semanaDesdeLunes(dia));
    else if (flechas[tecla]) siguiente = desplazarDias(dia, flechas[tecla]);
    else return;
    evento.preventDefault();
    this.seleccionar(siguiente);
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLButtonElement>(`[data-dia="${this.seleccion()}"]`)
          ?.focus(),
      { injector: this.inyector },
    );
  }
}
