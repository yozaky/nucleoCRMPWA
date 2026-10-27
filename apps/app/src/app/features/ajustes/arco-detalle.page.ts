import { Component, inject, computed, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink, Router } from '@angular/router';
import { map, firstValueFrom } from 'rxjs';
import {
  IonButton,
  IonContent,
  IonItem,
  IonLabel,
  IonList,
  IonAlert,
  IonInput,
} from '@ionic/angular';
import {
  arcoDetalleSchema,
  accesoDatosEntradaSchema,
  accesoDatosRespuestaSchema,
  privacidadClienteRespuestaSchema,
  type AccesoDatosEntrada,
} from 'shared';
import { VistaPrivada } from './vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { BotonPdfComponent } from '../ventas/boton-pdf.component.js';
import { validarPdf, type ArchivoPdf } from '../ventas/archivo-pdf.js';
import { ApiError } from '../../core/api-error.js';
import { ArcoSeguimientoComponent } from './arco-seguimiento.component.js';
@Component({
  selector: 'nu-arco-detalle',
  imports: [
    ArcoSeguimientoComponent,
    RouterLink,
    IonButton,
    IonContent,
    IonItem,
    IonLabel,
    IonList,
    EsqueletoListaComponent,
    IonAlert,
    IonInput,
    BotonPdfComponent,
  ],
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
      <p class="resultado" role="status" aria-live="polite">{{ vista.mensaje() }}</p>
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
        <nu-arco-seguimiento [vista]="vista" />
        @if (
          d.solicitud.cliente_id &&
          ['cancelacion', 'oposicion', 'revocacion'].includes(d.solicitud.derecho)
        ) {
          <section aria-labelledby="accion-cliente">
            <h2 id="accion-cliente">Aplicar la decisión al cliente</h2>
            <p>
              La resolución no ejecuta cambios por sí sola. En Privacidad del cliente puedes retirar
              contacto, revocar una finalidad o bloquear su operación, con una confirmación por
              acción.
            </p>
            <a [routerLink]="['/clientes', d.solicitud.cliente_id, 'privacidad']"
              >Gestionar datos del cliente</a
            >
          </section>
        }
        @if (d.solicitud.cliente_id && d.solicitud.derecho === 'acceso') {
          <section aria-labelledby="exportar-datos">
            <h2 id="exportar-datos">Copia de acceso</h2>
            <p class="ayuda">
              La copia incluye datos del cliente y registros comerciales. Contactos adicionales,
              textos libres, referencias, instantáneas y adjuntos requieren revisión manual para
              proteger a terceros. Revisa y entrega la respuesta por el medio acordado.
            </p>
            @if (!d.solicitud.identidad_verificada_en) {
              <p class="aviso">Registra la verificación de identidad antes de exportar.</p>
            }
            <div class="campos">
              <ion-input
                label="Documentos desde (opcional)"
                labelPlacement="stacked"
                fill="outline"
                type="date"
                [value]="desde()"
                [disabled]="exportando()"
                (ionInput)="desde.set($event.detail.value ?? '')"
              /><ion-input
                label="Documentos hasta (opcional)"
                labelPlacement="stacked"
                fill="outline"
                type="date"
                [value]="hasta()"
                [disabled]="exportando()"
                (ionInput)="hasta.set($event.detail.value ?? '')"
              />
            </div>
            <p class="ayuda">
              Las fechas acotan documentos y pagos. Hasta 2000 registros por sección; los demás
              datos requieren revisión si rebasan ese límite.
            </p>
            <nav class="acciones" aria-label="Exportar datos del cliente">
              <ion-button fill="outline" [disabled]="!puedeExportar()" (click)="descargarJson()"
                >Descargar JSON</ion-button
              ><nu-boton-pdf
                ambito="privacidad"
                etiqueta="Ver copia PDF"
                [cargar]="cargarPdf"
                [referencia]="referenciaPdf()"
                [deshabilitado]="!puedeExportar()"
              />
            </nav>
          </section>
        }
        @if (d.solicitud.cliente_id && d.solicitud.derecho === 'rectificacion') {
          <section aria-labelledby="rectificar-datos">
            <h2 id="rectificar-datos">Rectificación</h2>
            <p class="ayuda">
              Abre el formulario del cliente para corregir los datos autorizados. La solicitud
              conserva su estado hasta registrar una resolución.
            </p>
            <ion-button
              fill="outline"
              [disabled]="
                !vista.habilitado() ||
                !d.solicitud.identidad_verificada_en ||
                !vista.acceso.permite({ permiso: 'clientes.editar', escritura: true })
              "
              (click)="rectificar()"
              >Abrir rectificación</ion-button
            >
          </section>
        }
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
      <ion-alert
        [isOpen]="vista.dialogo() !== null"
        [header]="vista.dialogo()?.titulo"
        [message]="vista.dialogo()?.mensaje"
        [buttons]="vista.botones()"
        (didDismiss)="vista.cerrarDialogo($event)"
      /></main
  ></ion-content>`,
})
export class ArcoDetallePage {
  private readonly seguimiento = viewChild(ArcoSeguimientoComponent);
  async puedeSalir() {
    return this.seguimiento()?.puedeSalir() ?? !this.vista.ocupado();
  }
  private readonly router = inject(Router);
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly exportando = signal(false);
  private descarga: string | null = null;
  private readonly ruta = inject(ActivatedRoute);
  readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.paramMap.get('id'),
  });
  readonly vista = new VistaPrivada(
    () => '/privacidad/solicitudes-arco/' + this.id(),
    arcoDetalleSchema,
    () => {
      this.desde.set('');
      this.hasta.set('');
      this.exportando.set(false);
      this.retirarDescarga();
    },
  );
  readonly puedeExportar = computed(() => {
    const s = this.vista.datos()?.solicitud;
    return (
      this.vista.puedeConsultar() &&
      !this.vista.cargando() &&
      !this.vista.requiereConsulta() &&
      !this.exportando() &&
      !!s?.cliente_id &&
      s.derecho === 'acceso' &&
      !!s.identidad_verificada_en &&
      s.estado !== 'rechazada' &&
      this.vista.acceso.permite({ permiso: 'datos.exportar' }) &&
      this.vista.acceso.permite({ permiso: 'clientes.ver' })
    );
  });
  readonly referenciaPdf = computed(() =>
    JSON.stringify([
      this.vista.clave(),
      this.vista.datos()?.solicitud.id,
      this.vista.datos()?.solicitud.version,
      this.desde(),
      this.hasta(),
    ]),
  );
  private retirarDescarga() {
    if (this.descarga) {
      URL.revokeObjectURL(this.descarga);
      this.descarga = null;
    }
  }
  private entrada(): AccesoDatosEntrada {
    const r = accesoDatosEntradaSchema.safeParse({
      solicitud_id: this.vista.datos()?.solicitud.id,
      ...(this.desde() ? { fecha_desde: this.desde() } : {}),
      ...(this.hasta() ? { fecha_hasta: this.hasta() } : {}),
    });
    if (!r.success) throw new ApiError(400, 'VALIDACION', 'Revisa el periodo de la copia.');
    return r.data;
  }
  private comprobarExportacion(clave: string, referencia: string) {
    if (!this.vista.vigente(clave) || this.referenciaPdf() !== referencia)
      throw new ApiError(403, 'SIN_PERMISO', 'El acceso o periodo cambió. Abre la copia de nuevo.');
  }
  async descargarJson() {
    if (!this.puedeExportar()) return;
    const clave = this.vista.clave(),
      referencia = this.referenciaPdf();
    if (
      !(await this.vista.confirmar(
        'Descargar copia JSON',
        'Revisa las exclusiones de la copia antes de entregarla. Se descargará un archivo privado en este dispositivo.',
        'Descargar JSON',
      ))
    )
      return;
    this.exportando.set(true);
    this.vista.error.set('');
    try {
      this.comprobarExportacion(clave, referencia);
      const e = this.entrada(),
        id = this.vista.datos()?.solicitud.cliente_id;
      const d = await firstValueFrom(
        this.vista.api.request(
          'POST',
          `/clientes/${id}/exportar-datos`,
          accesoDatosRespuestaSchema,
          { body: e, silenciosa: true },
        ),
      );
      this.comprobarExportacion(clave, referencia);
      if (d.cliente.id !== id || d.solicitud_id !== e.solicitud_id)
        throw new ApiError(
          502,
          'RESPUESTA_INVALIDA',
          'La copia no corresponde a esta solicitud. Actualiza los datos.',
        );
      this.retirarDescarga();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }),
      );
      this.descarga = url;
      const a = document.createElement('a');
      a.href = url;
      a.download = 'datos-cliente.json';
      a.click();
      setTimeout(() => {
        if (this.descarga === url) this.retirarDescarga();
      }, 1000);
      this.vista.mensaje.set(
        'Copia JSON descargada. Revisa los registros excluidos antes de responder.',
      );
    } catch (e: unknown) {
      if (this.vista.vigente(clave))
        this.vista.error.set(
          e instanceof ApiError
            ? e.message
            : 'No se pudo descargar la copia. Actualiza la solicitud e intenta de nuevo.',
        );
    } finally {
      if (this.vista.vigente(clave)) this.exportando.set(false);
    }
  }
  readonly cargarPdf = async (): Promise<ArchivoPdf> => {
    if (!this.puedeExportar())
      throw new ApiError(
        403,
        'SIN_PERMISO',
        'Actualiza la solicitud y revisa tu acceso antes de exportar.',
      );
    const clave = this.vista.clave(),
      referencia = this.referenciaPdf(),
      e = this.entrada(),
      id = this.vista.datos()?.solicitud.cliente_id;
    if (
      !(await this.vista.confirmar(
        'Preparar copia PDF',
        'Revisa las exclusiones antes de entregar la copia. No se enviará a terceros.',
        'Preparar PDF',
      ))
    )
      throw new ApiError(409, 'ESTADO_INVALIDO', 'Preparación cancelada.');
    this.comprobarExportacion(clave, referencia);
    const contenido = await firstValueFrom(
      this.vista.api.postBlob(`/clientes/${id}/exportar-datos/pdf`, e),
    );
    this.comprobarExportacion(clave, referencia);
    await validarPdf(contenido);
    this.comprobarExportacion(clave, referencia);
    return { contenido, nombre: 'datos-cliente.pdf' };
  };
  async rectificar() {
    const s = this.vista.datos()?.solicitud,
      clave = this.vista.clave();
    if (
      !this.vista.habilitado() ||
      !s?.cliente_id ||
      s.derecho !== 'rectificacion' ||
      !s.identidad_verificada_en
    )
      return;
    if (
      !(await this.vista.confirmar(
        'Abrir rectificación',
        'Se abrirá el formulario del cliente. Revisa la modificación autorizada; la solicitud no se resolverá automáticamente.',
      ))
    )
      return;
    const d = await this.vista.leer(
      `/clientes/${s.cliente_id}/privacidad`,
      privacidadClienteRespuestaSchema,
    );
    if (!d || !this.vista.vigente(clave)) return;
    if (d.cliente.bloqueado_en || d.cliente.anonimizado_en) {
      this.vista.error.set(
        'El cliente está bloqueado o anonimizado. Revisa la solicitud antes de modificar datos.',
      );
      return;
    }
    await this.router.navigate(['/clientes', s.cliente_id, 'editar']);
  }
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
