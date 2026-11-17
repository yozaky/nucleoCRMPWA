import { Component, computed, effect, inject } from '@angular/core';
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
import { AlertasNavegacionService } from './alertas-navegacion.service.js';
import { AvisosService } from './avisos.service.js';
import { AVISO_NAVEGACION, BASE_NAVEGACION, DESTINOS, type Destino } from './destinos.js';
import { FranjaRedComponent } from '../shared/franja-red.component.js';
import { GuiaBienvenidaComponent } from '../shared/guia-bienvenida.component.js';
import { GuiaBienvenidaService } from './guia-bienvenida.service.js';
import { ChipUsuarioComponent } from '../shared/chip-usuario.component.js';
import { EstadoSyncService } from './estado-sync.service.js';
import { PushPreferenciasService } from '../features/ajustes/push-preferencias.service.js';

export interface MigajaNavegacion {
  seccion: string;
  rutaSeccion?: string;
  subseccion?: string;
}

export function resolverMigaja(url: string, base: string): MigajaNavegacion | null {
  const sinParametros = url.split(/[?#]/)[0] ?? '';
  const limpia = sinParametros.replace(new RegExp(`^${base}/?`), '').replace(/^\//, '');
  if (!limpia) return { seccion: 'Inicio' };

  const partes = limpia.split('/').filter(Boolean);
  const raiz = partes[0];

  switch (raiz) {
    case 'inicio':
      return { seccion: 'Inicio' };
    case 'clientes':
      if (partes[1] === 'nuevo')
        return {
          seccion: 'Clientes',
          rutaSeccion: `${base}/clientes`,
          subseccion: 'Nuevo cliente',
        };
      if (partes[1])
        return {
          seccion: 'Clientes',
          rutaSeccion: `${base}/clientes`,
          subseccion: 'Detalle de cliente',
        };
      return { seccion: 'Clientes' };
    case 'ventas': {
      const sub = partes[1];
      if (sub === 'cotizaciones') {
        if (partes[2] === 'nueva')
          return {
            seccion: 'Ventas',
            rutaSeccion: `${base}/ventas`,
            subseccion: 'Nueva cotización',
          };
        if (partes[2])
          return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Cotización' };
        return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Cotizaciones' };
      }
      if (sub === 'pedidos') {
        if (partes[2] === 'nuevo')
          return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Nuevo pedido' };
        if (partes[2])
          return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Pedido' };
        return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Pedidos' };
      }
      if (sub === 'notas-venta') {
        if (partes[2] === 'nueva')
          return {
            seccion: 'Ventas',
            rutaSeccion: `${base}/ventas`,
            subseccion: 'Nueva nota de venta',
          };
        if (partes[2])
          return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Nota de venta' };
        return { seccion: 'Ventas', rutaSeccion: `${base}/ventas`, subseccion: 'Notas de venta' };
      }
      return { seccion: 'Ventas' };
    }
    case 'cobranza': {
      const sub = partes[1];
      if (sub === 'pagos') {
        if (partes[2] === 'nuevo')
          return {
            seccion: 'Cobranza',
            rutaSeccion: `${base}/cobranza`,
            subseccion: 'Registrar pago',
          };
        if (partes[2])
          return {
            seccion: 'Cobranza',
            rutaSeccion: `${base}/cobranza`,
            subseccion: 'Detalle de pago',
          };
        return { seccion: 'Cobranza', rutaSeccion: `${base}/cobranza`, subseccion: 'Pagos' };
      }
      if (sub === 'vencidas')
        return {
          seccion: 'Cobranza',
          rutaSeccion: `${base}/cobranza`,
          subseccion: 'Notas vencidas',
        };
      if (sub === 'cobros-hoy')
        return {
          seccion: 'Cobranza',
          rutaSeccion: `${base}/cobranza`,
          subseccion: 'Cobros de hoy',
        };
      return { seccion: 'Cobranza' };
    }
    case 'productos':
      if (partes[1] === 'nuevo')
        return {
          seccion: 'Productos',
          rutaSeccion: `${base}/productos`,
          subseccion: 'Nuevo producto',
        };
      if (partes[1] === 'categorias')
        return { seccion: 'Productos', rutaSeccion: `${base}/productos`, subseccion: 'Categorías' };
      return { seccion: 'Productos' };
    case 'inventario':
      if (partes[1] === 'movimiento')
        return {
          seccion: 'Inventario',
          rutaSeccion: `${base}/inventario`,
          subseccion: 'Registrar movimiento',
        };
      if (partes[1] === 'kardex')
        return { seccion: 'Inventario', rutaSeccion: `${base}/inventario`, subseccion: 'Kardex' };
      return { seccion: 'Inventario' };
    case 'tareas':
      return { seccion: 'Tareas' };
    case 'oportunidades':
      return { seccion: 'Oportunidades' };
    case 'panel':
      return { seccion: 'Panel' };
    case 'notificaciones':
      return { seccion: 'Notificaciones' };
    case 'ajustes':
      if (partes[1] === 'plan')
        return { seccion: 'Ajustes', rutaSeccion: `${base}/ajustes`, subseccion: 'Plan y uso' };
      if (partes[1] === 'equipo')
        return {
          seccion: 'Ajustes',
          rutaSeccion: `${base}/ajustes`,
          subseccion: 'Equipo e invitaciones',
        };
      if (partes[1] === 'cobranza')
        return {
          seccion: 'Ajustes',
          rutaSeccion: `${base}/ajustes`,
          subseccion: 'Configuración de cobranza',
        };
      if (partes[1] === 'bitacora')
        return { seccion: 'Ajustes', rutaSeccion: `${base}/ajustes`, subseccion: 'Bitácora' };
      if (partes[1] === 'avisos')
        return {
          seccion: 'Ajustes',
          rutaSeccion: `${base}/ajustes`,
          subseccion: 'Avisos del dispositivo',
        };
      return { seccion: 'Ajustes' };
    case 'mas':
      return { seccion: 'Más opciones' };
    default: {
      const nombre = raiz ?? 'Inicio';
      return { seccion: nombre.charAt(0).toUpperCase() + nombre.slice(1) };
    }
  }
}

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
    GuiaBienvenidaComponent,
    ChipUsuarioComponent,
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
          @for (grupo of grupos(); track grupo.nombre) {
            <p class="grupo">{{ grupo.nombre }}</p>
            <ion-list lines="none">
              @for (destino of grupo.destinos; track destino.ruta) {
                <ion-item
                  [routerLink]="base + '/' + destino.ruta"
                  routerLinkActive="seleccionado"
                  ariaCurrentWhenActive="page"
                  [detail]="false"
                >
                  <ion-icon slot="start" [name]="destino.icono" aria-hidden="true" />
                  <ion-label>{{ destino.titulo }}</ion-label>
                  @if (destino.ruta === 'cobranza' && alertas.alertaCobranza()) {
                    <span slot="end" class="alerta-dot" aria-hidden="true"></span>
                    <span class="sr-only">, notas vencidas</span>
                  }
                  @if (destino.ruta === 'inventario' && alertas.alertaInventario()) {
                    <span slot="end" class="alerta-dot" aria-hidden="true"></span>
                    <span class="sr-only">, existencias bajo mínimo</span>
                  }
                  @if (destino.ruta === 'sincronizacion' && pendientesSync(); as n) {
                    <span slot="end" class="insignia" aria-hidden="true">{{ n }}</span>
                    <span class="sr-only">, {{ n }} cambios pendientes de enviar</span>
                  }
                </ion-item>
              }
            </ion-list>
          }
        </nav>
      </aside>
      <div #contenido id="contenido-nucleo" class="contenido" tabindex="-1">
        <header class="cabecera" role="banner">
          <div class="identidad">
            <span class="marca movil">Núcleo</span>
            <span class="empresa">{{ empresa() }}</span>
          </div>
          <div class="acciones-cabecera">
            @if (migaja(); as m) {
              @if (m.subseccion) {
                <nav class="migaja" aria-label="Ubicación en la aplicación">
                  <a [routerLink]="m.rutaSeccion" class="migaja-seccion">{{ m.seccion }}</a>
                  <span class="migaja-separador" aria-hidden="true">/</span>
                  <span class="migaja-actual" aria-current="page">{{ m.subseccion }}</span>
                </nav>
              }
            }
            <nu-chip-usuario />
          </div>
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
                <span class="nav-icono-wrap">
                  <ion-icon [name]="destino.icono" aria-hidden="true" />
                  @if (destino.ruta === 'cobranza' && alertas.alertaCobranza()) {
                    <span class="alerta-dot-movil" aria-hidden="true"></span>
                    <span class="sr-only">, notas vencidas</span>
                  }
                </span>
                <span>{{ destino.titulo }}</span>
              </a>
            }
            <a
              [routerLink]="base + '/mas'"
              [class.seleccionado]="masActivo()"
              [attr.aria-current]="masActivo() ? 'page' : null"
            >
              <span class="nav-icono-wrap">
                <ion-icon name="ellipsis-horizontal-outline" aria-hidden="true" />
                @if (alertas.alertaInventario()) {
                  <span class="alerta-dot-movil" aria-hidden="true"></span>
                  <span class="sr-only">, alertas pendientes</span>
                }
              </span>
              <span
                >Más
                @if (pendientesSync(); as n) {
                  <span class="insignia" aria-hidden="true">{{ n }}</span>
                  <span class="sr-only">, {{ n }} cambios pendientes de enviar</span>
                }
              </span>
            </a>
          </nav>
        </ion-footer>
      </div>
    </ion-split-pane>
    <nu-guia-bienvenida />
  `,
  styleUrl: './layout.component.css',
})
export class LayoutComponent {
  readonly sync = inject(EstadoSyncService);
  readonly guia = inject(GuiaBienvenidaService);
  readonly alertas = inject(AlertasNavegacionService);
  private readonly push = inject(PushPreferenciasService);
  private readonly avisos = inject(AvisosService);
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
  readonly pendientesSync = this.sync.pendientes;
  readonly enlaceContenido = computed(() => `${this.ruta().split('#')[0]}#contenido-nucleo`);
  readonly empresa = computed(
    () =>
      this.acceso.sesion()?.perfil.empresa.nombre_comercial ??
      (this.accesoLocal() ? 'Datos guardados' : ''),
  );
  readonly migaja = computed(() => resolverMigaja(this.ruta(), this.base));
  readonly destinos = computed(() =>
    DESTINOS.filter((destino) => this.acceso.permite(destino.acceso)),
  );
  /** Agrupa los destinos permitidos preservando el orden del menú. */
  readonly grupos = computed(() => {
    const orden: Destino['grupo'][] = ['Operación', 'Catálogo', 'Sistema'];
    return orden
      .map((nombre) => ({
        nombre,
        destinos: this.destinos().filter((d) => d.grupo === nombre),
      }))
      .filter((g) => g.destinos.length > 0);
  });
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

  constructor() {
    effect(() => {
      if (this.acceso.sesion() || this.accesoLocal()) {
        this.guia.comprobarPrimerAcceso();
        if (!this.guia.visible() && this.acceso.sesion()) {
          void this.push.comprobarYActivarAutomatico(this.avisos);
        }
      }
    });
  }

  saltar(evento: Event, contenido: HTMLElement): void {
    evento.preventDefault();
    contenido.focus();
  }
}
