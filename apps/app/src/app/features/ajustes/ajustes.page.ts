import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonToggle,
  NavController,
} from '@ionic/angular';
import type { AuthEmpresasRespuesta, Permiso } from 'shared';
import { TemaService } from '../../core/tema.service.js';
import { AccesoService } from '../../core/acceso.service.js';
import { normalizarErrorApi } from '../../core/api-error.js';
import { APP_CONSTRUIDO_EN, APP_REVISION, APP_VERSION } from '../../core/api-context.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { PreferenciasService } from '../../core/preferencias.service.js';
import { UsoDatosService } from '../../core/uso-datos.service.js';
import { GuiaBienvenidaService } from '../../core/guia-bienvenida.service.js';
import { AvatarInicialesComponent } from '../../shared/avatar-iniciales.component.js';
import { CerrarSesionComponent } from '../../shared/cerrar-sesion.component.js';
import { MotionCascadaDirective } from '../../shared/motion-ui.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';

const NOMBRES_PERMISOS = {
  'clientes.ver': 'Consultar clientes',
  'clientes.editar': 'Crear y editar clientes',
  'importar.ejecutar': 'Importar datos',
  'datos.exportar': 'Exportar datos',
  'crm.oportunidades': 'Administrar oportunidades',
  'crm.tareas': 'Administrar tareas de seguimiento',
  'ventas.ver': 'Consultar documentos de venta',
  'ventas.cotizar': 'Crear cotizaciones y pedidos',
  'ventas.emitir': 'Emitir notas de venta',
  'cobranza.cobrar': 'Registrar y aplicar pagos',
  'cobranza.ver': 'Consultar cobros y saldos',
  'ventas.cancelar': 'Cancelar documentos de venta',
  'cobranza.cancelar': 'Cancelar pagos',
  'costos.ver': 'Consultar costos',
  'inventario.ver': 'Consultar existencias y movimientos',
  'inventario.mover': 'Registrar entradas, salidas y ajustes',
  'panel.ver': 'Consultar indicadores',
  'usuarios.administrar': 'Administrar equipo e invitaciones',
  'plan.administrar': 'Consultar el plan y su uso',
  'privacidad.administrar': 'Administrar privacidad del negocio',
  'bitacora.ver': 'Consultar bitácora',
} as const satisfies Record<Permiso, string>;

