import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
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

const mes = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full', timeZone: 'UTC' });
const flechas: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

@Component({
  selector: 'nu-calendario-tareas',
  imports: [IonIcon, RouterLink],
  templateUrl: './calendario-tareas.component.html',
  styleUrl: './calendario-tareas.css',
})
export class CalendarioTareasComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly inyector = inject(Injector);
  readonly agenda = signal<AgendaTareas | null>(null);
  readonly estado = signal<'cargando' | 'lista' | 'no-disponible' | 'error'>('cargando');
  readonly seleccion = signal('');
  readonly prioridades = { baja: 'Baja', media: 'Media', alta: 'Alta' };
  readonly diasSemana = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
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
    effect((limpiar) => {
      const referencia = this.acceso.sesion() ?? this.acceso.local();
      const permitido =
        this.acceso.permite({ permiso: 'crm.tareas', capacidad: 'crm_avanzado', consulta: true }) &&
        this.acceso.permite({ capacidad: 'crm', consulta: true });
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
  moverMes(cantidad: number) {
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
