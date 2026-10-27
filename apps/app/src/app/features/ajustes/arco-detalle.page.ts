import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { IonButton, IonContent, IonItem, IonLabel, IonList } from '@ionic/angular';
import { arcoDetalleSchema } from 'shared';
import { VistaPrivada } from './vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
@Component({
  selector: 'nu-arco-detalle',
  imports: [RouterLink, IonButton, IonContent, IonItem, IonLabel, IonList, EsqueletoListaComponent],
  styleUrls: ['./administracion.css', '../crm/privacidad-cliente.css'],
  styles: `
    .texto {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-16);
    }
    dl > div {
      gap: var(--nu-space-16);
    }
    dd {
      max-inline-size: 40rem;
      overflow-wrap: anywhere;
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a routerLink="/ajustes/solicitudes-datos">Volver a solicitudes</a>
          <h1>Solicitud de datos</h1>
          @if (vista.datos(); as d) {
            <p class="nombre">{{ d.solicitud.titular_nombre }}</p>
          }
        </div>
        <ion-button
          fill="outline"
          [disabled]="!vista.puedeConsultar() || vista.cargando() || vista.ocupado()"
          (click)="vista.cargar()"
          >Actualizar solicitud</ion-button
        >
      </header>
      @if (!vista.red.enLinea()) {
        <p class="aviso" role="status">
          Sin conexión. Se muestra la última consulta de esta vista. Conéctate para actualizar.
        </p>
      }
      @if (vista.error()) {
        <p class="error" role="alert">{{ vista.error() }}</p>
      }
      @if (vista.cargando() && !vista.datos()) {
        <nu-esqueleto-lista [filas]="4" />
      }
      @if (vista.datos(); as d) {
        <section aria-labelledby="estado-solicitud">
          <h2 id="estado-solicitud">Seguimiento</h2>
          <dl>
            <div>
              <dt>Derecho solicitado</dt>
              <dd>{{ derechos[d.solicitud.derecho] }}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{{ estados[d.solicitud.estado] }}</dd>
            </div>
            <div>
              <dt>Recibida</dt>
              <dd>{{ fechaHora(d.solicitud.recibida_en) }}</dd>
            </div>
            <div>
              <dt>Responder antes de</dt>
              <dd>{{ fecha(d.solicitud.fecha_limite) }}</dd>
            </div>
            <div>
              <dt>Identidad</dt>
              <dd>
                {{
                  d.solicitud.identidad_verificada_en
                    ? 'Verificación registrada'
                    : 'Pendiente de verificar'
                }}
              </dd>
            </div>
            <div>
              <dt>Ampliación</dt>
              <dd>
                {{ d.solicitud.ampliada_en ? 'Registrada; no se permite otra' : 'Sin ampliación' }}
              </dd>
            </div>
          </dl>
          <p class="ayuda">
            La fecha es orientativa: revisa los días no laborables y circunstancias aplicables. No
            se verifica la identidad automáticamente ni se envían respuestas desde esta pantalla.
          </p>
          @if (d.solicitud.cliente_id) {
            <nav class="acciones" aria-label="Datos del titular">
              <a [routerLink]="['/clientes', d.solicitud.cliente_id, 'privacidad']"
                >Privacidad del cliente</a
              >
            </nav>
          }
        </section>
        <section aria-labelledby="captura-solicitud">
          <h2 id="captura-solicitud">Solicitud recibida</h2>
          <dl>
            <div>
              <dt>Quien solicita</dt>
              <dd>{{ d.solicitud.solicitante }}</dd>
            </div>
            <div>
              <dt>Medio para responder</dt>
              <dd>{{ d.solicitud.contacto }}</dd>
            </div>
          </dl>
          <p class="texto">{{ d.solicitud.descripcion }}</p>
          @if (d.solicitud.resolucion) {
            <h3>Resolución registrada</h3>
            <p class="texto">{{ d.solicitud.resolucion }}</p>
            <p class="ayuda">{{ fechaHora(d.solicitud.resuelta_en!) }}</p>
          }
        </section>
        <section aria-labelledby="historial-arco">
          <h2 id="historial-arco">Historial</h2>
          <p class="ayuda">
            Últimos cien movimientos, del más reciente al anterior. Resolver no ejecuta cambios
            sobre el titular.
          </p>
          <ion-list>
            @for (e of d.historial; track e.id) {
              <ion-item lines="full"
                ><ion-label class="ion-text-wrap"
                  ><h3>{{ acciones[e.accion] }}</h3>
                  <p>{{ fechaHora(e.ocurrio_en) }} · {{ estados[e.estado] }}</p>
                  <p>Fecha de respuesta: {{ fecha(e.fecha_limite) }}</p>
                  @if (e.comentario) {
                    <p class="texto">{{ e.comentario }}</p>
                  }
                </ion-label></ion-item
              >
            }
          </ion-list>
        </section>
      }
    </main></ion-content
  >`,
})
export class ArcoDetallePage {
  private readonly ruta = inject(ActivatedRoute);
  readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.paramMap.get('id'),
  });
  readonly vista = new VistaPrivada(
    () => '/privacidad/solicitudes-arco/' + this.id(),
    arcoDetalleSchema,
  );
  readonly derechos = {
    acceso: 'Acceso',
    rectificacion: 'Rectificación',
    cancelacion: 'Cancelación',
    oposicion: 'Oposición',
    revocacion: 'Revocación',
  };
  readonly estados = {
    recibida: 'Recibida',
    en_proceso: 'En proceso',
    atendida: 'Atendida',
    rechazada: 'Rechazada',
  };
  readonly acciones = {
    recibir: 'Solicitud recibida',
    iniciar: 'Atención iniciada',
    verificar_identidad: 'Verificación de identidad declarada',
    revisar_plazo: 'Fecha de respuesta revisada',
    ampliar: 'Ampliación registrada',
    atender: 'Solicitud atendida',
    rechazar: 'Solicitud rechazada',
  };
  ionViewWillEnter() {
    this.vista.entrar();
  }
  ionViewWillLeave() {
    this.vista.salir();
  }
  fecha(f: string) {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(f + 'T00:00:00Z'));
  }
  fechaHora(f: string) {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: this.vista.datos()?.zona_horaria ?? 'America/Mexico_City',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(f));
  }
}
