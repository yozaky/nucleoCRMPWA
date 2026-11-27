import { Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { IonAlert, IonButton, IonItem, IonLabel, IonList } from '@ionic/angular';
import type { ContactoCrearEntrada } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import {
  ContactosCliente,
  type ContactoLista,
  type PaginaContactos,
} from '../../data/contactos-cliente.js';
import { ErrorEdicionCliente } from '../../data/editor-clientes.js';
import { ErrorEscrituraLocal } from '../../data/repositorio-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ContactoFormularioComponent } from './contacto-formulario.component.js';

@Component({
  selector: 'nu-contactos-cliente',
  imports: [
    IonAlert,
    IonButton,
    IonItem,
    IonLabel,
    IonList,
    EsqueletoListaComponent,
    ContactoFormularioComponent,
  ],
  templateUrl: './contactos-cliente.component.html',
  styles: `
    :host {
      display: block;
      margin-top: 20px;
      padding: 22px 24px;
      background: var(--nu-surface);
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-panel);
      box-shadow: var(--nu-elevacion-panel);
    }
    h2 {
      margin: 0 0 var(--nu-space-16);
      padding-inline-start: 10px;
      border-inline-start: 3px solid var(--nu-primary);
      font-size: var(--nu-font-18);
      font-weight: var(--nu-font-semibold);
    }
    ion-list {
      padding: 0;
      border: 1px solid var(--nu-borde-suave);
      border-radius: var(--nu-radius-surface);
      overflow: hidden;
    }
    ion-item {
      --padding-start: 0;
      --inner-padding-end: 0;
    }
    h3 {
      font-size: var(--nu-font-16);
      font-weight: var(--nu-font-semibold);
      overflow-wrap: anywhere;
    }
    ion-label {
      white-space: normal;
      padding-block: var(--nu-space-8);
    }
    ion-label p {
      color: var(--nu-text-muted);
      font-size: var(--nu-font-14);
      overflow-wrap: anywhere;
    }
    .acciones {
      display: flex;
      gap: var(--nu-space-8);
      flex-wrap: wrap;
      margin-block: var(--nu-space-12);
    }
    ion-button {
      min-height: var(--nu-touch-min);
      --box-shadow: none;
      margin: 0;
    }
    .pendiente {
      color: var(--nu-warning);
    }
    .error {
      color: var(--nu-danger);
    }
    .paginacion {
      display: flex;
      gap: var(--nu-space-12);
      align-items: center;
      margin-top: var(--nu-space-16);
      flex-wrap: wrap;
    }
    .tabla-contactos {
      display: none;
    }
    @media (min-width: 992px) {
      .lista-contactos {
        display: none;
      }
      .tabla-contactos {
        display: block;
        overflow: auto;
        max-height: 60vh;
        border: var(--nu-border-width) solid var(--nu-border);
        background: var(--nu-surface);
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: var(--nu-font-14);
        text-align: left;
      }
      thead {
        position: sticky;
        top: 0;
        z-index: 1;
        background: var(--nu-surface-2);
      }
      th,
      td {
        padding: var(--nu-space-12);
        border-bottom: var(--nu-border-width) solid var(--nu-border);
        min-height: var(--nu-touch-min);
        overflow-wrap: anywhere;
      }
      th {
        font-weight: var(--nu-font-semibold);
      }
      td p {
        margin: 0 0 var(--nu-space-4);
      }
      td .acciones {
        margin: 0;
      }
    }
  `,
})
export class ContactosClienteComponent {
  readonly clienteId = input.required<string>();
  readonly editable = input(false);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly acceso = inject(AccesoService);
  readonly formulario = viewChild(ContactoFormularioComponent);
  readonly edicion = signal<{ anterior: ContactoLista | null } | null>(null);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly pagina = signal<PaginaContactos | null>(null);
  readonly cursores = signal<readonly (string | null)[]>([null]);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly dialogo = signal<{ titulo: string; mensaje: string; verbo: string } | null>(null);
  readonly botones = computed(() => [
    { text: 'Seguir aquí', role: 'cancel' },
    { text: this.dialogo()?.verbo ?? 'Descartar cambios', role: 'destructive' },
  ]);
  private resolver: ((permitir: boolean) => void) | null = null;
  private servicio: ContactosCliente | null = null;
  constructor() {
    effect((limpiar) => {
      const id = this.clienteId();
      const desde = this.cursores().at(-1) ?? null;
      this.acceso.sesion();
      this.acceso.local();
      let vigente = true;
      let retirar: (() => void) | undefined;
      this.pagina.set(null);
      this.cargando.set(true);
      this.error.set('');
      this.servicio = null;
      limpiar(() => {
        vigente = false;
        retirar?.();
        this.resolver?.(false);
        this.resolver = null;
      });
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          const repo = new ContactosCliente(datos, this.acceso, id);
          this.servicio = repo;
          retirar = repo.observar(
            desde,
            (p) => {
              if (vigente) {
                this.pagina.set(p);
                this.cargando.set(false);
              }
            },
            () => {
              if (vigente) {
                this.cargando.set(false);
                this.error.set('No se pudieron leer los contactos. Vuelve a abrir el cliente.');
              }
            },
          );
        })
        .catch(() => {
          if (vigente) {
            this.cargando.set(false);
            this.error.set('No se pudieron abrir los contactos. Vuelve a abrir el cliente.');
          }
        });
    });
  }
  private confirmar(titulo: string, mensaje: string, verbo: string) {
    if (this.resolver) return Promise.resolve(false);
    this.dialogo.set({ titulo, mensaje, verbo });
    return new Promise<boolean>((resolver) => {
      this.resolver = resolver;
    });
  }
  cerrarDialogo(evento: CustomEvent<{ role?: string }>) {
    this.dialogo.set(null);
    this.resolver?.(evento.detail.role === 'destructive');
    this.resolver = null;
  }
  async puedeSalir() {
    if (this.guardando()) return false;
    if (
      this.formulario()?.formulario.dirty &&
      !(await this.confirmar(
        'Descartar cambios del contacto',
        'Los datos que no guardaste se perderán.',
        'Descartar cambios',
      ))
    )
      return false;
    this.edicion.set(null);
    return true;
  }
  async editar(anterior: ContactoLista | null) {
    if (this.editable() && (await this.puedeSalir())) {
      this.error.set('');
      this.aviso.set('');
      this.edicion.set({ anterior });
    }
  }
  async cancelar() {
    await this.puedeSalir();
  }
  async guardar(entrada: ContactoCrearEntrada) {
    if (!this.servicio || !this.editable() || this.guardando() || !this.edicion()) return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.servicio.guardar(entrada, this.edicion()?.anterior ?? null);
      this.edicion.set(null);
      this.aviso.set('Contacto guardado en este dispositivo. Se enviará automáticamente.');
    } catch (e) {
      this.error.set(
        e instanceof ErrorEdicionCliente || e instanceof ErrorEscrituraLocal
          ? e.message
          : 'No se pudo guardar el contacto. Revisa el espacio del dispositivo e intenta de nuevo.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
  async borrar(fila: ContactoLista) {
    if (
      !this.servicio ||
      !this.editable() ||
      this.guardando() ||
      !(await this.confirmar(
        'Eliminar contacto',
        'Se retirará este contacto del cliente. El cambio se enviará automáticamente.',
        'Eliminar contacto',
      ))
    )
      return;
    this.guardando.set(true);
    this.error.set('');
    try {
      await this.servicio.borrar(fila);
      this.aviso.set('Contacto eliminado en este dispositivo. Se enviará automáticamente.');
    } catch (e) {
      this.error.set(
        e instanceof ErrorEdicionCliente || e instanceof ErrorEscrituraLocal
          ? e.message
          : 'No se pudo eliminar el contacto. Vuelve a abrirlo e intenta de nuevo.',
      );
    } finally {
      this.guardando.set(false);
    }
  }
  avanzar() {
    const id = this.pagina()?.siguiente;
    if (id) this.cursores.update((c) => [...c, id]);
  }
  retroceder() {
    if (this.cursores().length > 1) this.cursores.update((c) => c.slice(0, -1));
  }
}
