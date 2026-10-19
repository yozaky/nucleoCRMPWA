import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonContent,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  AlertController,
} from '@ionic/angular';
import { DatosDispositivoService } from '../core/datos-dispositivo.service.js';
import { EstadoSyncService } from '../core/estado-sync.service.js';
import { consultaLocal, type ConsultaLocal } from '../data/consulta-local.js';
import type { DatosSesion, AmbitoDatosSesion } from '../data/datos-sesion.js';
import { RepositorioClientes } from '../data/repositorio-clientes.js';
import { RepositorioContactos } from '../data/repositorio-contactos.js';
import { RepositorioDirecciones } from '../data/repositorio-direcciones.js';
import { RepositorioEtiquetas } from '../data/repositorio-etiquetas.js';
import { RepositorioClienteEtiquetas } from '../data/repositorio-cliente-etiquetas.js';
import { FranjaRedComponent } from '../shared/franja-red.component.js';

interface Fila {
  id: string;
  tipo: string;
  nombre: string;
  pendiente: boolean;
}

/** Arnés sintético aislado por dev.routes.prod; no adelanta la interfaz de T4.4. */
@Component({
  selector: 'nu-dev-relaciones',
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
  template: `<ion-content
    ><main>
      <h1>Prueba real de relaciones</h1>
      <p>Vista de desarrollo. Solo datos sintéticos.</p>
      <nu-franja-red [pendientes]="estado.pendientes()" />
      <p role="status">{{ estado.mensaje() }}</p>
      <form (ngSubmit)="crear()">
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
          >Crear cliente y relaciones</ion-button
        >
      </form>
      <div class="acciones">
        <ion-button fill="outline" [disabled]="!clienteId || guardando()" (click)="asignar()"
          >Asignar etiqueta</ion-button
        >
        <ion-button
          fill="outline"
          color="danger"
          [disabled]="!clienteId || guardando()"
          (click)="retirar()"
          >Retirar etiqueta</ion-button
        >
        <ion-button fill="outline" [disabled]="!clienteId || guardando()" (click)="reactivar()"
          >Reactivar etiqueta</ion-button
        >
        <ion-button
          fill="outline"
          [disabled]="!estado.puedeSincronizar()"
          (click)="estado.sync.sincronizarAhora()"
          >Sincronizar ahora</ion-button
        >
      </div>
      @if (error()) {
        <p role="alert">{{ error() }}</p>
      }
      @if (consulta(); as filas) {
        @if (filas.error()) {
          <p role="alert">{{ filas.error() }}</p>
        }
        <ion-list class="movil" lines="full">
          @for (fila of filas.datos(); track fila.id) {
            <ion-item
              ><ion-label
                ><span>{{ fila.nombre }}</span>
                <p>
                  {{ fila.tipo }} · {{ fila.pendiente ? 'Pendiente de enviar' : 'Sincronizado' }}
                </p></ion-label
              ></ion-item
            >
          }
        </ion-list>
        <table class="escritorio">
          <caption>
            Relaciones sintéticas guardadas
          </caption>
          <thead>
            <tr>
              <th scope="col">Tipo</th>
              <th scope="col">Nombre</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            @for (fila of filas.datos(); track fila.id) {
              <tr>
                <td>{{ fila.tipo }}</td>
                <td>{{ fila.nombre }}</td>
                <td>{{ fila.pendiente ? 'Pendiente de enviar' : 'Sincronizado' }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    </main></ion-content
  >`,
  styles: `
    main {
      padding: var(--nu-space-24);
      max-width: 75rem;
    }
    h1 {
      margin: 0 0 var(--nu-space-16);
      font-size: var(--nu-font-24);
      font-weight: var(--nu-font-semibold);
      line-height: 1.25;
    }
    form {
      max-width: 40rem;
    }
    .acciones {
      display: flex;
      flex-wrap: wrap;
      gap: var(--nu-space-8);
      margin-block: var(--nu-space-16);
    }
    ion-button {
      --box-shadow: none;
      min-height: var(--nu-touch-min);
    }
    .escritorio {
      display: none;
    }
    @media (min-width: 992px) {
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
        position: sticky;
        top: 0;
        background: var(--nu-surface-2);
      }
      caption {
        text-align: left;
        padding-block: var(--nu-space-8);
      }
    }
  `,
})
export class RelacionesPruebaPage {
  private readonly alertas = inject(AlertController);
  readonly estado = inject(EstadoSyncService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly destruir = inject(DestroyRef);
  readonly nombre = signal('');
  readonly listo = signal(false);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly consulta = signal<ConsultaLocal<Fila[]> | null>(null);
  clienteId = '';
  private etiquetaId = '';
  private datos: DatosSesion | null = null;
  private ambito: AmbitoDatosSesion | null = null;
  constructor() {
    void this.dispositivo
      .abrir()
      .then((datos) => {
        const ambito = datos.actual();
        if (!ambito || this.destruir.destroyed) return;
        this.datos = datos;
        this.ambito = ambito;
        this.consulta.set(
          consultaLocal(
            async () =>
              datos.base.transaction('r', datos.base.tables, async () => {
                await datos.base.comprobarContexto(ambito.contexto);
                if (!datos.vigente(ambito)) throw new Error('El acceso cambió.');
                const filas: Fila[] = [];
                const nombres = new Map<string, string>();
                const tipos = {
                  cliente: 'Cliente',
                  contacto: 'Contacto',
                  direccion: 'Dirección',
                  etiqueta: 'Etiqueta',
                  cliente_etiqueta: 'Asignación',
                };
                for (const entidad of [
                  'cliente',
                  'contacto',
                  'direccion',
                  'etiqueta',
                  'cliente_etiqueta',
                ] as const) {
                  const registros = await datos.base
                    .entidad(entidad)
                    .where('empresa_id')
                    .equals(ambito.contexto.empresa_id)
                    .filter((f) => f.eliminado_en === null)
                    .toArray();
                  for (const f of registros) {
                    if (
                      this.clienteId &&
                      (entidad === 'cliente'
                        ? f.id !== this.clienteId
                        : entidad === 'etiqueta'
                          ? f.id !== this.etiquetaId
                          : 'cliente_id' in f.datos && f.datos.cliente_id !== this.clienteId)
                    )
                      continue;
                    if (entidad === 'cliente' && 'nombre' in f.datos)
                      nombres.set(f.id, f.datos.nombre);
                    filas.push({
                      id: `${entidad}:${f.id}`,
                      tipo: tipos[entidad],
                      nombre:
                        'nombre' in f.datos
                          ? f.datos.nombre
                          : 'calle' in f.datos
                            ? f.datos.calle
                            : `Etiqueta asignada a ${'cliente_id' in f.datos ? (nombres.get(f.datos.cliente_id) ?? 'cliente sin lectura') : 'cliente sin lectura'}`,
                      pendiente: f.estado_sync === 'pendiente',
                    });
                  }
                }
                return filas;
              }),
            [] as Fila[],
            this.destruir,
          ),
        );
        this.listo.set(true);
      })
      .catch(() => this.error.set('No se pudieron abrir los datos locales.'));
  }
  crear() {
    return this.ejecutar(async (datos, ambito) => {
      await datos.base.transaction('rw', datos.base.tables, async () => {
        const cliente = await new RepositorioClientes(datos.base, ambito.contexto).crear({
          tipo: 'persona',
          nombre: this.nombre(),
          ciclo: 'cliente',
        });
        await new RepositorioContactos(datos.base, ambito.contexto).crear(cliente.id, {
          nombre: `Contacto ${this.nombre()}`,
          es_principal: true,
          whatsapp: '55 1234 5678',
        });
        await new RepositorioDirecciones(datos.base, ambito.contexto).crear(cliente.id, {
          tipo: 'entrega',
          calle: 'Calle sintética',
          num_exterior: 'S/N',
          cp: '00123',
        });
        const etiqueta = await new RepositorioEtiquetas(datos.base, ambito.contexto).crear({
          nombre: `Etiqueta ${this.nombre()}`,
          color: null,
        });
        this.clienteId = cliente.id;
        this.etiquetaId = etiqueta.id;
      });
    });
  }
  asignar() {
    return this.ejecutar(async (datos, ambito) => {
      await new RepositorioClienteEtiquetas(datos.base, ambito.contexto).asignar(
        this.clienteId,
        this.etiquetaId,
      );
    });
  }
  async retirar() {
    const alerta = await this.alertas.create({
      header: 'Retirar etiqueta del cliente',
      message: 'La baja se enviará al sincronizar.',
      buttons: [
        { text: 'Volver', role: 'cancel' },
        { text: 'Retirar etiqueta del cliente', role: 'destructive' },
      ],
    });
    await alerta.present();
    if ((await alerta.onDidDismiss()).role !== 'destructive') return;
    return this.ejecutar(async (datos, ambito) => {
      const repo = new RepositorioClienteEtiquetas(datos.base, ambito.contexto);
      const fila = (await repo.listar()).find(
        (f) => f.datos.cliente_id === this.clienteId && f.datos.etiqueta_id === this.etiquetaId,
      );
      if (!fila) throw new Error('Falta el vínculo.');
      await repo.borrar(fila.id, fila.revision_local);
    });
  }
  reactivar() {
    return this.ejecutar(async (datos, ambito) => {
      const conocida = await datos.base.transaction(
        'r',
        datos.base.remotos,
        datos.base.meta,
        async () => {
          await datos.base.comprobarContexto(ambito.contexto);
          return datos.base.remotos
            .where('empresa_id')
            .equals(ambito.contexto.empresa_id)
            .filter(
              (c) =>
                c.entidad === 'cliente_etiqueta' &&
                c.asociacion?.cliente_id === this.clienteId &&
                c.asociacion.etiqueta_id === this.etiquetaId,
            )
            .first();
        },
      );
      if (!conocida) throw new Error('Falta la referencia.');
      const repo = new RepositorioClienteEtiquetas(datos.base, ambito.contexto);
      const fila = await repo.obtener(conocida.id);
      await repo.reactivar(conocida.id, conocida.version, fila?.revision_local ?? null);
    });
  }
  private async ejecutar(accion: (datos: DatosSesion, ambito: AmbitoDatosSesion) => Promise<void>) {
    const datos = this.datos;
    const ambito = this.ambito;
    if (!datos || !ambito || !datos.vigente(ambito) || this.guardando()) return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await accion(datos, ambito);
    } catch {
      if (!this.destruir.destroyed)
        this.error.set('No se pudo guardar el cambio. Revisa los datos y tu acceso.');
    } finally {
      if (!this.destruir.destroyed) this.guardando.set(false);
    }
  }
}
