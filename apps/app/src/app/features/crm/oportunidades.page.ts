import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonContent,
  IonButton,
  IonInput,
  IonTextarea,
  IonSelect,
  IonSelectOption,
  IonList,
  IonItem,
  IonLabel,
} from '@ionic/angular';
import {
  oportunidadCrearEntradaSchema,
  formatearImporteAgregado,
  type Oportunidad,
  type PipelineEtapa,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { CrmLocal, type FiltroCrm } from '../../data/crm-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { CrmComandos } from './crm-comandos.js';

@Component({
  selector: 'nu-oportunidades',
  imports: [
    RouterLink,
    FormsModule,
    IonContent,
    IonButton,
    IonInput,
    IonTextarea,
    IonSelect,
    IonSelectOption,
    IonList,
    IonItem,
    IonLabel,
    EsqueletoListaComponent,
    ImporteComponent,
  ],
  providers: [CrmComandos],
  templateUrl: './oportunidades.page.html',
  styleUrl: './crm-ui.css',
})
export class OportunidadesPage {
  readonly acceso = inject(AccesoService);
  readonly comandos = inject(CrmComandos);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly alertas = inject(AlertController);
  readonly filas = signal<Oportunidad[]>([]);
  readonly pendientes = signal<string[]>([]);
  readonly etapas = signal<PipelineEtapa[]>([]);
  readonly clientes = signal<{ id: string; nombre: string }[]>([]);
  readonly masClientes = signal(false);
  readonly busqueda = signal('');
  readonly cursores = signal<(string | null)[]>([null]);
  readonly siguiente = signal<string | null>(null);
  readonly orden = signal<NonNullable<FiltroCrm['ordenOportunidades']>>('titulo');
  readonly descendente = signal(false);
  readonly formulario = signal(false);
  readonly movimiento = signal<Oportunidad | null>(null);
  readonly guardando = signal(false);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly editable = computed(() =>
    this.acceso.permite({
      permiso: 'crm.oportunidades',
      capacidad: 'crm_avanzado',
      escritura: true,
    }),
  );
  readonly abiertas = computed(() => this.etapas().filter((e) => e.tipo === 'abierta'));
  readonly grupos = computed(() => {
    const Decimal = (v: string) => Number(v.replace(/[^0-9.-]/g, ''));
    return this.etapas()
      .map((etapa) => {
        const filas = this.filas().filter((o) => o.etapa_id === etapa.id);
        const suma = filas.reduce(
          (acc, o) => acc + (o.monto_estimado ? Decimal(o.monto_estimado) : 0),
          0,
        );
        const totalMonto =
          suma > 0
            ? (() => {
                try {
                  return formatearImporteAgregado(suma.toFixed(2));
                } catch {
                  return '';
                }
              })()
            : '';
        return { etapa, filas, totalMonto };
      })
      .filter((g) => g.filas.length);
  });
  titulo = '';
  cliente = '';
  etapa = '';
  monto = '';
  cierre = '';
  destino = '';
  motivo = '';
  tocado = false;
  constructor() {
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      const desde = this.cursores().at(-1) ?? null,
        ordenOportunidades = this.orden(),
        descendente = this.descendente();
      this.filas.set([]);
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
            'No se pudieron leer las oportunidades. Revisa tu acceso y la sincronización.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((d) => {
          if (!vivo) return;
          retirar = new CrmLocal(d, this.acceso).observar(
            'oportunidad',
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
            { ordenOportunidades, descendente },
          );
        })
        .catch(fallo);
    });
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      const busqueda = this.busqueda();
      this.clientes.set([]);
      this.etapas.set([]);
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      const fallo = () => {
        if (vivo)
          this.error.set('No se pudieron leer clientes y etapas. Revisa la sincronización.');
      };
      void this.dispositivo
        .abrir()
        .then((d) => {
          if (!vivo) return;
          retirar = new CrmLocal(d, this.acceso).observarCatalogos(
            busqueda,
            (p) => {
              if (vivo) {
                this.clientes.set(p.clientes);
                this.masClientes.set(p.mas);
                this.etapas.set(p.etapas);
                if (!this.etapa) this.etapa = p.etapas.find((e) => e.tipo === 'abierta')?.id ?? '';
              }
            },
            fallo,
          );
        })
        .catch(fallo);
    });
  }
  ordenar(campo: NonNullable<FiltroCrm['ordenOportunidades']>) {
    this.descendente.set(this.orden() === campo ? !this.descendente() : false);
    this.orden.set(campo);
    this.cursores.set([null]);
  }
  nombreCliente(id: string) {
    return this.clientes().find((c) => c.id === id)?.nombre ?? 'Ver cliente';
  }
  fecha(v: string) {
    return new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${v}T00:00:00Z`),
    );
  }
  async guardar() {
    this.tocado = true;
    if (!this.editable() || this.guardando()) return;
    const r = oportunidadCrearEntradaSchema.safeParse({
      titulo: this.titulo,
      cliente_id: this.cliente,
      etapa_id: this.etapa,
      monto_estimado: this.monto || null,
      cierre_estimado: this.cierre || null,
    });
    if (!r.success) {
      this.error.set(
        'Revisa el título, cliente, etapa e importe. Usa hasta dos decimales en el importe.',
      );
      return;
    }
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.comandos.oportunidad(r.data);
      this.titulo = '';
      this.monto = '';
      this.cierre = '';
      this.cliente = '';
      this.tocado = false;
      this.formulario.set(false);
      this.aviso.set('Oportunidad guardada en este dispositivo. Pendiente de enviar.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo guardar la oportunidad.');
    } finally {
      this.guardando.set(false);
    }
  }
  iniciarMovimiento(o: Oportunidad) {
    if (this.formulario() || this.guardando()) return;
    this.movimiento.set(o);
    this.destino = o.etapa_id;
    this.motivo = '';
    this.error.set('');
  }
  perdida() {
    return this.etapas().find((e) => e.id === this.destino)?.tipo === 'perdida';
  }
  async mover() {
    const o = this.movimiento();
    if (!o || !this.editable() || this.guardando()) return;
    if (this.perdida() && !this.motivo.trim()) {
      this.error.set('Escribe por qué se perdió esta oportunidad.');
      return;
    }
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.comandos.mover(o, this.destino, this.perdida() ? this.motivo : null);
      this.movimiento.set(null);
      this.motivo = '';
      this.aviso.set('Etapa guardada en este dispositivo. Pendiente de enviar.');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo cambiar la etapa.');
    } finally {
      this.guardando.set(false);
    }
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
    if (!this.titulo.trim() && !this.monto && !this.cierre && !this.movimiento()) return true;
    const a = await this.alertas.create({
      header: 'Descartar cambios',
      message: 'Los cambios todavía no se han guardado.',
      buttons: [
        { text: 'Seguir aquí', role: 'cancel' },
        { text: 'Descartar cambios', role: 'destructive' },
      ],
    });
    await a.present();
    return (await a.onDidDismiss()).role === 'destructive';
  }
}
