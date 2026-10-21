import { ClienteCotizaciones } from './cliente-cotizaciones.js';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent } from '@ionic/angular';
import type { PedidoResumen } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { RedService } from '../../core/red.service.js';
import { ApiError } from '../../core/api-error.js';
import { ClientePedidos, ESCRITURA_PEDIDOS } from './cliente-pedidos.js';
import { PedidosListaComponent } from './pedidos-lista.component.js';
import type { FiltroPedidos } from './presentacion-ventas.js';
@Component({
  selector: 'nu-pedidos',
  imports: [IonButton, RouterLink, IonContent, PedidosListaComponent],
  providers: [ClientePedidos, ClienteCotizaciones],
  template: `<ion-content
    ><main class="ventas">
      <a routerLink="/ventas">Volver a ventas</a>
      <header>
        <h1>Pedidos</h1>
        <p class="ayuda">Consulta pedidos por folio, cliente o estado.</p>
        @if (!escritura()) {
          <p class="ayuda">Tu cuenta permite consultar pedidos, sin guardar cambios.</p>
        }
        @if (escritura() && red.enLinea()) {
          <ion-button routerLink="/ventas/pedidos/nuevo">Nuevo pedido</ion-button>
        }
      </header>
      <nu-pedidos-lista
        [filas]="filas()"
        [filtro]="filtro()"
        [cargando]="cargando()"
        [error]="error()"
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
export class PedidosPage {
  readonly escritura = computed(() => this.acceso.permite(ESCRITURA_PEDIDOS));
  private readonly cliente = inject(ClientePedidos);
  private readonly router = inject(Router);
  private readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  readonly filtro = signal<FiltroPedidos>({ q: '', estado: '' });
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly filas = signal<readonly PedidoResumen[]>([]);
  readonly siguiente = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  private readonly revision = signal(0);
  readonly consulta = computed(() => ({
    limit: 50,
    ...(this.filtro().q ? { q: this.filtro().q } : {}),
    ...(this.filtro().estado ? { estado: this.filtro().estado as PedidoResumen['estado'] } : {}),
    ...(this.cursores().at(-1) ? { cursor: this.cursores().at(-1)! } : {}),
  }));
  constructor() {
    effect((limpiar) => {
      this.revision();
      this.acceso.sesion();
      this.acceso.local();
      this.red.enLinea();
      const consulta = this.consulta();
      let vigente = true;
      this.cargando.set(true);
      this.error.set('');
      this.filas.set([]);
      this.siguiente.set(null);
      void this.cliente
        .listar(consulta)
        .then((p) => {
          if (vigente) {
            this.filas.set(p.datos);
            this.siguiente.set(p.siguiente_cursor);
          }
        })
        .catch((e) => {
          if (vigente)
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudieron cargar las pedidos. Vuelve a intentar.',
            );
        })
        .finally(() => {
          if (vigente) this.cargando.set(false);
        });
      limpiar(() => {
        vigente = false;
      });
    });
  }
  ionViewWillEnter() {
    this.recargar();
  }
  recargar() {
    this.revision.update((n) => n + 1);
  }
  filtrar(f: FiltroPedidos) {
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
    void this.router.navigate(['/ventas/pedidos', id]);
  }
}
