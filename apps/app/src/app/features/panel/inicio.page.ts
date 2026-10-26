import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSkeletonText,
} from '@ionic/angular';
import { AccesoService, type RequisitoAcceso } from '../../core/acceso.service.js';
import { BASE_NAVEGACION, DESTINOS } from '../../core/destinos.js';
import { EstadoSyncService } from '../../core/estado-sync.service.js';

const SECCIONES: Readonly<Record<string, string>> = {
  clientes: 'Contactos, seguimiento e historial de cada cliente.',
  ventas: 'Cotizaciones, pedidos y notas de venta.',
  cobranza: 'Saldos pendientes, pagos y estados de cuenta.',
  productos: 'Catálogo, precios y datos de tus productos.',
  tareas: 'Pendientes y recordatorios de seguimiento.',
  oportunidades: 'Avance de las oportunidades de venta.',
};
const ACCIONES: readonly { titulo: string; ruta: string; acceso: RequisitoAcceso }[] = [
  {
    titulo: 'Nueva nota de venta',
    ruta: '/ventas/notas-venta/nueva',
    acceso: { permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true },
  },
  {
    titulo: 'Registrar pago',
    ruta: '/cobranza/pagos/nuevo',
    acceso: { permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true },
  },
  {
    titulo: 'Nueva cotización',
    ruta: '/ventas/cotizaciones/nueva',
    acceso: { permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true },
  },
  {
    titulo: 'Agregar cliente',
    ruta: '/clientes/nuevo',
    acceso: { permiso: 'clientes.editar', capacidad: 'crm', escritura: true },
  },
];

@Component({
  selector: 'nu-inicio',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonSkeletonText,
  ],
  styleUrl: './inicio.css',
  template: `<ion-content
    ><main class="inicio">
      <header>
        <div>
          <p class="negocio">{{ empresa() }}</p>
          <h1>Inicio</h1>
        </div>
        <a id="inicio-ajustes" [routerLink]="base + '/ajustes'">Ajustes</a>
      </header>
      @if (acceso.permite({ permiso: 'panel.ver', capacidad: 'panel', consulta: true })) {
        <p><a id="inicio-panel" [routerLink]="base + '/panel'">Ver panel del negocio</a></p>
      }
      @if (modo() === 'lectura') {
        <p class="aviso" role="status">
          Tu cuenta está en modo consulta. Puedes revisar los datos guardados.
        </p>
      } @else if (modo() === 'exportacion') {
        <p class="aviso" role="status">
          Tu cuenta permite exportar datos. Revisa el estado de la suscripción en Ajustes.
        </p>
      }
      @if (acciones().length) {
        <section class="registro" aria-labelledby="inicio-registro">
          <h2 id="inicio-registro">Registrar</h2>
          <div class="acciones">
            @for (accion of acciones(); track accion.ruta; let primero = $first) {
              <ion-button
                [id]="'inicio-accion-' + $index"
                [routerLink]="base + accion.ruta"
                [fill]="primero ? 'solid' : 'outline'"
                >{{ accion.titulo }}</ion-button
              >
            }
          </div>
        </section>
      }
      <div class="cuerpo">
        <section aria-labelledby="inicio-trabajo">
          <h2 id="inicio-trabajo">Tu trabajo</h2>
          <ion-list class="secciones" lines="full" aria-label="Secciones disponibles">
            @for (destino of secciones(); track destino.ruta) {
              <ion-item
                [id]="'inicio-seccion-' + destino.ruta"
                [routerLink]="base + '/' + destino.ruta"
                [detail]="true"
                detailIcon="chevron-forward-outline"
              >
                <ion-icon slot="start" [name]="destino.icono" aria-hidden="true" />
                <ion-label
                  ><h3>{{ destino.titulo }}</h3>
                  <p>{{ descripciones[destino.ruta] }}</p></ion-label
                >
              </ion-item>
            }
          </ion-list>
          @if (!secciones().length) {
            <p class="ayuda">
              No hay secciones de consulta disponibles. Revisa tu cuenta en Ajustes.
            </p>
          }
        </section>
        <aside>
          <section class="estado" aria-labelledby="inicio-cambios">
            <h2 id="inicio-cambios">Cambios de este dispositivo</h2>
            <p class="ayuda" role="status" aria-live="polite">{{ estado.mensaje() }}</p>
            @if (estado.sync.cola(); as cola) {
              <dl>
                <div>
                  <dt>Por enviar</dt>
                  <dd>{{ cola.pendientes + cola.enviando }}</dd>
                </div>
                <div>
                  <dt>Por revisar</dt>
                  <dd [class.atencion]="cola.errores > 0">{{ cola.errores }}</dd>
                </div>
              </dl>
            } @else {
              <ion-skeleton-text [animated]="false" aria-label="Leyendo cambios del dispositivo" />
            }
            <ion-button
              id="inicio-sincronizar"
              fill="outline"
              [disabled]="!estado.puedeSincronizar()"
              (click)="estado.sync.sincronizarAhora()"
              >Sincronizar ahora</ion-button
            >
            <a id="inicio-revisar" [routerLink]="base + '/sincronizacion'"
              >Revisar sincronización</a
            >
          </section>
          <section class="cuenta" aria-labelledby="inicio-cuenta">
            <h2 id="inicio-cuenta">Cuenta del negocio</h2>
            @if (acceso.sesion(); as sesion) {
              <p class="plan">Plan {{ sesion.suscripcion.plan.nombre }}</p>
              <p class="ayuda">{{ roles[sesion.perfil.membresia.rol] }}</p>
            } @else {
              <p class="ayuda">Consulta de datos guardados en este dispositivo.</p>
            }
            @if (acceso.permite({ permiso: 'plan.administrar' })) {
              <a id="inicio-plan" [routerLink]="base + '/ajustes/plan'">Plan y uso</a>
            } @else {
              <a id="inicio-preferencias" [routerLink]="base + '/ajustes'"
                >Ver cuenta y preferencias</a
              >
            }
          </section>
        </aside>
      </div>
    </main></ion-content
  >`,
})
export class InicioPage {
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
}
