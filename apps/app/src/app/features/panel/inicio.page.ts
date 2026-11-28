import { Component, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonSkeletonText } from '@ionic/angular';
import { AccesoService, type RequisitoAcceso } from '../../core/acceso.service.js';
import { BASE_NAVEGACION, DESTINOS } from '../../core/destinos.js';
import { EstadoSyncService } from '../../core/estado-sync.service.js';
import { MotionCascadaDirective, MotionEntradaDirective } from '../../shared/motion-ui.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { ModalDocumentoService } from '../ventas/modal-documento.service.js';
import { VentaRapidaModalComponent } from '../ventas/venta-rapida-modal.component.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';
import { ActividadInicioComponent } from './actividad-inicio.component.js';
import { BuscadorInicioComponent } from './buscador-inicio.component.js';
import { ResumenDiaInicioComponent } from './resumen-dia-inicio.component.js';
import { ResumenMesPanelComponent } from './resumen-mes-panel.component.js';
import { TareasInicioComponent } from './tareas-inicio.component.js';
import { TopProductosPanelComponent } from './top-productos-panel.component.js';
import { MetaVentasComponent } from './meta-ventas.component.js';
import { FavoritosInicioComponent } from './favoritos-inicio.component.js';

const CLAVE_PESTANA_INICIO = 'nu_inicio_pestana';

function leerPestanaGuardada(): 'jornada' | 'resumen' {
  try {
    if (typeof localStorage === 'undefined') return 'jornada';
    return localStorage.getItem(CLAVE_PESTANA_INICIO) === 'resumen' ? 'resumen' : 'jornada';
  } catch {
    return 'jornada';
  }
}

const SECCIONES: Readonly<Record<string, string>> = {
  clientes: 'Contactos, seguimiento e historial de cada cliente.',
  ventas: 'Cotizaciones, pedidos y notas de venta.',
  cobranza: 'Saldos pendientes, cobros y estados de cuenta.',
  productos: 'Catálogo, precios y datos de tus productos.',
  tareas: 'Pendientes y recordatorios de seguimiento.',
  oportunidades: TEXTOS_INTERFAZ.oportunidades.descripcionCorta,
};

const ACCIONES: readonly {
  titulo: string;
  ruta: string;
  acceso: RequisitoAcceso;
  icono: string;
  descripcion: string;
}[] = [
  {
    titulo: 'Nueva nota de venta',
    ruta: '/ventas/notas-venta/nueva',
    acceso: { permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true },
    icono: 'receipt-outline',
    descripcion: 'Registra una venta',
  },
  {
    titulo: TEXTOS_INTERFAZ.cobranza.registrar,
    ruta: '/cobranza/pagos/nuevo',
    acceso: { permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true },
    icono: 'wallet-outline',
    descripcion: 'Aplica un abono',
  },
  {
    titulo: 'Nueva cotización',
    ruta: '/ventas/cotizaciones/nueva',
    acceso: { permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true },
    icono: 'document-text-outline',
    descripcion: 'Prepara un presupuesto',
  },
  {
    titulo: 'Agregar cliente',
    ruta: '/clientes/nuevo',
    acceso: { permiso: 'clientes.editar', capacidad: 'crm', escritura: true },
    icono: 'person-add-outline',
    descripcion: 'Nuevo contacto o empresa',
  },
];

