import { ModalDocumentoService } from './modal-documento.service.js';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon } from '@ionic/angular';
import type { CotizacionResumen } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { SyncService } from '../../core/sync.service.js';
import { CotizacionesLocales } from '../../data/cotizaciones-locales.js';
import { permiteCotizarLocal } from './acceso-cotizaciones.js';
import { CotizacionesListaComponent } from './cotizaciones-lista.component.js';
import type { FiltroCotizaciones } from './presentacion-ventas.js';
import { VentasSubnavComponent } from './ventas-subnav.component.js';
import { MotionEntradaDirective } from '../../shared/motion-ui.js';
@Component({
  providers: [ModalDocumentoService],
  selector: 'nu-cotizaciones',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    CotizacionesListaComponent,
    VentasSubnavComponent,
    MotionEntradaDirective,
  ],
  template: `<ion-content
    ><main class="ventas">
      <nu-ventas-subnav seccion="cotizaciones" />
      <a class="volver-ventas" routerLink="/ventas">
        <ion-icon name="chevron-back-outline" aria-hidden="true" /> Volver a ventas
      </a>
      <header class="encabezado-documentos" nuMotionEntrada>
        <div>
          <h1>Cotizaciones</h1>
          <p class="ayuda">Consulta propuestas por folio, cliente o estado.</p>
          @if (!escritura()) {
            <p class="ayuda">Tu cuenta permite consultar cotizaciones, sin guardar cambios.</p>
          }
        </div>
        <div class="acciones-documento">
          @if (crear()) {
            <ion-button (click)="formularios.abrir('cotizacion')">
              <ion-icon slot="start" name="add-outline" aria-hidden="true" />
              Nueva cotización
            </ion-button>
          }
          <ion-button fill="outline" (click)="actualizar()">
            <ion-icon slot="start" name="sync-outline" aria-hidden="true" />
            Sincronizar
          </ion-button>
        </div>
      </header>
      <nu-cotizaciones-lista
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
  styles: `
    .volver-ventas {
      gap: 4px;
      color: var(--nu-primary);
      font-size: var(--nu-font-14);
      text-decoration: none;
    }
  `,
})
export class CotizacionesPage {
  readonly formularios = inject(ModalDocumentoService);
  readonly escritura = computed(() => permiteCotizarLocal(this.acceso));
  readonly crear = this.escritura;
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly router = inject(Router);
  private readonly acceso = inject(AccesoService);
  private readonly red = inject(RedService);
  readonly filtro = signal<FiltroCotizaciones>({ q: '', estado: '' });
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly filas = signal<readonly CotizacionResumen[]>([]);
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
    ...(this.filtro().estado
      ? { estado: this.filtro().estado as CotizacionResumen['estado'] }
      : {}),
    ...(this.cursores().at(-1) ? { cursor: this.cursores().at(-1)! } : {}),
  }));
  constructor() {
    effect(() => {
      if (this.red.enLinea() && this.crear())
        void import('./cotizacion-formulario.page.js').catch(() => {});
      if (
        this.red.enLinea() &&
        this.acceso.permite({ permiso: 'ventas.ver', capacidad: 'ventas', consulta: true })
      )
        void import('./cotizacion.page.js').catch(() => {});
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
            'No se pudieron leer las cotizaciones. Revisa tu acceso y la sincronización.',
          );
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          retirar = new CotizacionesLocales(datos, this.acceso).observarLista(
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
  filtrar(f: FiltroCotizaciones) {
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
    void this.router.navigate(['/ventas/cotizaciones', id]);
  }
}
