import { DatePipe } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { IonButton, IonItem, IonLabel, IonList, IonSkeletonText } from '@ionic/angular';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { SyncService } from '../../core/sync.service.js';
import {
  RevisionPendientes,
  type PaginaRevision,
  type PendienteRevision,
} from '../../data/revision-pendientes.js';

@Component({
  selector: 'nu-revision-sync',
  imports: [DatePipe, IonButton, IonItem, IonLabel, IonList, IonSkeletonText],
  template: `
    <section aria-labelledby="revision-titulo">
      <h2 id="revision-titulo">Pendientes por revisar</h2>
      <p class="ayuda">
        Consulta el motivo de cada rechazo o conflicto. Tus cambios siguen guardados.
      </p>
      @if (error()) {
        <div class="estado-revision error" role="alert">
          <p>{{ error() }}</p>
          <ion-button fill="outline" (click)="recargar()">Volver a intentar</ion-button>
        </div>
      } @else if (cargando()) {
        <ion-skeleton-text [animated]="false" aria-label="Leyendo pendientes por revisar" />
      } @else if (pagina(); as resultado) {
        @if (!resultado.filas.length) {
          <p class="estado-revision" role="status">No hay cambios por revisar en esta página.</p>
        } @else {
          <ion-list class="movil" lines="full">
            @for (fila of resultado.filas; track fila.op_id) {
              <ion-item
                ><ion-label class="ion-text-wrap">
                  <h3>{{ fila.titulo }}</h3>
                  <p>{{ fila.motivo }}</p>
                  @if (fila.fecha) {
                    <p>{{ fila.fecha | date: 'd MMM y, HH:mm' }}</p>
                  }
                  @if (permiteReintentar(fila)) {
                    <ion-button
                      fill="outline"
                      [disabled]="reintentando() !== null"
                      (click)="reintentar(fila)"
                    >
                      {{ textoAccion(fila) }}</ion-button
                    >
                  }
                </ion-label></ion-item
              >
            }
          </ion-list>
          <div class="tabla-revision" role="region" tabindex="0" aria-label="Cambios por revisar">
            <table class="escritorio">
              <caption class="sr-only">
                Cambios guardados que requieren revisión
              </caption>
              <thead>
                <tr>
                  <th scope="col">Cambio</th>
                  <th scope="col">Motivo</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                @for (fila of resultado.filas; track fila.op_id) {
                  <tr>
                    <th scope="row">{{ fila.titulo }}</th>
                    <td>{{ fila.motivo }}</td>
                    <td>{{ fila.fecha | date: 'd MMM y, HH:mm' }}</td>
                    <td>
                      @if (permiteReintentar(fila)) {
                        <ion-button
                          fill="outline"
                          [disabled]="reintentando() !== null"
                          (click)="reintentar(fila)"
                        >
                          {{ textoAccion(fila) }}</ion-button
                        >
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (resultado.siguiente !== null) {
          <ion-button fill="clear" (click)="desde.set(resultado.siguiente)"
            >Ver siguientes</ion-button
          >
        }
      }
      @if (desde() !== 0) {
        <ion-button fill="clear" (click)="desde.set(0)">Volver al inicio de la lista</ion-button>
      }
      @if (aviso()) {
        <p role="status">{{ aviso() }}</p>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin-top: var(--nu-space-32);
    }
    h2 {
      margin: 0 0 var(--nu-space-16);
      font-size: var(--nu-font-20);
      font-weight: var(--nu-font-semibold);
    }
    .ayuda {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
    }
    .estado-revision,
    ion-list,
    .tabla-revision {
      border: 1px solid var(--nu-border);
      border-radius: 8px;
      background: var(--nu-surface);
    }
    .estado-revision {
      padding: 12px 16px;
    }
    .estado-revision p {
      margin: 0;
    }
    .estado-revision.error {
      border-inline-start: 4px solid var(--nu-danger);
      color: var(--nu-danger);
    }
    ion-list {
      padding: 0;
      overflow: hidden;
    }
    ion-item {
      --padding-start: 12px;
      --inner-padding-end: 12px;
      --background: transparent;
    }
    ion-label h3 {
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
    }
    ion-label p {
      color: var(--nu-text-muted);
      margin-top: var(--nu-space-8);
    }
    ion-button {
      margin: var(--nu-space-8) 0 0;
      --box-shadow: none;
      min-height: var(--nu-touch-min);
    }
    ion-skeleton-text {
      height: var(--nu-space-48);
    }
    .tabla-revision {
      display: none;
      overflow: auto;
    }
    @media (min-width: 992px) {
      .movil {
        display: none;
      }
      .tabla-revision {
        display: block;
      }
      .escritorio {
        border-collapse: collapse;
        width: 100%;
      }
      th,
      td {
        padding: var(--nu-space-12);
        text-align: left;
        vertical-align: top;
        border-bottom: var(--nu-border-width) solid var(--nu-border);
        min-height: var(--nu-touch-min);
      }
      thead {
        background: var(--nu-surface-2);
        position: sticky;
        top: 0;
      }
      th {
        font-weight: var(--nu-font-semibold);
      }
      td {
        overflow-wrap: anywhere;
      }
      td:last-child {
        overflow-wrap: normal;
        white-space: nowrap;
      }
      td:last-child ion-button {
        margin: 0;
        min-inline-size: max-content;
      }
      td:last-child ion-button::part(native) {
        white-space: nowrap;
      }
    }
  `,
})
export class RevisionComponent {
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly sync = inject(SyncService);
  private readonly red = inject(RedService);
  private readonly sesion = inject(SessionService);
  private repositorio: RevisionPendientes | null = null;
  private destruido = false;
  readonly desde = signal(0);
  readonly pagina = signal<PaginaRevision | null>(null);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly reintentando = signal<string | null>(null);
  private readonly revision = signal(0);
  recargar() {
    this.revision.update((n) => n + 1);
  }
  permiteReintentar(fila: PendienteRevision): boolean {
    return (
      fila.reintentable &&
      (!fila.requiereNuevaClave || this.red.enLinea()) &&
      this.acceso.permite(fila.acceso)
    );
  }

