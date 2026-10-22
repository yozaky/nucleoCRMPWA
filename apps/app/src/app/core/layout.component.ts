import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import {
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRouterOutlet,
  IonSplitPane,
} from '@ionic/angular';
import { AccesoService } from './acceso.service.js';
import { AVISO_NAVEGACION, BASE_NAVEGACION, DESTINOS } from './destinos.js';
import { FranjaRedComponent } from '../shared/franja-red.component.js';
import { EstadoSyncService } from './estado-sync.service.js';

@Component({
  selector: 'nu-layout',
  imports: [
    IonFooter,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRouterOutlet,
    IonSplitPane,
    RouterLink,
    RouterLinkActive,
    FranjaRedComponent,
  ],
  template: `
    <a class="saltar" [href]="enlaceContenido()" (click)="saltar($event, contenido)"
      >Ir al contenido</a
    >
    <ion-split-pane contentId="contenido-nucleo" when="(min-width: 992px)">
      <aside class="lateral split-pane-side">
        <div class="marca">Núcleo</div>
        <p class="empresa">{{ empresa() }}</p>
        <nav aria-label="Navegación principal de escritorio">
          <ion-list lines="none">
            @for (destino of destinos(); track destino.ruta) {
              <ion-item
                [routerLink]="base + '/' + destino.ruta"
                routerLinkActive="seleccionado"
                ariaCurrentWhenActive="page"
                [detail]="false"
              >
                <ion-icon slot="start" [name]="destino.icono" aria-hidden="true" />
                <ion-label>{{ destino.titulo }}</ion-label>
              </ion-item>
            }
          </ion-list>
        </nav>
      </aside>
      <div #contenido id="contenido-nucleo" class="contenido" tabindex="-1">
        <header class="cabecera">
          <span class="marca movil">Núcleo</span>
          <span class="empresa">{{ empresa() }}</span>
        </header>
        @if (aviso) {
          <p class="demostracion">{{ aviso }}</p>
        }
        <nu-franja-red
          [pendientes]="sync.pendientes()"
          [estadoSync]="sync.franja()"
          [rutaSync]="base + '/sincronizacion'"
        />
        @if (accesoLocal()) {
          <p class="consulta-local" role="status">
            Los datos guardados están disponibles. Conéctate para comprobar tu cuenta.
          </p>
        }
        <div class="pagina"><ion-router-outlet /></div>
        <ion-footer class="inferior">
          <nav aria-label="Navegación principal móvil">
            @for (destino of moviles(); track destino.ruta) {
              <a
                [routerLink]="base + '/' + destino.ruta"
                routerLinkActive="seleccionado"
                ariaCurrentWhenActive="page"
              >
                <ion-icon [name]="destino.icono" aria-hidden="true" />
                <span>{{ destino.titulo }}</span>
              </a>
            }
            <a
              [routerLink]="base + '/mas'"
              [class.seleccionado]="masActivo()"
              [attr.aria-current]="masActivo() ? 'page' : null"
            >
              <ion-icon name="ellipsis-horizontal-outline" aria-hidden="true" /><span>Más</span>
            </a>
          </nav>
        </ion-footer>
      </div>
    </ion-split-pane>
  `,
  styleUrl: './layout.component.css',
})
export class LayoutComponent {
  readonly sync = inject(EstadoSyncService);
  private readonly acceso = inject(AccesoService);
  private readonly router = inject(Router);
  private readonly ruta = toSignal(
    this.router.events.pipe(
      filter((evento) => evento instanceof NavigationEnd),
      map((evento) => evento.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly base = inject(BASE_NAVEGACION);
  readonly aviso = inject(AVISO_NAVEGACION);
  readonly accesoLocal = this.acceso.local;
  readonly enlaceContenido = computed(() => `${this.ruta().split('#')[0]}#contenido-nucleo`);
  readonly empresa = computed(
    () =>
      this.acceso.sesion()?.perfil.empresa.nombre_comercial ??
      (this.accesoLocal() ? 'Datos guardados' : ''),
  );
  readonly destinos = computed(() =>
    DESTINOS.filter((destino) => this.acceso.permite(destino.acceso)),
  );
  readonly moviles = computed(() => this.destinos().filter((destino) => destino.movil));
  readonly masActivo = computed(() => {
    const ruta = this.ruta().split(/[?#]/)[0];
    return [
      'mas',
      ...this.destinos()
        .filter((destino) => !destino.movil)
        .map((destino) => destino.ruta),
    ].some(
      (destino) =>
        ruta === `${this.base}/${destino}` || ruta?.startsWith(`${this.base}/${destino}/`),
    );
  });

  saltar(evento: Event, contenido: HTMLElement): void {
    evento.preventDefault();
    contenido.focus();
  }
}
