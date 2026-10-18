import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonContent, IonInput, IonItem, IonLabel, IonList } from '@ionic/angular';
import { AccesoService } from '../core/acceso.service.js';
import { DatosDispositivoService } from '../core/datos-dispositivo.service.js';
import { EstadoSyncService } from '../core/estado-sync.service.js';
import type { ConsultaLocal } from '../data/consulta-local.js';
import type { RegistroLectura } from '../data/modelos-locales.js';
import { RepositorioClientes } from '../data/repositorio-clientes.js';
import { FranjaRedComponent } from '../shared/franja-red.component.js';

/** Arnés de desarrollo con repositorio real; la interfaz de clientes del producto sigue en T4.4. */
@Component({
  selector: 'nu-dev-sync',
  imports: [
    FormsModule,
    IonButton,
    IonContent,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    FranjaRedComponent,
  ],
  template: `
    <ion-content
      ><main>
        <h1>Prueba real de sincronización</h1>
        <p>Vista de desarrollo. Usa solo datos sintéticos.</p>
        <nu-franja-red [pendientes]="estado.pendientes()" />
        <p role="status">{{ estado.mensaje() }}</p>
        <form (ngSubmit)="guardar()">
          <ion-input
            name="nombre"
            label="Nombre sintético"
            labelPlacement="stacked"
            fill="outline"
            autocomplete="off"
            [ngModel]="nombre()"
            (ngModelChange)="nombre.set($event)"
          />
          <ion-button type="submit" [disabled]="!listo() || guardando()"
            >Guardar cliente sintético</ion-button
          >
        </form>
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
        @if (consulta(); as clientes) {
          @if (clientes.error()) {
            <p role="alert">{{ clientes.error() }}</p>
          }
          <ion-list class="movil" lines="full">
            @for (fila of clientes.datos(); track fila.id) {
              <ion-item
                ><ion-label
                  >{{ fila.datos.nombre }}
                  <p>
                    {{ fila.estado_sync === 'pendiente' ? 'Pendiente de enviar' : 'Sincronizado' }}
                  </p></ion-label
                ></ion-item
              >
            }
          </ion-list>
          <table class="escritorio">
            <caption>
              Clientes sintéticos guardados
            </caption>
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              @for (fila of clientes.datos(); track fila.id) {
                <tr>
                  <td>{{ fila.datos.nombre }}</td>
                  <td>
                    {{ fila.estado_sync === 'pendiente' ? 'Pendiente de enviar' : 'Sincronizado' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
        <ion-button
          fill="outline"
          [disabled]="!estado.puedeSincronizar()"
          (click)="estado.sync.sincronizarAhora()"
          >Sincronizar ahora</ion-button
        >
      </main></ion-content
    >
  `,
  styles: `
    main {
      padding: var(--nu-space-24);
      max-width: 75rem;
    }
    h1 {
      font-size: var(--nu-font-30);
      line-height: 1.25;
      margin: 0 0 var(--nu-space-16);
      font-weight: var(--nu-font-semibold);
    }
    form {
      max-width: 40rem;
      margin-bottom: var(--nu-space-24);
    }
    ion-button {
      --box-shadow: none;
      min-height: var(--nu-touch-min);
      margin: var(--nu-space-16) 0 0;
    }
    ion-list {
      padding: 0;
    }
    .escritorio {
      display: none;
    }
    caption {
      text-align: left;
      padding-bottom: var(--nu-space-8);
    }
    @media (min-width: 992px) {
      main {
        padding: var(--nu-space-32);
      }
      .movil {
        display: none;
      }
      .escritorio {
        display: table;
        width: 100%;
        border-collapse: collapse;
      }
      th,
      td {
        padding: var(--nu-space-12);
        border-bottom: var(--nu-border-width) solid var(--nu-border);
        text-align: left;
      }
      th {
        font-weight: var(--nu-font-semibold);
      }
      thead {
        background: var(--nu-surface-2);
      }
    }
  `,
})
export class SyncPruebaPage {
  readonly estado = inject(EstadoSyncService);
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destruir = inject(DestroyRef);
  readonly nombre = signal('');
  readonly guardando = signal(false);
  readonly listo = signal(false);
  readonly error = signal('');
  readonly consulta = signal<ConsultaLocal<RegistroLectura<'cliente'>[]> | null>(null);
  private repo: RepositorioClientes | null = null;
  private vigente: () => boolean = () => false;
  constructor() {
    void this.dispositivo
      .abrir()
      .then((datos) => {
        const ambito = datos.actual();
        if (this.destruir.destroyed || !ambito) return;
        this.vigente = () => !this.destruir.destroyed && datos.vigente(ambito);
        this.repo = new RepositorioClientes(datos.base, ambito.contexto);
        this.consulta.set(this.repo.observarLista({}, this.destruir));
        this.listo.set(true);
      })
      .catch(() => {
        if (!this.destruir.destroyed) this.error.set('No se pudieron abrir los datos locales.');
      });
  }
  async guardar(): Promise<void> {
    if (
      !this.repo ||
      !this.vigente() ||
      this.guardando() ||
      !this.acceso.permite({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })
    )
      return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.repo.crear({ tipo: 'persona', nombre: this.nombre(), ciclo: 'cliente' });
      if (this.vigente()) this.nombre.set('');
    } catch {
      if (this.vigente()) this.error.set('Revisa el nombre sintético y vuelve a intentar.');
    } finally {
      if (!this.destruir.destroyed) this.guardando.set(false);
    }
  }
}
