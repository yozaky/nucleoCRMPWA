import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonAlert,
  IonButton,
  IonContent,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
  IonTextarea,
} from '@ionic/angular';
import {
  arcoCrearSchema,
  arcoDetalleSchema,
  arcoListaSchema,
  clientesListaRespuestaSchema,
  crearId,
  type ArcoCrear,
  type ArcoConsulta,
} from 'shared';
import { VistaPrivada } from './vista-privada.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
const VACIO = {
  tipo: 'cliente',
  cliente_id: '',
  derecho: 'acceso',
  solicitante: '',
  contacto: '',
  descripcion: '',
} as const;
const DERECHOS = {
  acceso: 'Acceso',
  rectificacion: 'Rectificación',
  cancelacion: 'Cancelación',
  oposicion: 'Oposición',
  revocacion: 'Revocación',
};
export const ESTADOS_ARCO = {
  recibida: 'Recibida',
  en_proceso: 'En proceso',
  atendida: 'Atendida',
  rechazada: 'Rechazada',
};
@Component({
  selector: 'nu-arco-lista',
  imports: [
    RouterLink,
    IonAlert,
    IonButton,
    IonContent,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    EsqueletoListaComponent,
  ],
  styleUrls: ['./administracion.css', '../crm/privacidad-cliente.css'],
  styles: `
    .campos {
      grid-template-columns: 1fr;
    }
    .ancho {
      grid-column: 1/-1;
    }
    @media (min-width: 992px) {
      .campos {
        grid-template-columns: 1fr 1fr;
      }
    }
  `,
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a routerLink="/ajustes">Volver a Ajustes</a>
          <h1>Solicitudes de datos</h1>
          <p class="ayuda">Acceso, rectificación, cancelación, oposición y revocación.</p>
        </div>
        <ion-button
          fill="outline"
          [disabled]="!vista.puedeConsultar() || vista.cargando() || vista.ocupado()"
          (click)="actualizar()"
          >Actualizar datos</ion-button
        >
      </header>
      @if (!vista.red.enLinea()) {
        <p class="aviso" role="status">
          Conéctate para consultar o registrar solicitudes. Tu captura se conserva mientras
          permanezcas en esta vista.
        </p>
      }
      @if (vista.error()) {
        <p class="error" role="alert">{{ vista.error() }}</p>
      }
      <p class="resultado" role="status" aria-live="polite">{{ vista.mensaje() }}</p>
      @if (vista.requiereConsulta()) {
        <p class="aviso">
          Actualiza los datos antes de reintentar. Se conserva el identificador de la solicitud para
          evitar duplicados.
        </p>
      }
      @if (vista.datos(); as datos) {
        <section aria-labelledby="bandeja-arco">
          <h2 id="bandeja-arco">Bandeja de solicitudes</h2>
          <div class="campos">
            <ion-select
              label="Estado"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="estado()"
              [disabled]="vista.cargando() || vista.ocupado()"
              (ionChange)="filtrar($event.detail.value)"
              ><ion-select-option value="">Todos</ion-select-option>
              @for (e of estados; track e.clave) {
                <ion-select-option [value]="e.clave">{{ e.nombre }}</ion-select-option>
              }
            </ion-select>
          </div>
          @if (vista.cargando()) {
            <nu-esqueleto-lista [filas]="3" />
          }
          @if (!datos.datos.length) {
            <p>No hay solicitudes con este filtro. Registra la primera en el formulario.</p>
          }
          <div class="tabla">
            <table>
              <caption class="ayuda">
                Solicitudes más recientes primero; hasta 50 por página.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Titular</th>
                  <th scope="col">Derecho</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Responder antes de</th>
                </tr>
              </thead>
              <tbody>
                @for (s of datos.datos; track s.id) {
                  <tr>
                    <th scope="row">
                      <a [routerLink]="['/ajustes/solicitudes-datos', s.id]">{{
                        s.titular_nombre
                      }}</a>
                    </th>
                    <td>{{ derechos[s.derecho] }}</td>
                    <td>{{ estadosTexto[s.estado] }}</td>
                    <td>
                      {{ fecha(s.fecha_limite) }}<br /><span class="ayuda">Fecha orientativa</span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <ion-list class="historial-movil">
            @for (s of datos.datos; track s.id) {
              <ion-item [routerLink]="['/ajustes/solicitudes-datos', s.id]" [detail]="true"
                ><ion-label class="ion-text-wrap"
                  ><h3>{{ s.titular_nombre }}</h3>
                  <p>{{ derechos[s.derecho] }} · {{ estadosTexto[s.estado] }}</p>
                  <p>
                    Responder antes de {{ fecha(s.fecha_limite) }} · Fecha orientativa
                  </p></ion-label
                ></ion-item
              >
            }
          </ion-list>
          <nav class="paginacion" aria-label="Páginas de solicitudes">
            <ion-button
              fill="outline"
              [disabled]="!vista.puedeConsultar() || vista.cargando() || !cursores().length"
              (click)="anterior()"
              >Anteriores</ion-button
            ><ion-button
              fill="outline"
              [disabled]="!vista.puedeConsultar() || vista.cargando() || !datos.siguiente_cursor"
              (click)="siguiente()"
              >Más antiguas</ion-button
            >
          </nav>
        </section>
        <section aria-labelledby="nueva-arco">
          <h2 id="nueva-arco">Registrar solicitud</h2>
          <p class="ayuda">
            Registra lo que recibió el negocio. No captures identificaciones ni datos sensibles. La
            fecha de respuesta se propone con veinte días de lunes a viernes; revisa los días no
            laborables aplicables.
          </p>
          @if (!vista.puedeEditar()) {
            <p class="aviso">Tu acceso actual permite solo consultar.</p>
          }
          <div class="campos">
            <ion-select
              label="Titular de los datos"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="captura().tipo"
              [disabled]="!editar()"
              (ionChange)="cambiar('tipo', $event.detail.value)"
              ><ion-select-option value="cliente">Cliente del negocio</ion-select-option
              ><ion-select-option value="usuario"
                >Mi usuario en esta empresa</ion-select-option
              ></ion-select
            >
            @if (captura().tipo === 'cliente') {
              <ion-input
                label="Buscar entre clientes cargados"
                labelPlacement="stacked"
                fill="outline"
                type="search"
                [value]="busqueda()"
                [disabled]="!editar()"
                (ionInput)="busqueda.set($event.detail.value ?? '')"
              />
              <ion-select
                label="Cliente"
                labelPlacement="stacked"
                fill="outline"
                interface="popover"
                [value]="captura().cliente_id"
                [disabled]="!editar()"
                (ionChange)="cambiar('cliente_id', $event.detail.value)"
              >
                @for (c of filtrados(); track c.id) {
                  <ion-select-option [value]="c.id">{{ c.nombre }}</ion-select-option>
                }
              </ion-select>
              <ion-button
                fill="outline"
                [disabled]="!vista.puedeConsultar() || cargandoClientes() || finClientes()"
                (click)="cargarClientes()"
                >{{
                  finClientes()
                    ? 'Clientes cargados'
                    : clientes().length
                      ? 'Cargar más clientes'
                      : 'Cargar clientes'
                }}</ion-button
              >
            }
            <ion-select
              label="Derecho solicitado"
              labelPlacement="stacked"
              fill="outline"
              interface="popover"
              [value]="captura().derecho"
              [disabled]="!editar()"
              (ionChange)="cambiar('derecho', $event.detail.value)"
            >
              @for (d of opcionesDerecho; track d.clave) {
                <ion-select-option [value]="d.clave">{{ d.nombre }}</ion-select-option>
              }
            </ion-select>
            <ion-input
              label="Nombre de quien solicita"
              labelPlacement="stacked"
              fill="outline"
              autocomplete="off"
              [maxlength]="200"
              [value]="captura().solicitante"
              [errorText]="errorCampo('solicitante')"
              [class.ion-invalid]="!!errorCampo('solicitante')"
              [class.ion-touched]="tocados().includes('solicitante')"
              (ionBlur)="tocar('solicitante')"
              [disabled]="!editar()"
              (ionInput)="cambiar('solicitante', $event.detail.value)"
            />
            <ion-input
              label="Medio para responder"
              labelPlacement="stacked"
              fill="outline"
              autocomplete="off"
              [maxlength]="254"
              [value]="captura().contacto"
              [errorText]="errorCampo('contacto')"
              [class.ion-invalid]="!!errorCampo('contacto')"
              [class.ion-touched]="tocados().includes('contacto')"
              (ionBlur)="tocar('contacto')"
              [disabled]="!editar()"
              (ionInput)="cambiar('contacto', $event.detail.value)"
            />
            <ion-textarea
              class="ancho"
              label="Qué solicita la persona"
              labelPlacement="stacked"
              fill="outline"
              [autoGrow]="true"
              [rows]="3"
              [maxlength]="10000"
              [value]="captura().descripcion"
              [errorText]="errorCampo('descripcion')"
              [class.ion-invalid]="!!errorCampo('descripcion')"
              [class.ion-touched]="tocados().includes('descripcion')"
              (ionBlur)="tocar('descripcion')"
              [disabled]="!editar()"
              (ionInput)="cambiar('descripcion', $event.detail.value)"
            />
          </div>
          <ion-button [disabled]="!vista.habilitado()" (click)="registrar()"
            >Registrar solicitud</ion-button
          >
        </section>
      } @else if (vista.cargando()) {
        <nu-esqueleto-lista [filas]="4" />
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
export class ArcoListaPage {
  readonly captura = signal<Record<keyof typeof VACIO, string>>({ ...VACIO });
  readonly tocados = signal<string[]>([]);
  readonly estado = signal<NonNullable<ArcoConsulta['estado']> | ''>('');
  readonly cursores = signal<Array<string | null>>([]);
  private cursor: string | null = null;
  readonly clientes = signal<Array<{ id: string; nombre: string }>>([]);
  readonly busqueda = signal('');
  readonly cargandoClientes = signal(false);
  private cursorClientes: string | null = null;
  readonly finClientes = signal(false);
  private readonly intento = signal<ArcoCrear | null>(null);
  readonly vista = new VistaPrivada(
    () => '/privacidad/solicitudes-arco',
    arcoListaSchema,
    () => this.limpiar(),
  );
  readonly derechos = DERECHOS;
  readonly estadosTexto = ESTADOS_ARCO;
  readonly estados = Object.entries(ESTADOS_ARCO).map(([clave, nombre]) => ({ clave, nombre }));
  readonly opcionesDerecho = Object.entries(DERECHOS).map(([clave, nombre]) => ({ clave, nombre }));
  readonly editar = computed(() => this.vista.habilitado() && !this.intento());
  readonly sucio = computed(() => JSON.stringify(this.captura()) !== JSON.stringify(VACIO));
  readonly filtrados = computed(() =>
    this.clientes().filter(
      (c) =>
        c.id === this.captura().cliente_id ||
        c.nombre.toLocaleLowerCase('es-MX').includes(this.busqueda().toLocaleLowerCase('es-MX')),
    ),
  );
  private limpiar() {
    this.captura.set({ ...VACIO });
    this.tocados.set([]);
    this.intento.set(null);
    this.clientes.set([]);
    this.busqueda.set('');
    this.cargandoClientes.set(false);
    this.cursorClientes = null;
    this.finClientes.set(false);
    this.cursores.set([]);
    this.cursor = null;
    this.estado.set('');
  }
  ionViewWillEnter() {
    this.vista.entrar();
  }
  ionViewWillLeave() {
    this.vista.salir();
  }
  cambiar(campo: keyof typeof VACIO, valor: unknown) {
    if (!this.editar() || typeof valor !== 'string') return;
    this.captura.update((c) => ({ ...c, [campo]: valor }));
  }
  tocar(campo: string) {
    this.tocados.update((c) => [...new Set([...c, campo])]);
  }
  errorCampo(campo: 'solicitante' | 'contacto' | 'descripcion') {
    return this.tocados().includes(campo) && !this.captura()[campo].trim()
      ? 'Completa este dato.'
      : '';
  }
  fecha(f: string) {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(f + 'T00:00:00Z'));
  }
  private async cargar(cursor: string | null = null) {
    const ok = await this.vista.cargar({
      limit: 50,
      ...(cursor ? { cursor } : {}),
      ...(this.estado() ? { estado: this.estado() } : {}),
    });
    if (ok) this.cursor = cursor;
    return ok;
  }
  async actualizar() {
    if (await this.cargar()) this.cursores.set([]);
  }
  async filtrar(v: unknown) {
    if (v !== '' && !Object.hasOwn(ESTADOS_ARCO, String(v))) return;
    this.estado.set(v as NonNullable<ArcoConsulta['estado']> | '');
    await this.actualizar();
  }
  async siguiente() {
    const s = this.vista.datos()?.siguiente_cursor,
      previo = this.cursor;
    if (s && (await this.cargar(s))) this.cursores.update((c) => [...c, previo]);
  }
  async anterior() {
    const c = this.cursores();
    if (c.length && (await this.cargar(c.at(-1) ?? null))) this.cursores.set(c.slice(0, -1));
  }
  async cargarClientes() {
    if (this.cargandoClientes() || this.finClientes()) return;
    const clave = this.vista.clave();
    this.cargandoClientes.set(true);
    const d = await this.vista.leer('/clientes', clientesListaRespuestaSchema, {
      limit: 50,
      ...(this.cursorClientes ? { cursor: this.cursorClientes } : {}),
    });
    if (this.vista.vigente(clave)) {
      if (d) {
        this.clientes.update((c) => [
          ...c,
          ...d.datos
            .filter((f) => !c.some((v) => v.id === f.id))
            .map((f) => ({ id: f.id, nombre: f.nombre })),
        ]);
        this.cursorClientes = d.siguiente_cursor;
        this.finClientes.set(!d.siguiente_cursor);
      }
      this.cargandoClientes.set(false);
    }
  }
  async registrar() {
    if (!this.vista.habilitado()) return;
    const c = this.captura(),
      p = this.vista.acceso.sesion()?.perfil;
    const e =
      this.intento() ??
      arcoCrearSchema.safeParse({
        id: crearId(),
        cliente_id: c.tipo === 'cliente' ? c.cliente_id : null,
        usuario_id: c.tipo === 'usuario' ? p?.usuario.id : null,
        derecho: c.derecho,
        solicitante: c.solicitante,
        contacto: c.contacto,
        descripcion: c.descripcion,
      });
    const entrada = 'success' in e ? (e.success ? e.data : null) : e;
    if (!entrada) {
      this.tocados.set(['solicitante', 'contacto', 'descripcion']);
      this.vista.error.set(
        'Elige el titular y completa el nombre, medio de respuesta y descripción.',
      );
      return;
    }
    if (
      !(await this.vista.confirmar(
        'Registrar solicitud',
        'Se registrará la solicitud recibida. No se enviarán mensajes ni se cambiarán datos del titular.',
      ))
    )
      return;
    this.intento.set(entrada);
    const d = await this.vista.escribir(
      'POST',
      '/privacidad/solicitudes-arco',
      arcoDetalleSchema,
      entrada,
      'Solicitud registrada. Revisa su fecha de respuesta.',
    );
    if (d) {
      this.captura.set({ ...VACIO });
      this.tocados.set([]);
      this.intento.set(null);
      await this.actualizar();
    }
  }
  async puedeSalir() {
    return (
      !this.vista.ocupado() &&
      (!this.sucio() ||
        this.vista.confirmar(
          'Descartar captura',
          'La captura no registrada se perderá al salir.',
          'Descartar captura',
        ))
    );
  }
}