@Component({
  selector: 'nu-ajustes',
  standalone: true,
  imports: [
    DatePipe,
    IonButton,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonToggle,
    RouterLink,
    AvatarInicialesComponent,
    CerrarSesionComponent,
    MotionCascadaDirective,
  ],
  template: `
    <ion-content>
      <div class="ajustes ajustes-generales" nuMotionCascada nuMotionSelector="section">
        <h1 class="m-0 text-3xl leading-tight text-nu-text">Ajustes</h1>
        @if (cambiandoNegocio() && !acceso.sesion()) {
          <p class="ayuda" role="status">Cambiando de negocio…</p>
        }
        @if (acceso.sesion()?.perfil; as perfil) {
          <section class="perfil-cuenta" aria-labelledby="perfil-titulo">
            <div class="perfil-cabecera">
              <h2 id="perfil-titulo">Tu cuenta</h2>
              <span class="perfil-rol">
                <ion-icon name="shield-checkmark-outline" aria-hidden="true" />
                {{ roles[perfil.membresia.rol] }}
              </span>
            </div>
            <div class="perfil-cuerpo">
              <div class="perfil-identidad">
                <nu-avatar-iniciales
                  class="perfil-avatar"
                  [nombre]="perfil.usuario.nombre"
                  [foto]="perfil.usuario.foto_google_url"
                />
                <div class="perfil-datos">
                  <p class="perfil-nombre">{{ perfil.usuario.nombre }}</p>
                  <p class="perfil-correo">
                    <ion-icon name="mail-outline" aria-hidden="true" />
                    <span>{{ perfil.usuario.correo }}</span>
                  </p>
                </div>
              </div>
              <a
                class="perfil-negocio"
                routerLink="/ajustes/negocio"
                aria-label="Datos y logo del negocio"
              >
                <span class="perfil-negocio-icono" aria-hidden="true">
                  <ion-icon name="business-outline" />
                </span>
                <div class="perfil-negocio-texto">
                  <span class="perfil-etiqueta">Negocio activo</span>
                  <strong class="perfil-negocio-nombre">{{
                    perfil.empresa.nombre_comercial
                  }}</strong>
                  <span class="perfil-negocio-enlace">Datos y logo del negocio</span>
                </div>
                <ion-icon
                  class="perfil-negocio-flecha"
                  name="chevron-forward-outline"
                  aria-hidden="true"
                />
              </a>
            </div>
            <div class="perfil-selector">
              <ion-button
                fill="outline"
                [disabled]="!red.enLinea() || cambiandoNegocio() || cargandoNegocios()"
                [attr.aria-expanded]="selectorAbierto()"
                (click)="alternarNegocios()"
                >Cambiar de negocio</ion-button
              >
              @if (selectorAbierto()) {
                @if (negocios().length) {
                  <ion-list lines="full" aria-label="Negocios disponibles">
                    @for (negocio of negocios(); track negocio.membresia_id) {
                      @let actual = negocio.membresia_id === perfil.membresia.id;
                      <ion-item
                        [button]="!actual"
                        [detail]="!actual"
                        [disabled]="cambiandoNegocio() && !actual"
                        (click)="cambiarNegocio(negocio.membresia_id)"
                      >
                        <ion-label class="ion-text-wrap">
                          {{ negocio.empresa.nombre_comercial }}
                          <p>{{ roles[negocio.rol] }}{{ actual ? ' · Negocio activo' : '' }}</p>
                        </ion-label>
                      </ion-item>
                    }
                  </ion-list>
                }
                @if (errorNegocio()) {
                  <p class="ayuda" role="alert">{{ errorNegocio() }}</p>
                }
                @if (cambiandoNegocio() || cargandoNegocios()) {
                  <p class="ayuda" role="status">
                    {{ cambiandoNegocio() ? 'Cambiando de negocio…' : 'Cargando negocios…' }}
                  </p>
                } @else if (errorLista()) {
                  <ion-button fill="clear" (click)="cargarNegocios()"
                    >Volver a consultar</ion-button
                  >
                } @else if (siguienteNegocio()) {
                  <ion-button fill="clear" (click)="cargarNegocios()">Ver más negocios</ion-button>
                }
              }
            </div>
            <details class="perfil-permisos">
              <summary>Permisos del negocio</summary>
              <p class="ayuda">
                Estas son tus funciones asignadas. Su disponibilidad también depende del plan y su
                vigencia.
              </p>
              @if (perfil.permisos.length) {
                <ul role="list" aria-label="Permisos asignados">
                  @for (permiso of perfil.permisos; track permiso.clave) {
                    <li>
                      <span>{{ nombresPermisos[permiso.clave] }}</span>
                      <span class="permiso-alcance">
                        {{
                          permiso.alcance === 'propios' ? 'Solo tus registros' : 'Todo el negocio'
                        }}
                      </span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="ayuda">Tu membresía no tiene permisos asignados.</p>
              }
            </details>
          </section>
        }
        @if (acceso.local()) {
          <section aria-labelledby="cuenta-local-titulo">
            <h2 id="cuenta-local-titulo">Acceso sin conexión</h2>
            <p class="ayuda">
              Conéctate para comprobar tu cuenta. Puedes consultar los datos guardados.
            </p>
          </section>
        }
        @if (acceso.permite({ permiso: 'plan.administrar' })) {
          <section aria-labelledby="administracion-titulo">
            <h2 id="administracion-titulo">Administración del negocio</h2>
            <ion-list lines="full">
              <ion-item routerLink="/ajustes/plan" [detail]="true">Plan y uso</ion-item>
              @if (
                acceso.permite({ permiso: 'plan.administrar', capacidad: 'ventas', consulta: true })
              ) {
                <ion-item routerLink="/ajustes/cobranza" [detail]="true"
                  >Recordatorios de cobro</ion-item
                >
              }
              @if (acceso.permite({ permiso: 'usuarios.administrar', consulta: true })) {
                <ion-item routerLink="/ajustes/equipo" [detail]="true"
                  >Equipo e invitaciones</ion-item
                >
              }
            </ion-list>
          </section>
        }
        @if (acceso.permite({ permiso: 'privacidad.administrar', consulta: true })) {
          <section aria-labelledby="privacidad-negocio-titulo">
            <h2 id="privacidad-negocio-titulo">Privacidad del negocio</h2>
            <ion-list lines="full"
              ><ion-item routerLink="/ajustes/aviso-negocio" [detail]="true"
                >Aviso del negocio</ion-item
              ><ion-item routerLink="/ajustes/solicitudes-datos" [detail]="true"
                >Solicitudes de datos</ion-item
              ><ion-item routerLink="/ajustes/incidentes" [detail]="true"
                >Incidentes de seguridad</ion-item
              ></ion-list
            >
          </section>
        }
        @if (acceso.permite({ permiso: 'bitacora.ver', consulta: true })) {
          <section aria-labelledby="bitacora-titulo">
            <h2 id="bitacora-titulo">Registro del negocio</h2>
            <ion-list lines="full"
              ><ion-item routerLink="/ajustes/bitacora" [detail]="true">{{
                textos.bitacora.titulo
              }}</ion-item></ion-list
            >
          </section>
        }
        <section aria-labelledby="avisos-dispositivo-titulo">
          <h2 id="avisos-dispositivo-titulo">Avisos personales</h2>
          <ion-list lines="full"
            ><ion-item routerLink="/ajustes/avisos" [detail]="true"
              >Avisos del dispositivo</ion-item
            ></ion-list
          >
        </section>
        <section aria-labelledby="ayuda-titulo">
          <h2 id="ayuda-titulo">Ayuda</h2>
          <ion-list lines="full">
            <ion-item button [detail]="true" (click)="guia.abrir()" id="ajustes-guia-bienvenida">
              Guía de bienvenida
            </ion-item>
            <ion-item>
              <ion-label class="ion-text-wrap">
                Versión de la app <span class="nu-cifra">{{ versionApp }}</span>
                <p>Revisión {{ revisionApp }}</p>
                @if (appConstruidaEn) {
                  <p>
                    Compilación {{ appConstruidaEn | date: 'd MMM y, HH:mm:ss' : 'UTC' }}&nbsp;UTC
                  </p>
                }
              </ion-label>
            </ion-item>
          </ion-list>
        </section>
        <section class="mt-6" aria-labelledby="tema-titulo">
          <h2 id="tema-titulo" class="mt-0 mb-4">Tema</h2>
          <ion-radio-group
            aria-labelledby="tema-titulo"
            [value]="tema.preferencia()"
            (ionChange)="tema.cambiar($event.detail.value)"
          >
            <ion-list lines="full">
              <ion-item
                ><ion-radio value="sistema" justify="space-between">Sistema</ion-radio></ion-item
              >
              <ion-item
                ><ion-radio value="claro" justify="space-between">Claro</ion-radio></ion-item
              >
              <ion-item
                ><ion-radio value="oscuro" justify="space-between">Oscuro</ion-radio></ion-item
              >
              <ion-item
                ><ion-radio value="amoled" justify="space-between">AMOLED</ion-radio></ion-item
              >
            </ion-list>
          </ion-radio-group>
          <p class="mt-3 mb-0 text-sm text-nu-text-muted">Sistema usa el tema de tu dispositivo.</p>
          <ion-list lines="full" class="mt-4">
            <ion-item routerLink="/ajustes/tema" [detail]="true">
              <ion-icon slot="start" name="color-palette-outline" aria-hidden="true" />
              <ion-label class="ion-text-wrap">
                Personalizar interfaz One UI
                <p>Acento, redondeo de esquinas, vidrio y animaciones</p>
              </ion-label>
            </ion-item>
          </ion-list>
          @if (tema.aviso()) {
            <p class="mt-3 mb-0 text-sm text-nu-warning" role="status">{{ tema.aviso() }}</p>
          }
        </section>
        <section aria-labelledby="texto-titulo">
          <h2 id="texto-titulo">Tamaño de texto</h2>
          <ion-radio-group
            aria-labelledby="texto-titulo"
            [value]="preferencias.texto()"
            (ionChange)="preferencias.cambiarTexto($event.detail.value)"
          >
            <ion-list lines="full">
              <ion-item
                ><ion-radio value="normal" justify="space-between">Normal</ion-radio></ion-item
              >
              <ion-item
                ><ion-radio value="grande" justify="space-between">Grande</ion-radio></ion-item
              >
            </ion-list>
          </ion-radio-group>
          <p class="ayuda">Grande aumenta el texto un 15 % en toda la app.</p>
        </section>
        <section aria-labelledby="datos-titulo">
          <h2 id="datos-titulo">Datos del dispositivo</h2>
          <ion-list lines="full"
            ><ion-item>
              <ion-toggle
                justify="space-between"
                [checked]="preferencias.ahorroDatos()"
                (ionChange)="preferencias.cambiarAhorro($event.detail.checked)"
                aria-describedby="ahorro-ayuda"
                >Modo ahorro de datos</ion-toggle
              >
            </ion-item></ion-list
          >
          <p class="ayuda" id="ahorro-ayuda">
            Las descargas automáticas de fotos y archivos esperan Wi-Fi o cable. Si no se puede
            detectar la conexión, también esperan.
          </p>
          @if (preferencias.aviso()) {
            <p class="aviso" role="status">{{ preferencias.aviso() }}</p>
          }
          <dl class="consumo">
            <div>
              <dt>Datos registrados · {{ mes() }}</dt>
              <dd class="nu-cifra">{{ megabytes() }} MB</dd>
            </div>
          </dl>
          <p class="ayuda">
            Registro aproximado de descargas y cambios enviados al sincronizar. Puede excluir
            tráfico que el dispositivo no permite medir. Se reinicia cada mes y al borrar los datos
            del navegador.
          </p>
          @if (!uso.disponible()) {
            <p class="aviso" role="status">
              Este navegador no permite medir las descargas automáticamente.
            </p>
          }
          @if (uso.aviso()) {
            <p class="aviso" role="status">{{ uso.aviso() }}</p>
          }
        </section>
        <section aria-labelledby="privacidad-titulo">
          <h2 id="privacidad-titulo">Privacidad y términos</h2>
          <ion-list lines="full">
            <ion-item routerLink="/ajustes/privacidad" [detail]="true"
              >Aviso de privacidad</ion-item
            >
            <ion-item routerLink="/ajustes/terminos" [detail]="true">Términos y encargo</ion-item>
          </ion-list>
        </section>
        <nu-cerrar-sesion />
      </div>
    </ion-content>
  `,
  styleUrl: './ajustes.css',
})
export class AjustesPage {
  private readonly sesion = inject(SessionService);
  private readonly nav = inject(NavController);
  readonly red = inject(RedService);
  readonly textos = TEXTOS_INTERFAZ;
  readonly nombresPermisos = NOMBRES_PERMISOS;
  readonly tema = inject(TemaService);
  readonly acceso = inject(AccesoService);
  readonly preferencias = inject(PreferenciasService);
  readonly uso = inject(UsoDatosService);
  readonly guia = inject(GuiaBienvenidaService);
  readonly versionApp = inject(APP_VERSION);
  readonly revisionApp =
    APP_REVISION === 'sin-revision' ? 'sin identificar' : APP_REVISION.slice(0, 12);
  readonly appConstruidaEn = APP_CONSTRUIDO_EN;
  readonly selectorAbierto = signal(false);
  readonly negocios = signal<AuthEmpresasRespuesta['datos']>([]);
  readonly siguienteNegocio = signal<string | null>(null);
  readonly cargandoNegocios = signal(false);
  readonly cambiandoNegocio = signal(false);
  readonly errorNegocio = signal('');
  readonly errorLista = signal(false);
  readonly roles = {
    dueno: 'Dueño o dueña',
    vendedor: 'Vendedor',
    caja_almacen: 'Caja o almacén',
    contador: 'Contador',
  };
  readonly megabytes = computed(() =>
    new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(
      this.uso.uso().bytes / 1_000_000,
    ),
  );
  readonly mes = computed(() => {
    const [anio, mes] = this.uso.uso().mes.split('-').map(Number);
    return new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric' }).format(
      new Date(anio ?? 0, (mes ?? 1) - 1),
    );
  });

  alternarNegocios(): void {
    const abierto = !this.selectorAbierto();
    this.selectorAbierto.set(abierto);
    if (abierto) {
      this.negocios.set([]);
      this.siguienteNegocio.set(null);
      void this.cargarNegocios();
    }
  }

  async cargarNegocios(): Promise<void> {
    if (this.cargandoNegocios()) return;
    const contexto = this.sesion.contextoActual();
    this.cargandoNegocios.set(true);
    this.errorNegocio.set('');
    this.errorLista.set(false);
    try {
      const pagina = await this.sesion.empresas(this.siguienteNegocio() ?? undefined);
      if (contexto !== this.sesion.contextoActual() || !this.selectorAbierto()) return;
      this.negocios.update((negocios) => [...negocios, ...pagina.datos]);
      this.siguienteNegocio.set(pagina.siguiente_cursor);
    } catch (error) {
      this.errorLista.set(true);
      this.errorNegocio.set((await normalizarErrorApi(error)).message);
    } finally {
      this.cargandoNegocios.set(false);
    }
  }

  async cambiarNegocio(membresiaId: string): Promise<void> {
    if (
      this.cambiandoNegocio() ||
      !this.red.enLinea() ||
      membresiaId === this.acceso.sesion()?.perfil.membresia.id
    )
      return;
    this.cambiandoNegocio.set(true);
    this.errorNegocio.set('');
    try {
      await this.sesion.cambiarEmpresa(membresiaId);
      this.selectorAbierto.set(false);
      await this.nav.navigateRoot('/inicio', { replaceUrl: true });
    } catch (error) {
      const fallo = await normalizarErrorApi(error);
      if (!this.acceso.sesion()) {
        await this.nav.navigateRoot('/acceso', { replaceUrl: true });
      } else {
        this.errorNegocio.set(fallo.message);
      }
    } finally {
      this.cambiandoNegocio.set(false);
    }
  }
}
