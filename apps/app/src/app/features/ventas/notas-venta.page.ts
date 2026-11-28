import { ModalDocumentoService } from './modal-documento.service.js';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { downloadOutline } from 'ionicons/icons';
import type { NotaVentaResumen } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { NotasVentaLocales } from '../../data/notas-venta-locales.js';
import { permiteCapturarNotaLocal } from './acceso-notas-venta.js';
import { NotasVentaListaComponent } from './notas-venta-lista.component.js';
import type { FiltroNotasVenta } from './presentacion-ventas.js';
import { VentasSubnavComponent } from './ventas-subnav.component.js';
import { descargarCsv } from '../../shared/exportar-csv.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';
@Component({
  providers: [ModalDocumentoService],
  selector: 'nu-notas-venta',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    NotasVentaListaComponent,
    VentasSubnavComponent,
    MotionEntradaDirective,
  ],
  template: `<ion-content
    ><main class="ventas">
      <nu-ventas-subnav seccion="notas-venta" />
      <a routerLink="/ventas">Volver a ventas</a>
      <header class="encabezado-documentos" nuMotionEntrada>
        <div>
          <h1>Notas de venta</h1>
          <p class="ayuda">Consulta notas de venta por folio, cliente o estado.</p>
          @if (!escritura()) {
            <p class="ayuda">Tu cuenta permite consultar notas de venta, sin guardar cambios.</p>
          }
        </div>
        <div class="acciones-documento">
          @if (crear()) {
            <ion-button (click)="formularios.abrir('nota')">Nueva nota de venta</ion-button>
          }
          @if (puedeExportar() && filas().length > 0) {
            <ion-button fill="outline" (click)="exportarCsv()">
              <ion-icon slot="start" name="download-outline" aria-hidden="true" />
              Exportar CSV
            </ion-button>
          }
          <ion-button fill="outline" (click)="actualizar()">Sincronizar</ion-button>
        </div>
      </header>
      <nu-notas-venta-lista
        [filas]="filas()"
        [pendientes]="pendientes()"
        [revisar]="revisar()"
        [filtro]="filtro()"
        [cargando]="cargando()"
        [error]="error()"
        [disponible]="disponible()"
        [hayAnterior]="cursores().length > 1"
        [haySiguiente]="!!siguiente()"
        (filtros)="filtrar($event)"
        (abrir)="abrir($event)"
        (avanzar)="avanzar()"
        (retroceder)="retroceder()"
        (reintentar)="recargar()"
      /></main
  ></ion-content>`,
  styleUrl: './ventas.css',
})
export class NotasVentaPage {
  readonly formularios = inject(ModalDocumentoService);
  readonly escritura = computed(() => permiteCapturarNotaLocal(this.acceso));
  readonly crear = computed(() => this.escritura());
  readonly puedeExportar = computed(() =>
    this.acceso.permite({ permiso: 'datos.exportar', consulta: true }),
  );
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly router = inject(Router);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly filtro = signal<FiltroNotasVenta>({ q: '', estado: '' });
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly filas = signal<readonly NotaVentaResumen[]>([]);
  readonly siguiente = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly disponible = signal(false);
  readonly pendientes = signal<string[]>([]);
  readonly revisar = signal<string[]>([]);
  private readonly revision = signal(0);
  readonly consulta = computed(() => ({
    limit: 50,
    ...(this.filtro().q ? { q: this.filtro().q } : {}),
    ...(this.filtro().estado ? { estado: this.filtro().estado as NotaVentaResumen['estado'] } : {}),
    ...(this.cursores().at(-1) ? { cursor: this.cursores().at(-1)! } : {}),
  }));
  constructor() {
    addIcons({ downloadOutline });
    effect(() => {
      if (this.red.enLinea() && this.crear())
        void import('./nota-venta-formulario.page.js').catch(() => {});
      if (
        this.red.enLinea() &&
        this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true })
      )
        void import('./nota-venta.page.js').catch(() => {});
    });
    effect((limpiar) => {
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      this.red.enLinea();
      this.sync.resultado();
      const consulta = this.consulta();
      let vigente = true;
      let retirar: (() => void) | undefined;
      this.cargando.set(true);
      this.error.set('');
      this.filas.set([]);
      this.siguiente.set(null);
      this.pendientes.set([]);
      this.revisar.set([]);
      const fallo = () => {
        if (vigente) {
          this.filas.set([]);
          this.cargando.set(false);
          this.error.set(
            'No se pudieron leer las notas de venta. Revisa tu acceso y la sincronización.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          retirar = new NotasVentaLocales(datos, this.acceso).observarLista(
            consulta,
            (p) => {
              if (!vigente) return;
              this.filas.set(p.filas);
              this.siguiente.set(p.siguiente_cursor);
              this.disponible.set(p.disponible);
              this.pendientes.set(p.pendientes);
              this.revisar.set(p.revisar);
              this.cargando.set(false);
            },
            fallo,
          );
        })
        .catch(fallo);
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
    });
  }
  ionViewWillEnter() {
    this.recargar();
    this.sync.sincronizarAhora();
  }
  recargar() {
    this.revision.update((n) => n + 1);
  }
  actualizar() {
    this.recargar();
    this.sync.sincronizarAhora();
  }
  filtrar(f: FiltroNotasVenta) {
    this.filtro.set(f);
    this.cursores.set([null]);
  }
  avanzar() {
    const c = this.siguiente();
    if (c && !this.cargando()) this.cursores.update((p) => [...p, c]);
  }
  retroceder() {
    if (this.cursores().length > 1 && !this.cargando()) this.cursores.update((p) => p.slice(0, -1));
  }
  abrir(id: string) {
    void this.router.navigate(['/ventas/notas-venta', id]);
  }
  exportarCsv() {
    const lista = this.filas();
    if (lista.length === 0) return;
    descargarCsv(
      'notas-venta',
      [
        'Folio',
        'Cliente',
        'Fecha emisión',
        'Condición',
        'Estado',
        'Estado cobro',
        'Total',
        'Saldo',
      ],
      lista.map((n) => [
        n.folio,
        n.cliente_nombre,
        n.fecha_emision,
        n.condicion_pago === 'credito' ? 'Crédito' : 'Contado',
        n.estado,
        n.estatus_cobro,
        n.total,
        n.saldo,
      ]),
    );
  }
}