  textoAccion(fila: PendienteRevision): string {
    if (this.reintentando() === fila.op_id) return 'Preparando envío…';
    return fila.requiereNuevaClave ? 'Reenviar' : 'Volver a intentar';
  }
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
    });
    effect((limpiar) => {
      this.revision();
      const desde = this.desde();
      this.acceso.sesion();
      this.acceso.local();
      let vigente = true;
      let retirar: (() => void) | undefined;
      this.repositorio = null;
      this.pagina.set(null);
      this.error.set('');
      this.cargando.set(true);
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          const ambito = datos.actual();
          if (!ambito || !datos.vigente(ambito)) throw new Error('No hay acceso local vigente.');
          const repo = new RevisionPendientes(
            datos.base,
            ambito.contexto,
            () => vigente && datos.vigente(ambito),
          );
          this.repositorio = repo;
          retirar = repo.observar(
            desde,
            (pagina) => {
              if (vigente && datos.vigente(ambito)) {
                this.pagina.set(pagina);
                this.cargando.set(false);
              }
            },
            () => {
              if (vigente) {
                this.pagina.set(null);
                this.cargando.set(false);
                this.error.set('No se pudieron leer los pendientes guardados.');
              }
            },
          );
        })
        .catch(() => {
          if (vigente) {
            this.cargando.set(false);
            this.error.set('No se pudieron leer los pendientes guardados.');
          }
        });
    });
  }
  async reintentar(fila: PendienteRevision): Promise<void> {
    let repo = this.repositorio;
    if (!repo || this.reintentando() || !this.permiteReintentar(fila)) return;
    const generacion = this.sesion.contextoActual();
    const vigente = () => !this.destruido && this.sesion.contextoActual() === generacion;
    this.reintentando.set(fila.op_id);
    this.aviso.set('');
    try {
      if (fila.requiereNuevaClave) {
        await this.sesion.renovar(this.sesion.tokenActual());
        if (!vigente()) return;
        if (!this.permiteReintentar(fila)) {
          this.aviso.set('Tu acceso actual no permite volver a enviar este cambio.');
          return;
        }
        const datos = await this.dispositivo.abrir();
        const ambito = datos.actual();
        if (!vigente() || !ambito) return;
        repo = new RevisionPendientes(
          datos.base,
          ambito.contexto,
          () => vigente() && datos.vigente(ambito),
        );
      }
      const listo = await repo.reintentar(fila.orden, fila.op_id, fila.requiereNuevaClave);
      if (!vigente()) return;
      this.aviso.set(
        listo
          ? 'El cambio quedó pendiente de enviar.'
          : 'El cambio ya se está procesando o necesita revisión.',
      );
      if (listo) this.sync.sincronizarAhora();
    } catch {
      if (vigente()) this.aviso.set('No se pudo preparar el envío. Tus cambios siguen guardados.');
    } finally {
      if (!this.destruido) this.reintentando.set(null);
    }
  }
}
