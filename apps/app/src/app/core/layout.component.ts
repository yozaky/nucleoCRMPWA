import { Component, DestroyRef, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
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
import {
  AVISO_NAVEGACION,
  BASE_NAVEGACION,
  DESTINOS,
  navegacionMovil,
  type Destino,
} from './destinos.js';
import { FranjaRedComponent } from '../shared/franja-red.component.js';
import { AvisoGuardadoComponent } from '../shared/aviso-guardado.component.js';
import { GuiaBienvenidaComponent } from '../shared/guia-bienvenida.component.js';
import { GuiaBienvenidaService } from './guia-bienvenida.service.js';
import { CerrarSesionComponent } from '../shared/cerrar-sesion.component.js';
import { EstadoSyncService } from './estado-sync.service.js';
import { TemaService } from './tema.service.js';
import { animarElementosCascada, animarPaginaActiva } from '../shared/motion-ui.js';
import { PushPreferenciasService } from '../features/ajustes/push-preferencias.service.js';
import { rutaDeVentas, seccionesVentas } from './navegacion-ventas.js';
import { TEXTOS_INTERFAZ } from './textos-interfaz.js';
import { PreparacionCobranza } from './preparacion-cobranza.js';
import { RedService } from './red.service.js';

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
            seccion: TEXTOS_INTERFAZ.cobranza.titulo,
            rutaSeccion: `${base}/cobranza`,
            subseccion: TEXTOS_INTERFAZ.cobranza.registrar,
          };
        if (partes[2])
          return {
            seccion: TEXTOS_INTERFAZ.cobranza.titulo,
            rutaSeccion: `${base}/cobranza`,
            subseccion: TEXTOS_INTERFAZ.cobranza.detalle,
          };
        return {
          seccion: TEXTOS_INTERFAZ.cobranza.titulo,
          rutaSeccion: `${base}/cobranza`,
          subseccion: TEXTOS_INTERFAZ.cobranza.historial,
        };
      }
      if (sub === 'vencidas')
        return {
          seccion: TEXTOS_INTERFAZ.cobranza.titulo,
          rutaSeccion: `${base}/cobranza`,
          subseccion: 'Notas vencidas',
        };
      if (sub === 'hoy')
        return {
          seccion: TEXTOS_INTERFAZ.cobranza.titulo,
          rutaSeccion: `${base}/cobranza`,
          subseccion: TEXTOS_INTERFAZ.cobranza.hoy,
        };
      if (sub === 'clientes' && partes[2])
        return {
          seccion: TEXTOS_INTERFAZ.cobranza.titulo,
          rutaSeccion: `${base}/cobranza`,
          subseccion: 'Estado de cuenta',
        };
      return { seccion: TEXTOS_INTERFAZ.cobranza.titulo };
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
      return { seccion: TEXTOS_INTERFAZ.oportunidades.titulo };
    case 'panel':
      return { seccion: TEXTOS_INTERFAZ.panel.titulo };
    case 'sincronizacion':
      return { seccion: TEXTOS_INTERFAZ.sincronizacion.titulo };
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
          subseccion: TEXTOS_INTERFAZ.cobranza.recordatorios,
        };
      if (partes[1] === 'bitacora')
        return {
          seccion: 'Ajustes',
          rutaSeccion: `${base}/ajustes`,
          subseccion: TEXTOS_INTERFAZ.bitacora.titulo,
        };
      if (partes[1] === 'avisos')
        return {
          seccion: 'Ajustes',
          rutaSeccion: `${base}/ajustes`,
          subseccion: 'Avisos del dispositivo',
        };
      if (partes[1] === 'tema')
        return {
          seccion: 'Ajustes',
          rutaSeccion: `${base}/ajustes`,
          subseccion: 'Tema y apariencia',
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
    AvisoGuardadoComponent,
    GuiaBienvenidaComponent,
    CerrarSesionComponent,
  ],
  template: `
    <a class="saltar" [href]="enlaceContenido()" (click)="saltar($event, contenido)"
      >Ir al contenido</a
    >
    <ion-split-pane contentId="contenido-nucleo" [disabled]="true">
      <aside
        id="menu-lateral-nucleo"
        class="lateral"
        [class.abierto]="menuAbierto()"
        [class.colapsado]="!menuAbierto()"
        (keydown.escape)="ocultarAyuda()"
        (window:resize)="ocultarAyuda()"
      >
        <div class="cabecera-lateral">
          <div class="marca-bloque">
            <span class="monograma" aria-hidden="true">
              <svg viewBox="0 0 32 32" focusable="false">
                <polygon
                  points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2"
                  fill="none"
                  stroke="currentColor"
                  stroke-opacity="0.34"
                  stroke-width="1.4"
                  stroke-linejoin="round"
                />
                <polygon
                  points="9.5,11 13.4,13.2 13.4,22.5 9.5,20.3"
                  fill="currentColor"
                  fill-opacity="0.68"
                />
                <polygon
                  points="22.5,21 18.6,18.8 18.6,9.5 22.5,11.7"
                  fill="currentColor"
                  fill-opacity="0.46"
                />
                <polygon points="9.5,11 13.6,8.8 22.5,21 18.4,23.2" fill="currentColor" />
              </svg>
            </span>
            <div class="marca-info">
              <span class="marca">Núcleo</span>
              @if (empresa()) {
                <span class="empresa" [title]="empresa()">{{ empresa() }}</span>
              }
            </div>
            <div class="acciones-laterales-top">
              <a
                class="boton-icono-lateral"
                [routerLink]="base + '/notificaciones'"
                routerLinkActive="activo"
                aria-label="Notificaciones"
                title="Notificaciones"
              >
                <ion-icon name="notifications-outline" aria-hidden="true" />
              </a>
              <button
                type="button"
                class="boton-icono-lateral"
                (click)="alternarMenu()"
                [attr.aria-label]="
                  menuAbierto() ? 'Minimizar menú lateral' : 'Expandir menú lateral'
                "
                [title]="menuAbierto() ? 'Minimizar menú lateral' : 'Expandir menú lateral'"
              >
                <ion-icon
                  [name]="menuAbierto() ? 'chevron-back-outline' : 'chevron-forward-outline'"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </div>
        <nav
          class="nav-lateral"
          aria-label="Navegación principal de escritorio"
          (scroll)="ocultarAyuda()"
        >
          @for (grupo of grupos(); track grupo.nombre) {
            <p class="grupo">{{ grupo.nombre }}</p>
            <ion-list lines="none">
              @for (destino of grupo.destinos; track destino.ruta) {
                @if (destino.ruta === 'ventas') {
                  <div role="listitem">
                    <button
                      type="button"
                      class="grupo-ventas-control"
                      [class.activo]="enVentas()"
                      [attr.aria-expanded]="ventasAbiertas()"
                      aria-controls="secciones-ventas-menu"
                      (click)="ventasAbiertas.update(alternar); ocultarAyuda()"
                      (mouseenter)="mostrarAyuda($event, 'Ventas')"
                      (mouseleave)="ocultarAyudaDespues()"
                      (focusin)="mostrarAyuda($event, 'Ventas')"
                      (focusout)="ocultarAyuda()"
                    >
                      <ion-icon name="receipt-outline" aria-hidden="true" />
                      <span class="etiqueta-lateral">Ventas</span>
                      <ion-icon
                        class="flecha-ventas"
                        [class.expandida]="ventasAbiertas()"
                        name="chevron-down-outline"
                        aria-hidden="true"
                      />
                    </button>
                    <div
                      id="secciones-ventas-menu"
                      class="submenu-ventas"
                      [hidden]="!ventasAbiertas()"
                    >
                      <a
                        class="subventa"
                        [routerLink]="base + '/ventas'"
                        routerLinkActive="seleccionado"
                        [routerLinkActiveOptions]="{ exact: true }"
                        ariaCurrentWhenActive="page"
                        (mouseenter)="mostrarAyuda($event, 'Ver ventas')"
                        (mouseleave)="ocultarAyudaDespues()"
                        (focusin)="mostrarAyuda($event, 'Ver ventas')"
                        (focusout)="ocultarAyuda()"
                        (click)="ocultarAyuda()"
                        ><ion-icon name="stats-chart-outline" aria-hidden="true" />
                        <span class="etiqueta-lateral">Ver ventas</span></a
                      >
                      @for (seccion of ventas(); track seccion.clave) {
                        <a
                          class="subventa"
                          [routerLink]="base + '/ventas/' + seccion.clave"
                          routerLinkActive="seleccionado"
                          ariaCurrentWhenActive="page"
                          (mouseenter)="mostrarAyuda($event, seccion.titulo)"
                          (mouseleave)="ocultarAyudaDespues()"
                          (focusin)="mostrarAyuda($event, seccion.titulo)"
                          (focusout)="ocultarAyuda()"
                          (click)="ocultarAyuda()"
                          ><ion-icon
                            [name]="
                              seccion.clave === 'cotizaciones'
                                ? 'document-text-outline'
                                : seccion.clave === 'pedidos'
                                  ? 'cube-outline'
                                  : 'receipt-outline'
                            "
                            aria-hidden="true"
                          />
                          <span class="etiqueta-lateral">{{ seccion.titulo }}</span></a
                        >
                      }
                    </div>
                  </div>
                } @else {
                  <ion-item
                    [routerLink]="base + '/' + destino.ruta"
                    routerLinkActive="seleccionado"
                    ariaCurrentWhenActive="page"
                    [detail]="false"
                    (mouseenter)="mostrarAyuda($event, destino.titulo)"
                    (mouseleave)="ocultarAyudaDespues()"
                    (focusin)="mostrarAyuda($event, destino.titulo)"
                    (focusout)="ocultarAyuda()"
                    (click)="ocultarAyuda()"
                  >
                    <ion-icon slot="start" [name]="destino.icono" aria-hidden="true" />
                    <ion-label class="etiqueta-lateral">{{ destino.titulo }}</ion-label>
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
              }
            </ion-list>
          }
        </nav>
        <div class="pie-lateral">
          <div class="selector-acento" role="group" aria-label="Color de acento">
            <span class="etiqueta-acento">Estilo</span>
            <div class="puntos-acento">
              <button
                type="button"
                class="punto-acento acento-fintech"
                [class.activo]="tema.acento() === 'fintech'"
                [attr.aria-pressed]="tema.acento() === 'fintech'"
                aria-label="Estilo Esmeralda Fintech"
                title="Esmeralda Fintech"
                (click)="tema.cambiarAcento('fintech')"
              ></button>
              <button
                type="button"
                class="punto-acento acento-blue"
                [class.activo]="tema.acento() === 'blue'"
                [attr.aria-pressed]="tema.acento() === 'blue'"
                aria-label="Estilo Azul Clásico"
                title="Azul Clásico"
                (click)="tema.cambiarAcento('blue')"
              ></button>
              <button
                type="button"
                class="punto-acento acento-mono"
                [class.activo]="tema.acento() === 'mono'"
                [attr.aria-pressed]="tema.acento() === 'mono'"
                aria-label="Estilo Monocromo"
                title="Monocromo"
                (click)="tema.cambiarAcento('mono')"
              ></button>
            </div>
          </div>
          <div class="switch-tema" role="group" aria-label="Tema de la interfaz">
            <button
              type="button"
              class="opcion-tema"
              [class.activo]="!tema.oscuro()"
              [attr.aria-pressed]="!tema.oscuro()"
              (click)="tema.cambiar('claro')"
              (mouseenter)="mostrarAyuda($event, 'Claro')"
              (mouseleave)="ocultarAyudaDespues()"
              (focusin)="mostrarAyuda($event, 'Claro')"
              (focusout)="ocultarAyuda()"
            >
              <ion-icon name="sunny-outline" aria-hidden="true" />
              <span class="etiqueta-lateral">Claro</span>
            </button>
            <button
              type="button"
              class="opcion-tema"
              [class.activo]="tema.oscuro() && !tema.amoled()"
              [attr.aria-pressed]="tema.oscuro() && !tema.amoled()"
              (click)="tema.cambiar('oscuro')"
              (mouseenter)="mostrarAyuda($event, 'Oscuro')"
              (mouseleave)="ocultarAyudaDespues()"
              (focusin)="mostrarAyuda($event, 'Oscuro')"
              (focusout)="ocultarAyuda()"
            >
              <ion-icon name="moon-outline" aria-hidden="true" />
              <span class="etiqueta-lateral">Oscuro</span>
            </button>
            <button
              type="button"
              class="opcion-tema"
              [class.activo]="tema.amoled()"
              [attr.aria-pressed]="tema.amoled()"
              (click)="tema.cambiar('amoled')"
              (mouseenter)="mostrarAyuda($event, 'AMOLED')"
              (mouseleave)="ocultarAyudaDespues()"
              (focusin)="mostrarAyuda($event, 'AMOLED')"
              (focusout)="ocultarAyuda()"
            >
              <ion-icon name="contrast-outline" aria-hidden="true" />
              <span class="etiqueta-lateral">AMOLED</span>
            </button>
          </div>
          @if (puedeCerrarSesion()) {
            <div class="tarjeta-usuario-lateral">
              <a
                class="usuario-lateral-enlace"
                [routerLink]="base + '/ajustes'"
                [title]="usuarioNombre()"
              >
                <span class="usuario-avatar-lateral" aria-hidden="true">{{
                  inicialesUsuario()
                }}</span>
                <span class="usuario-meta-lateral">
                  <span class="usuario-nombre-lateral">{{ usuarioNombre() }}</span>
                  <span class="usuario-rol-lateral">{{ usuarioRol() }}</span>
                </span>
              </a>
              <nu-cerrar-sesion class="en-lateral" [compacto]="true" />
            </div>
          }
        </div>
        @if (ayudaLateral(); as ayuda) {
          <span
            class="ayuda-lateral"
            [style.top.px]="ayuda.y"
            aria-hidden="true"
            (mouseenter)="conservarAyuda()"
            (mouseleave)="ocultarAyudaDespues()"
            >{{ ayuda.texto }}</span
          >
        }
      </aside>
      <div
        #contenido
        id="contenido-nucleo"
        class="contenido"
        [class.menu-oculto]="!menuAbierto()"
        tabindex="-1"
      >
        <header class="cabecera" role="banner">
          <div class="identidad movil">
            <span class="monograma compacto" aria-hidden="true">
              <svg viewBox="0 0 32 32" focusable="false">
                <polygon
                  points="16,2.5 27.5,9.2 27.5,22.8 16,29.5 4.5,22.8 4.5,9.2"
                  fill="none"
                  stroke="currentColor"
                  stroke-opacity="0.34"
                  stroke-width="1.4"
                  stroke-linejoin="round"
                />
                <polygon
                  points="9.5,11 13.4,13.2 13.4,22.5 9.5,20.3"
                  fill="currentColor"
                  fill-opacity="0.68"
                />
                <polygon
                  points="22.5,21 18.6,18.8 18.6,9.5 22.5,11.7"
                  fill="currentColor"
                  fill-opacity="0.46"
                />
                <polygon points="9.5,11 13.6,8.8 22.5,21 18.4,23.2" fill="currentColor" />
              </svg>
            </span>
            <span class="marca">Núcleo</span>
            <span class="empresa">{{ empresa() }}</span>
          </div>
          <button
            type="button"
            class="boton-menu-escritorio"
            (click)="alternarMenu()"
            [attr.aria-expanded]="menuAbierto()"
            aria-controls="menu-lateral-nucleo"
            [attr.aria-label]="menuAbierto() ? 'Ocultar menú' : 'Mostrar menú'"
            [title]="menuAbierto() ? 'Ocultar menú' : 'Mostrar menú'"
          >
            <ion-icon name="menu-outline" aria-hidden="true" />
          </button>
          @if (migaja(); as m) {
            <nav class="migaja" aria-label="Ubicación en la aplicación">
              @if (m.subseccion) {
                <a [routerLink]="m.rutaSeccion" class="migaja-seccion">{{ m.seccion }}</a>
                <span class="migaja-separador" aria-hidden="true">/</span>
                <span class="migaja-actual" aria-current="page">{{ m.subseccion }}</span>
              } @else {
                <span class="migaja-actual" aria-current="page">{{ m.seccion }}</span>
              }
            </nav>
          }
          <div class="acciones-cabecera">
            <button
              type="button"
              class="boton-tema-movil"
              (click)="tema.alternar()"
              [attr.aria-label]="
                tema.amoled()
                  ? 'AMOLED: cambiar a modo claro'
                  : tema.oscuro()
                    ? 'Oscuro: cambiar a modo claro'
                    : 'Claro: cambiar a modo oscuro'
              "
            >
              <ion-icon
                [name]="
                  tema.amoled()
                    ? 'contrast-outline'
                    : tema.oscuro()
                      ? 'moon-outline'
                      : 'sunny-outline'
                "
                aria-hidden="true"
              />
              <span>{{ tema.amoled() ? 'AMOLED' : tema.oscuro() ? 'Oscuro' : 'Claro' }}</span>
            </button>
          </div>
        </header>
        @if (aviso) {
          <p class="demostracion">{{ aviso }}</p>
        }
        <nu-aviso-guardado />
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
        <div class="pagina"><ion-router-outlet [animated]="false" /></div>
        <ion-footer class="inferior">
          <nav aria-label="Navegación principal móvil">
            @for (destino of moviles(); track destino.ruta) {
              <a
                [routerLink]="base + '/' + destino.ruta"
                routerLinkActive="seleccionado"
                ariaCurrentWhenActive="page"
                [attr.aria-label]="destino.tituloCorto ? destino.titulo : null"
              >
                <span class="nav-icono-wrap">
                  <ion-icon [name]="destino.icono" aria-hidden="true" />
                  @if (destino.ruta === 'cobranza' && alertas.alertaCobranza()) {
                    <span class="alerta-dot-movil" aria-hidden="true"></span>
                    <span class="sr-only">, notas vencidas</span>
                  }
                </span>
                <span>{{ destino.tituloCorto ?? destino.titulo }}</span>
              </a>
            }
            @if (mostrarMas()) {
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
            }
          </nav>
        </ion-footer>
      </div>
    </ion-split-pane>
    <nu-guia-bienvenida />
  `,
  styleUrl: './layout.component.css',
})
export class LayoutComponent {
  readonly ayudaLateral = signal<{ texto: string; y: number } | null>(null);
  private esperaAyuda: ReturnType<typeof setTimeout> | undefined;
  private readonly destruir = inject(DestroyRef);
  readonly sync = inject(EstadoSyncService);
  readonly guia = inject(GuiaBienvenidaService);
  readonly alertas = inject(AlertasNavegacionService);
  readonly tema = inject(TemaService);
  private readonly push = inject(PushPreferenciasService);
  private readonly avisos = inject(AvisosService);
  private readonly acceso = inject(AccesoService);
  private readonly sw = inject(SwUpdate, { optional: true });
  private readonly red = inject(RedService);
  private readonly preparacionCobranza = inject(PreparacionCobranza);
  private readonly router = inject(Router);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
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
  readonly menuAbierto = signal(true);
  readonly puedeCerrarSesion = computed(() => Boolean(this.acceso.sesion() || this.acceso.local()));
  readonly pendientesSync = this.sync.pendientes;
  readonly enlaceContenido = computed(() => `${this.ruta().split('#')[0]}#contenido-nucleo`);
  readonly empresa = computed(
    () =>
      this.acceso.sesion()?.perfil.empresa.nombre_comercial ??
      (this.accesoLocal() ? 'Datos guardados' : ''),
  );
  readonly usuarioNombre = computed(
    () => this.acceso.sesion()?.perfil.usuario.nombre ?? (this.empresa() || 'Mi cuenta'),
  );
  readonly usuarioRol = computed(() => {
    const rol = this.acceso.sesion()?.perfil.membresia.rol;
    if (rol === 'dueno') return 'Dueño';
    if (rol === 'vendedor') return 'Vendedor';
    if (rol === 'caja_almacen') return 'Caja y almacén';
    if (rol === 'contador') return 'Contador';
    return this.accesoLocal() ? 'Modo local' : 'Usuario';
  });
  readonly inicialesUsuario = computed(() => {
    const [primera, segunda] = this.usuarioNombre().trim().split(/\s+/).filter(Boolean);
    if (primera && segunda) return `${primera.slice(0, 1)}${segunda.slice(0, 1)}`.toUpperCase();
    return (primera?.slice(0, 2) ?? 'NU').toUpperCase();
  });
  readonly migaja = computed(() => resolverMigaja(this.ruta(), this.base));
  readonly ventas = computed(() => seccionesVentas(this.acceso));
  readonly enVentas = computed(() => rutaDeVentas(this.ruta(), this.base));
  readonly ventasAbiertas = signal(false);
  readonly alternar = (abierto: boolean) => !abierto;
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
  private readonly navegacionMovil = computed(() => navegacionMovil(this.destinos()));
  readonly moviles = computed(() => this.navegacionMovil().visibles);
  readonly mostrarMas = computed(() => this.navegacionMovil().mas);
  readonly masActivo = computed(() => {
    const ruta = this.ruta().split(/[?#]/)[0];
    return (
      this.mostrarMas() &&
      [
        'mas',
        ...this.destinos()
          .filter((destino) => !this.moviles().some((movil) => movil.ruta === destino.ruta))
          .map((destino) => destino.ruta),
      ].some(
        (destino) =>
          ruta === `${this.base}/${destino}` || ruta?.startsWith(`${this.base}/${destino}/`),
      )
    );
  });

  constructor() {
    this.destruir.onDestroy(() => this.conservarAyuda());
    effect(() => this.ventasAbiertas.set(this.enVentas()));
    effect(() => {
      this.ruta();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => animarPaginaActiva(this.hostRef.nativeElement));
      }
    });
    effect(() => {
      if (this.acceso.sesion() || this.accesoLocal()) {
        this.guia.comprobarPrimerAcceso();
        if (!this.guia.visible() && this.acceso.sesion()) {
          void this.push.comprobarYActivarAutomatico(this.avisos);
        }
      }
    });
    if (this.sw?.isEnabled) {
      const puedePreparar = () =>
        this.red.enLinea() &&
        this.acceso.sesion() !== null &&
        this.acceso.permite({ permiso: 'cobranza.ver', capacidad: 'ventas', consulta: true });
      effect(() => {
        if (puedePreparar()) void this.preparacionCobranza.preparar(puedePreparar).catch(() => {});
      });
    }
  }

