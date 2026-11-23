import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonSkeletonText } from '@ionic/angular';
import { AccesoService, type RequisitoAcceso } from '../../core/acceso.service.js';
import { BASE_NAVEGACION, DESTINOS } from '../../core/destinos.js';
import { EstadoSyncService } from '../../core/estado-sync.service.js';
import { TEXTOS_INTERFAZ } from '../../core/textos-interfaz.js';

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
    descripcion: 'Cobro y salida de mercancía',
  },
  {
    titulo: TEXTOS_INTERFAZ.cobranza.registrar,
    ruta: '/cobranza/pagos/nuevo',
    acceso: { permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true },
    icono: 'wallet-outline',
    descripcion: 'Abono y saldo de cliente',
  },
  {
    titulo: 'Nueva cotización',
    ruta: '/ventas/cotizaciones/nueva',
    acceso: { permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true },
    icono: 'document-text-outline',
    descripcion: 'Propuesta comercial formal',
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
  imports: [RouterLink, IonButton, IonContent, IonIcon, IonSkeletonText],
  styleUrl: './inicio.css',
  template: `<ion-content>
    <main class="inicio">
      <header class="encabezado-inicio">
        <div class="identidad-negocio">
          <span class="distintivo-empresa">
            <ion-icon name="business-outline" aria-hidden="true" />
            <span class="negocio">{{ empresa() }}</span>
          </span>
          <h1 class="titulo-inicio">Inicio</h1>
          <p class="subtitulo-inicio">Operaciones comerciales y control diario de tu negocio</p>
        </div>

        <nav class="acciones-encabezado" aria-label="Accesos rápidos del encabezado">
          @if (acceso.permite({ permiso: 'panel.ver', capacidad: 'panel', consulta: true })) {
            <a
              id="inicio-panel"
              [routerLink]="base + '/panel'"
              class="boton-acceso-encabezado primario"
            >
              <ion-icon name="stats-chart-outline" aria-hidden="true" />
              <span>Ver {{ textos.panel.titulo.toLowerCase() }}</span>
            </a>
          }
          <a id="inicio-ajustes" [routerLink]="base + '/ajustes'" class="boton-acceso-encabezado">
            <ion-icon name="settings-outline" aria-hidden="true" />
            <span>Ajustes</span>
          </a>
        </nav>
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

      @if (acciones().length) {
        <section class="registro" aria-labelledby="inicio-registro">
          <div class="cabecera-bloque">
            <h2 id="inicio-registro">Registrar</h2>
            <span class="etiqueta-bloque">Captura rápida</span>
          </div>
          <div class="acciones">
            @for (accion of acciones(); track accion.ruta; let primero = $first) {
              <div class="tarjeta-accion" [class.destacada]="primero">
                <span class="accion-icono" aria-hidden="true">
                  <ion-icon [name]="accion.icono" />
                </span>
                <div class="accion-texto">
                  <a
                    [id]="'inicio-accion-' + $index"
                    [routerLink]="base + accion.ruta"
                    class="accion-enlace"
                    >{{ accion.titulo }}</a
                  >
                  <span class="accion-descripcion">{{ accion.descripcion }}</span>
                </div>
              </div>
            }
          </div>
        </section>
      }

      <div class="cuerpo">
        <section class="area-trabajo" aria-labelledby="inicio-trabajo">
          <div class="cabecera-bloque">
            <h2 id="inicio-trabajo">Tu trabajo</h2>
            <span class="etiqueta-bloque">Módulos disponibles</span>
          </div>

          <div class="rejilla-modulos" role="list" aria-label="Secciones disponibles">
            @for (destino of secciones(); track destino.ruta) {
              <a
                [id]="'inicio-seccion-' + destino.ruta"
                [routerLink]="base + '/' + destino.ruta"
                class="tarjeta-modulo"
                role="listitem"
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

        <aside class="barra-lateral">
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
              <a id="inicio-revisar" [routerLink]="base + '/sincronizacion'" class="enlace-lateral">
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
              @if (acceso.sesion()) {
                <span class="insignia-estado insignia-exito">
                  <ion-icon name="checkmark-circle-outline" aria-hidden="true" />
                  Activa
                </span>
              }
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
                <a id="inicio-preferencias" [routerLink]="base + '/ajustes'" class="enlace-lateral">
                  <span>Ver cuenta y preferencias</span>
                  <ion-icon name="chevron-forward-outline" aria-hidden="true" />
                </a>
              }
            </div>
          </section>
        </aside>
      </div>
    </main>
  </ion-content>`,
})
export class InicioPage {
  readonly textos = TEXTOS_INTERFAZ;
  readonly acceso = inject(AccesoService);
  readonly estado = inject(EstadoSyncService);
  readonly base = inject(BASE_NAVEGACION);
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
}