@Component({
  selector: 'nu-inicio',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonSkeletonText,
    MotionEntradaDirective,
    MotionCascadaDirective,
    ActividadInicioComponent,
    BuscadorInicioComponent,
    ResumenDiaInicioComponent,
    ResumenMesPanelComponent,
    TareasInicioComponent,
    TopProductosPanelComponent,
    VentaRapidaModalComponent,
    MetaVentasComponent,
    FavoritosInicioComponent,
  ],
  styleUrl: './inicio.css',
  template: `<ion-content>
    <main class="inicio">
      <header class="encabezado-inicio" nuMotionEntrada>
        <div class="identidad-negocio">
          <span class="ubicacion">{{ empresa() }}</span>
          <h1 class="titulo-inicio">Inicio</h1>
          <p class="fecha-jornada">{{ fechaJornada() }}</p>
        </div>

        <nav class="acciones-encabezado" aria-label="Accesos rápidos del encabezado">
          @if (puedePanel()) {
            <button
              id="inicio-panel"
              type="button"
              class="boton-acceso-encabezado primario"
              (click)="cambiarPestana(pestana() === 'resumen' ? 'jornada' : 'resumen')"
            >
              <ion-icon
                [name]="pestana() === 'resumen' ? 'home-outline' : 'stats-chart-outline'"
                aria-hidden="true"
              />
              <span>
                {{
                  pestana() === 'resumen'
                    ? 'Ver mi jornada'
                    : 'Ver ' + textos.panel.titulo.toLowerCase()
                }}
              </span>
            </button>
          }
          <a id="inicio-ajustes" [routerLink]="base + '/ajustes'" class="boton-acceso-encabezado">
            <ion-icon name="settings-outline" aria-hidden="true" />
            <span>Ajustes</span>
          </a>
        </nav>
        <svg class="fachada" viewBox="0 0 300 144" aria-hidden="true" focusable="false">
          <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <path d="M3 135h294M35 132V69h42m146-14h39v77M30 68h48m144-16h45v5h-45" opacity=".55" />
            <path d="M83 133V41h133v92M79 30h141v12H79zM88 26v-7h122v7" />
            <path class="relleno-toldo" d="M84 47h131l11 24H73z" />
            <path
              d="M84 47h131l11 24H73zM73 71v5q11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 11 11 22 0 10 10 21 0v-5M95 71l7-24m15 24 4-24m18 24 1-24m21 24-2-24m24 24-5-24m27 24-9-24"
            />
            <path
              d="M94 88h66v32H94zM127 88v32m-35 4h70m9 9V87h33v46m-27-40h21v23h-21zM175 122h4M77 134h145"
            />
            <path d="m104 108 11-12m-7 16 8-9m18 8 12-13" opacity=".55" />
            <path
              d="M48 132l-3-17h21l-3 17zm7-18V97m1 12q-14-3-12-14 12 0 12 14zm0-5q0-12 11-15 3 12-11 15zM235 131l5-32h17l5 32m-23-6h19m-15-18h10m-11 6h10"
            />
          </g>
        </svg>
      </header>

      @if (modo() === 'lectura') {
        <aside class="aviso" role="status">
          <ion-icon name="alert-circle-outline" aria-hidden="true" />
          <p>Tu cuenta está en modo consulta. Puedes revisar los datos guardados.</p>
        </aside>
      } @else if (modo() === 'exportacion') {
        <aside class="aviso" role="status">
          <ion-icon name="alert-circle-outline" aria-hidden="true" />
          <p>Tu cuenta permite exportar datos. Revisa el estado de la suscripción en Ajustes.</p>
        </aside>
      }

      @if (estado.sync.cola(); as cola) {
        @if (cola.errores > 0) {
          <a [routerLink]="base + '/sincronizacion'" class="aviso revision">
            <ion-icon name="alert-circle-outline" aria-hidden="true" />
            <span>Revisar cambios con error ({{ cola.errores }})</span>
          </a>
        }
      }

      @if (puedePanel()) {
        <div class="tabs-inicio-wrap">
          <div class="tabs-inicio" role="tablist" aria-label="Vistas de inicio">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="pestana() === 'jornada'"
              [attr.aria-pressed]="pestana() === 'jornada'"
              (click)="cambiarPestana('jornada')"
            >
              <ion-icon name="home-outline" aria-hidden="true" />
              <span>Mi jornada</span>
            </button>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="pestana() === 'resumen'"
              [attr.aria-pressed]="pestana() === 'resumen'"
              (click)="cambiarPestana('resumen')"
            >
              <ion-icon name="stats-chart-outline" aria-hidden="true" />
              <span>{{ textos.panel.titulo }} del mes</span>
            </button>
          </div>
        </div>
      }

      @if (pestana() === 'resumen' && puedePanel()) {
        <nu-resumen-mes-panel
          [activo]="visible() && pestana() === 'resumen'"
          [encabezadoCompacto]="true"
        />
      } @else {
        <nu-buscador-inicio />
        <nu-favoritos-inicio />
        <nu-resumen-dia-inicio />

        @if (acciones().length) {
          <section class="registro" aria-labelledby="inicio-registro">
            <div class="cabecera-bloque">
              <h2 id="inicio-registro">Acciones rápidas</h2>
              @if (
                acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true })
              ) {
                <ion-button size="small" (click)="ventaRapidaAbierta.set(true)">
                  <ion-icon slot="start" name="receipt-outline" aria-hidden="true" />
                  Venta rápida
                </ion-button>
              }
            </div>
            <div class="acciones" nuMotionCascada>
              @for (accion of acciones(); track accion.ruta; let primero = $first) {
                <div class="tarjeta-accion" [class.destacada]="primero">
                  <span class="accion-icono" aria-hidden="true">
                    <ion-icon [name]="accion.icono" />
                  </span>
                  <div class="accion-texto">
                    <a
                      [id]="'inicio-accion-' + $index"
                      [routerLink]="usaModal(accion.ruta) ? null : base + accion.ruta"
                      [attr.href]="usaModal(accion.ruta) ? '' : null"
                      class="accion-enlace"
                      (click)="abrirAccion($event, accion.ruta)"
                      >{{ accion.titulo }}</a
                    >
                    <span class="accion-descripcion">{{ accion.descripcion }}</span>
                  </div>
                </div>
              }
            </div>
            <p class="atajos-barra" aria-hidden="true">
              Atajos: <kbd>/</kbd> Buscar · <kbd>Alt+V</kbd> Venta rápida
              @if (puedePanel()) {
                · <kbd>Alt+R</kbd> Cambiar vista
              }
            </p>
          </section>
        }

        <div class="cuerpo">
          <div class="columna-principal">
            <section class="area-trabajo" aria-labelledby="inicio-trabajo">
              <div class="cabecera-bloque">
                <h2 id="inicio-trabajo">Áreas de trabajo</h2>
              </div>

              <div class="rejilla-modulos" aria-label="Secciones disponibles">
                @for (destino of secciones(); track destino.ruta) {
                  <a
                    [id]="'inicio-seccion-' + destino.ruta"
                    [routerLink]="base + '/' + destino.ruta"
                    class="tarjeta-modulo"
                  >
                    <div class="tarjeta-modulo-icono">
                      <ion-icon [name]="destino.icono" aria-hidden="true" />
                    </div>
                    <div class="tarjeta-modulo-cuerpo">
                      <div class="tarjeta-modulo-fila">
                        <h3>{{ destino.titulo }}</h3>
                        <ion-icon
                          name="chevron-forward-outline"
                          class="flecha-modulo"
                          aria-hidden="true"
                        />
                      </div>
                      <p>{{ descripciones[destino.ruta] }}</p>
                    </div>
                  </a>
                }
              </div>

              @if (!secciones().length) {
                <p class="ayuda">
                  No hay secciones de consulta disponibles. Revisa tu cuenta en Ajustes.
                </p>
              }
            </section>
            <nu-actividad-inicio />
            <nu-top-productos-panel />
          </div>

          <aside class="barra-lateral">
            <nu-tareas-inicio />
            <nu-meta-ventas />
            <section class="tarjeta-lateral estado" aria-labelledby="inicio-cambios">
              <div class="cabecera-tarjeta">
                <div class="titulo-con-icono">
                  <ion-icon name="sync-outline" class="icono-titulo-tarjeta" aria-hidden="true" />
                  <h2 id="inicio-cambios">{{ textos.sincronizacion.titulo }}</h2>
                </div>
                @if (estado.etiquetaGuardado(); as etiqueta) {
                  <span
                    class="insignia-estado"
                    [class.insignia-exito]="estado.estadoGuardado() === 'al-dia'"
                    [class.insignia-peligro]="estado.estadoGuardado() === 'atencion'"
                    [class.insignia-advertencia]="
                      estado.estadoGuardado() !== 'al-dia' && estado.estadoGuardado() !== 'atencion'
                    "
                  >
                    <ion-icon
                      [name]="
                        estado.estadoGuardado() === 'atencion'
                          ? 'alert-circle-outline'
                          : estado.estadoGuardado() === 'al-dia'
                            ? 'checkmark-circle-outline'
                            : 'sync-outline'
                      "
                      aria-hidden="true"
                    />
                    {{ etiqueta }}
                  </span>
                }
              </div>

              <p class="ayuda">{{ estado.mensaje() }}</p>

              @if (estado.sync.cola(); as cola) {
                <dl class="metricas-sync">
                  <div class="caja-metrica">
                    <dt>Por enviar</dt>
                    <dd>{{ cola.pendientes + cola.enviando }}</dd>
                  </div>
                  <div class="caja-metrica">
                    <dt>Por revisar</dt>
                    <dd [class.atencion]="cola.errores > 0">{{ cola.errores }}</dd>
                  </div>
                </dl>
              } @else {
                <ion-skeleton-text
                  [animated]="false"
                  aria-label="Leyendo cambios del dispositivo"
                  class="esqueleto-sync"
                />
              }

              <div class="pie-tarjeta-sync">
                <ion-button
                  id="inicio-sincronizar"
                  fill="outline"
                  [disabled]="!estado.puedeSincronizar()"
                  (click)="estado.sync.sincronizarAhora()"
                  class="boton-sincronizar"
                >
                  <ion-icon slot="start" name="sync-outline" aria-hidden="true" />
                  {{
                    estado.estadoGuardado() === 'atencion'
                      ? textos.sincronizacion.reintentar
                      : 'Sincronizar ahora'
                  }}
                </ion-button>
                <a
                  id="inicio-revisar"
                  [routerLink]="base + '/sincronizacion'"
                  class="enlace-lateral"
                >
                  <span>{{ textos.sincronizacion.consultar }}</span>
                  <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                </a>
              </div>
            </section>

            <section class="tarjeta-lateral cuenta" aria-labelledby="inicio-cuenta">
              <div class="cabecera-tarjeta">
                <div class="titulo-con-icono">
                  <ion-icon
                    name="shield-checkmark-outline"
                    class="icono-titulo-tarjeta"
                    aria-hidden="true"
                  />
                  <h2 id="inicio-cuenta">Cuenta del negocio</h2>
                </div>
              </div>

              @if (acceso.sesion(); as sesion) {
                <div class="info-cuenta-negocio">
                  <div class="fila-cuenta">
                    <span class="etiqueta-cuenta">Suscripción</span>
                    <p class="plan">{{ formatoPlan(sesion.suscripcion.plan.nombre) }}</p>
                  </div>
                  <div class="fila-cuenta">
                    <span class="etiqueta-cuenta">Rol asignado</span>
                    <div class="etiqueta-rol">
                      <ion-icon name="people-outline" aria-hidden="true" />
                      <span>{{ roles[sesion.perfil.membresia.rol] }}</span>
                    </div>
                  </div>
                </div>
              } @else {
                <p class="ayuda">Consulta de datos guardados en este dispositivo.</p>
              }

              <div class="pie-tarjeta-cuenta">
                @if (acceso.permite({ permiso: 'plan.administrar' })) {
                  <a id="inicio-plan" [routerLink]="base + '/ajustes/plan'" class="enlace-lateral">
                    <span>Plan y uso</span>
                    <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                  </a>
                } @else {
                  <a
                    id="inicio-preferencias"
                    [routerLink]="base + '/ajustes'"
                    class="enlace-lateral"
                  >
                    <span>Ver cuenta y preferencias</span>
                    <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                  </a>
                }
              </div>
            </section>
          </aside>
        </div>
      }
      <nu-venta-rapida-modal
        [abierto]="ventaRapidaAbierta()"
        (cerrada)="ventaRapidaAbierta.set(false)"
      />
    </main>
  </ion-content>`,
})
export class InicioPage {
  readonly textos = TEXTOS_INTERFAZ;
  readonly acceso = inject(AccesoService);
  readonly estado = inject(EstadoSyncService);
  readonly base = inject(BASE_NAVEGACION);
  readonly buscador = viewChild(BuscadorInicioComponent);
  readonly ventaRapidaAbierta = signal(false);
  readonly pestana = signal<'jornada' | 'resumen'>(leerPestanaGuardada());
  readonly visible = signal(true);
  readonly puedePanel = computed(() =>
    this.acceso.permite({ permiso: 'panel.ver', capacidad: 'panel', consulta: true }),
  );
  private readonly modales = inject(ModalFormularioService, { optional: true });
  private readonly modalDoc = inject(ModalDocumentoService, { optional: true });
  readonly descripciones = SECCIONES;
  readonly roles = {
    dueno: 'Dueño o dueña',
    vendedor: 'Vendedor',
    caja_almacen: 'Caja o almacén',
    contador: 'Contador',
  };
  readonly empresa = computed(
    () => this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'Tu negocio',
  );
  private readonly hoy = signal(new Date());
  readonly fechaJornada = computed(() =>
    new Intl.DateTimeFormat('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: this.acceso.sesion()?.perfil.empresa.zona_horaria,
    }).format(this.hoy()),
  );
  ionViewWillEnter() {
    this.visible.set(true);
    this.hoy.set(new Date());
  }
  ionViewWillLeave() {
    this.visible.set(false);
  }
  readonly modo = computed(
    () => this.acceso.sesion()?.suscripcion.modo ?? this.acceso.local()?.modo,
  );
  readonly acciones = computed(() => ACCIONES.filter((a) => this.acceso.permite(a.acceso)));
  readonly secciones = computed(() =>
    DESTINOS.filter((d) => SECCIONES[d.ruta] && this.acceso.permite(d.acceso)),
  );
  formatoPlan(nombre: string): string {
    return nombre.toLowerCase().startsWith('plan') ? nombre : `Plan ${nombre}`;
  }
  cambiarPestana(valor: 'jornada' | 'resumen'): void {
    this.pestana.set(valor);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(CLAVE_PESTANA_INICIO, valor);
    } catch {
      // Sin almacenamiento persistente disponible.
    }
  }
  @HostListener('window:keydown', ['$event'])
  manejarAtajos(evento: KeyboardEvent): void {
    if (!this.visible()) return;
    const destino = evento.target as HTMLElement | null;
    const enCampo =
      !!destino &&
      (destino.tagName === 'INPUT' ||
        destino.tagName === 'TEXTAREA' ||
        destino.tagName === 'SELECT' ||
        destino.tagName === 'ION-INPUT' ||
        destino.isContentEditable);
    if (evento.key === '/' && !enCampo && !evento.ctrlKey && !evento.metaKey && !evento.altKey) {
      evento.preventDefault();
      this.buscador()?.enfocar();
      return;
    }
    if (evento.altKey && !evento.ctrlKey && !evento.metaKey) {
      const tecla = evento.key.toLowerCase();
      if (
        tecla === 'v' &&
        this.acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true })
      ) {
        evento.preventDefault();
        this.ventaRapidaAbierta.set(true);
      } else if (tecla === 'r' && this.puedePanel()) {
        evento.preventDefault();
        this.cambiarPestana(this.pestana() === 'resumen' ? 'jornada' : 'resumen');
      }
    }
  }
  usaModal(ruta: string): boolean {
    return (
      (ruta === '/clientes/nuevo' && Boolean(this.modales)) ||
      (ruta === '/cobranza/pagos/nuevo' && Boolean(this.modales)) ||
      (ruta === '/ventas/notas-venta/nueva' && Boolean(this.modalDoc)) ||
      (ruta === '/ventas/cotizaciones/nueva' && Boolean(this.modalDoc))
    );
  }
  abrirAccion(evento: Event, ruta: string) {
    if (ruta === '/clientes/nuevo' && this.modales) {
      evento.preventDefault();
      void this.modales.abrirCliente();
    } else if (ruta === '/cobranza/pagos/nuevo' && this.modales) {
      evento.preventDefault();
      void this.modales.abrirPago();
    } else if (ruta === '/ventas/notas-venta/nueva' && this.modalDoc) {
      evento.preventDefault();
      void this.modalDoc.abrir('nota');
    } else if (ruta === '/ventas/cotizaciones/nueva' && this.modalDoc) {
      evento.preventDefault();
      void this.modalDoc.abrir('cotizacion');
    }
  }
}
