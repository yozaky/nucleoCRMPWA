import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonTextarea,
} from '@ionic/angular';
import { notaCrearEntradaSchema, type Nota, type Actividad } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { CrmLocal } from '../../data/crm-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { CrmComandos } from './crm-comandos.js';

const ICONO_ACTIVIDAD: Record<string, string> = {
  llamada: 'call-outline',
  whatsapp: 'logo-whatsapp',
  correo: 'mail-outline',
  visita: 'walk-outline',
};

@Component({
  selector: 'nu-historial-cliente',
  imports: [
    FormsModule,
    IonButton,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonTextarea,
    EsqueletoListaComponent,
  ],
  providers: [CrmComandos],
  templateUrl: './historial-cliente.component.html',
  styleUrl: './crm-ui.css',
})
export class HistorialClienteComponent {
  readonly clienteId = input.required<string>();
  readonly editable = input(false);
  readonly acceso = inject(AccesoService);
  readonly comandos = inject(CrmComandos);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly alertas = inject(AlertController);
  readonly notas = signal<Nota[]>([]);
  readonly actividades = signal<Actividad[]>([]);
  readonly pendientes = signal<string[]>([]);
  readonly vista = signal<'nota' | 'actividad'>('nota');
  readonly cursores = signal<(string | null)[]>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly disponible = signal(true);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  contenido = '';
  tocado = false;
  readonly puedeGuardar = computed(() => this.editable());
  constructor() {
    effect((limpiar) => {
      const id = this.clienteId();
      const vista = this.vista();
      const desde = this.cursores().at(-1) ?? null;
      this.acceso.sesion();
      this.acceso.local();
      this.notas.set([]);
      this.actividades.set([]);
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
          this.error.set(
            'No se pudo leer el historial. Revisa la sincronización y vuelve a abrir el cliente.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vivo) return;
          const lector = new CrmLocal(datos, this.acceso);
          if (vista === 'nota')
            retirar = lector.observar(
              'nota',
              id,
              desde,
              (p) => {
                if (vivo) {
                  this.notas.set(p.filas);
                  this.pendientes.set(p.pendientes);
                  this.disponible.set(p.disponible);
                  this.siguiente.set(p.siguiente);
                  this.cargando.set(false);
                }
              },
              fallo,
            );
          else
            retirar = lector.observar(
              'actividad',
              id,
              desde,
              (p) => {
                if (vivo) {
                  this.actividades.set(p.filas);
                  this.pendientes.set(p.pendientes);
                  this.disponible.set(p.disponible);
                  this.siguiente.set(p.siguiente);
                  this.cargando.set(false);
                }
              },
              fallo,
            );
        })
        .catch(fallo);
    });
  }
  cambiar(vista: 'nota' | 'actividad') {
    this.vista.set(vista);
    this.cursores.set([null]);
  }
  async puedeSalir() {
    if (this.guardando()) return false;
    if (!this.contenido.trim()) return true;
    const alerta = await this.alertas.create({
      header: 'Descartar nota',
      message: 'La nota todavía no se ha guardado.',
      buttons: [
        { text: 'Seguir aquí', role: 'cancel' },
        { text: 'Descartar nota', role: 'destructive' },
      ],
    });
    await alerta.present();
    const r = await alerta.onDidDismiss();
    if (r.role !== 'destructive') return false;
    this.contenido = '';
    return true;
  }
  async guardar() {
    this.tocado = true;
    if (
      this.guardando() ||
      !this.puedeGuardar() ||
      !notaCrearEntradaSchema.safeParse({ contenido: this.contenido, fijada: false }).success
    )
      return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.comandos.nota(this.clienteId(), this.contenido);
      this.contenido = '';
      this.tocado = false;
      this.aviso.set('Nota guardada en este dispositivo. Pendiente de enviar.');
    } catch (e) {
      this.error.set(
        e instanceof Error
          ? e.message
          : 'No se pudo guardar la nota. Revisa la conexión e intenta de nuevo.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
  fecha(valor: string) {
    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.acceso.sesion()?.perfil.empresa.zona_horaria ?? 'UTC',
    }).format(new Date(valor));
  }
  avanzar() {
    const s = this.siguiente();
    if (s) this.cursores.update((c) => [...c, s]);
  }
  volver() {
    this.cursores.update((c) => (c.length > 1 ? c.slice(0, -1) : c));
  }
  iconoActividad(tipo: string): string {
    return ICONO_ACTIVIDAD[tipo] ?? 'ellipse-outline';
  }
}