  alternarMenu(): void {
    this.ocultarAyuda();
    const abrir = !this.menuAbierto();
    this.menuAbierto.set(abrir);
    if (abrir) {
      queueMicrotask(() => {
        const items = this.hostRef.nativeElement.querySelectorAll('.nav-lateral ion-item');
        animarElementosCascada(items, { desplazamiento: 8, retraso: 0.025, duracion: 0.24 });
      });
    }
  }
  saltar(evento: Event, contenido: HTMLElement): void {
    evento.preventDefault();
    contenido.focus();
  }

  mostrarAyuda(evento: Event, texto: string): void {
    const compacto =
      window.matchMedia('(min-width: 768px) and (max-width: 1199px)').matches ||
      (window.matchMedia('(min-width: 1200px)').matches && !this.menuAbierto());
    if (!compacto) return;
    if (!(evento.currentTarget instanceof HTMLElement)) return;
    this.conservarAyuda();
    const rectangulo = evento.currentTarget.getBoundingClientRect();
    this.ayudaLateral.set({
      texto,
      y: Math.max(32, Math.min(window.innerHeight - 32, rectangulo.top + rectangulo.height / 2)),
    });
  }

  conservarAyuda(): void {
    clearTimeout(this.esperaAyuda);
    this.esperaAyuda = undefined;
  }

  ocultarAyuda(): void {
    this.conservarAyuda();
    this.ayudaLateral.set(null);
  }

  ocultarAyudaDespues(): void {
    this.conservarAyuda();
    this.esperaAyuda = setTimeout(() => this.ocultarAyuda(), 150);
  }
}
