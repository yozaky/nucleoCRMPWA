import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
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
  IonModal,
  IonIcon,
} from '@ionic/angular';
import {
  oportunidadCrearEntradaSchema,
  formatearImporteAgregado,
  type Oportunidad,
  type PipelineEtapa,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import {
  CotizacionesLocales,
  type ProductosCotizadosLocal,
} from '../../data/cotizaciones-locales.js';
import { CrmLocal, type FiltroCrm } from '../../data/crm-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { MiniaturaProductoComponent } from '../../shared/miniatura-producto.component.js';
import { MotionEntradaDirective, MotionModalDirective } from '../../shared/motion-ui.js';
import { CrmComandos } from './crm-comandos.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { permiteCotizarLocal } from '../ventas/acceso-cotizaciones.js';

@Component({
  selector: 'nu-oportunidades',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    FormsModule,
    IonContent,
    IonButton,
    IonInput,
    IonTextarea,
    IonSelect,
    IonSelectOption,
    IonModal,
    IonIcon,
    EsqueletoListaComponent,
    ImporteComponent,
    MiniaturaProductoComponent,
    MotionEntradaDirective,
    MotionModalDirective,
  ],
  providers: [CrmComandos],
  templateUrl: './oportunidades.page.html',
  styleUrls: ['./crm-ui.css', './oportunidades.page.css'],
})
export class OportunidadesPage {
  readonly textos = TEXTOS_INTERFAZ.oportunidades;
  readonly acceso = inject(AccesoService);
  readonly comandos = inject(CrmComandos);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly alertas = inject(AlertController);
  readonly filas = signal<Oportunidad[]>([]);
  readonly cotizaciones = signal<ReadonlyMap<string, ProductosCotizadosLocal> | null>(null);
  readonly puedeCotizar = computed(() => permiteCotizarLocal(this.acceso));
  readonly puedeVerCotizaciones = computed(
    () =>
      this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true }) &&
      this.acceso.permite({ permiso: 'clientes.ver', consulta: true }) &&
      (this.acceso.sesion()?.perfil ?? this.acceso.local())?.membresia.rol !== 'caja_almacen',
  );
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
  readonly errorEditor = signal('');
  private readonly revision = signal(0);
  private readonly modal = viewChild<IonModal>('editorOportunidad');
  readonly puedeCerrarEditor = async (_datos?: unknown, rol?: string) =>
    rol === 'guardado' || (await this.puedeSalir());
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
    return this.etapas()
      .map((etapa) => {
        const filas = this.filas().filter((o) => o.etapa_id === etapa.id);
        const centavos = filas.reduce((acumulado, oportunidad) => {
          const [entero = '0', fraccion = ''] = (oportunidad.monto_estimado ?? '0').split('.');
          return acumulado + BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, '0'));
        }, 0n);
        const totalMonto = filas.some((o) => o.monto_estimado !== null)
          ? formatearImporteAgregado(
              `${centavos / 100n}.${String(centavos % 100n).padStart(2, '0')}`,
            )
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
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      const desde = this.cursores().at(-1) ?? null,
        ordenOportunidades = this.orden(),
        descendente = this.descendente();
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
          this.error.set(this.textos.errorLectura);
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
      const filas = this.filas();
      this.cotizaciones.set(null);
      if (!this.puedeVerCotizaciones() || !filas.length) return;
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      const recibir = (resultado: ReadonlyMap<string, ProductosCotizadosLocal>) => {
        if (vivo) this.cotizaciones.set(resultado);
      };
      const fallo = () => {
        if (vivo) this.cotizaciones.set(null);
      };
      void this.dispositivo
        .abrir()
        .then((d) => {
          if (vivo)
            retirar = new CotizacionesLocales(d, this.acceso).observarProductosPorOportunidad(
              filas,
              recibir,
              fallo,
            );
        })
        .catch(fallo);
    });
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      this.revision();
      const busqueda = this.busqueda();
      this.clientes.set([]);
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      const fallo = () => {
        if (vivo) this.error.set(this.textos.errorCatalogos);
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
  recargar() {
    this.revision.update((n) => n + 1);
  }
  async cerrarEditor() {
    const cerrado = await this.modal()?.dismiss(undefined, 'cancel');
    if (cerrado === undefined && (await this.puedeSalir())) {
      this.limpiarEditor();
    }
    return cerrado;
  }
  limpiarEditor() {
    this.titulo = '';
    this.monto = '';
    this.cierre = '';
    this.cliente = '';
    this.etapa = this.abiertas()[0]?.id ?? '';
    this.tocado = false;
    this.formulario.set(false);
    this.movimiento.set(null);
    this.motivo = '';
    this.destino = '';
    this.errorEditor.set('');
    this.busqueda.set('');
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
      this.errorEditor.set(
        'Revisa el título, cliente, etapa e importe. Usa hasta dos decimales en el importe.',
      );
      return;
    }
    this.guardando.set(true);
    this.errorEditor.set('');
    try {
      await this.comandos.oportunidad(r.data);
      await this.modal()?.dismiss(undefined, 'guardado');
      this.aviso.set(this.textos.guardada);
    } catch (e) {
      this.errorEditor.set(e instanceof Error ? e.message : this.textos.errorGuardado);
    } finally {
      this.guardando.set(false);
    }
  }
  iniciarMovimiento(o: Oportunidad) {
    if (this.formulario() || this.movimiento() || this.guardando() || !this.editable()) return;
    this.movimiento.set(o);
    this.destino = o.etapa_id;
    this.motivo = '';
    this.errorEditor.set('');
  }
  perdida() {
    return this.etapas().find((e) => e.id === this.destino)?.tipo === 'perdida';
  }
  async mover() {
    const o = this.movimiento();
    if (!o || !this.editable() || this.guardando()) return;
    if (this.perdida() && !this.motivo.trim()) {
      this.errorEditor.set(this.textos.motivoPerdida);
      return;
    }
    this.guardando.set(true);
    this.errorEditor.set('');
    try {
      await this.comandos.mover(o, this.destino, this.perdida() ? this.motivo : null);
      await this.modal()?.dismiss(undefined, 'guardado');
      this.aviso.set('Etapa guardada en este dispositivo. Pendiente de enviar.');
    } catch (e) {
      this.errorEditor.set(e instanceof Error ? e.message : 'No se pudo cambiar la etapa.');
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
    const movimiento = this.movimiento();
    const cambiosEtapa =
      movimiento && (this.destino !== movimiento.etapa_id || !!this.motivo.trim());
    const cambiosAlta =
      this.formulario() &&
      (this.titulo.trim() ||
        this.cliente ||
        this.monto ||
        this.cierre ||
        this.etapa !== (this.abiertas()[0]?.id ?? ''));
    if (!cambiosEtapa && !cambiosAlta) return true;
    const a = await this.alertas.create({
      header: 'Descartar cambios',
      message: 'Los cambios todavía no se han guardado.',
      buttons: [
        { text: 'Seguir aquí', role: 'cancel' },
        { text: 'Descartar cambios', role: 'destructive' },
      ],
    });
    const cierre = a.onDidDismiss();
    await a.present();
    return (await cierre).role === 'destructive';
  }
}
