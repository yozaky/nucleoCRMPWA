import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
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
  IonToggle,
} from '@ionic/angular';
import { firstValueFrom } from 'rxjs';
import {
  authMensajeRespuestaSchema,
  invitacionCrearEntradaSchema,
  usuarioMembresiaActualizarEntradaSchema,
  usuarioMembresiaRespuestaSchema,
  usuariosListaRespuestaSchema,
  type UsuarioMembresiaActualizarEntrada,
} from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { ApiClient } from '../../core/api-client.js';
import { ApiError } from '../../core/api-error.js';
import { RedService } from '../../core/red.service.js';
import { SessionService } from '../../core/session.service.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';

type Miembro = ReturnType<typeof usuarioMembresiaRespuestaSchema.parse>;
type Rol = Miembro['rol'];
type Formulario = {
  rol: Rol;
  estado: Miembro['estado'];
  alcance_datos: 'todos' | 'propios';
  puede_cobrar: boolean;
};
type Editor = { tipo: 'invitacion' } | { tipo: 'miembro'; miembro: Miembro };
export const ROLES_EQUIPO = {
  dueno: 'Dueño o dueña',
  vendedor: 'Vendedor',
  caja_almacen: 'Caja o almacén',
  contador: 'Contador',
} as const;
const ESTADOS = {
  invitada: 'Invitada',
  activa: 'Activa',
  suspendida: 'Suspendida',
  baja: 'Baja',
} as const;

/** Conserva la versión leída y envía únicamente los campos que la persona cambió. */
export function cambiosMembresia(
  miembro: Miembro,
  formulario: Formulario,
): UsuarioMembresiaActualizarEntrada | null {
  const entrada: UsuarioMembresiaActualizarEntrada = { version: miembro.version };
  if (formulario.rol !== miembro.rol) entrada.rol = formulario.rol;
  if (formulario.estado !== miembro.estado && formulario.estado !== 'invitada')
    entrada.estado = formulario.estado;
  if (formulario.rol === 'vendedor') {
    if (miembro.rol !== 'vendedor' || formulario.alcance_datos !== miembro.alcance_datos)
      entrada.alcance_datos = formulario.alcance_datos;
    if (miembro.rol !== 'vendedor' || formulario.puede_cobrar !== miembro.puede_cobrar)
      entrada.puede_cobrar = formulario.puede_cobrar;
  }
  return Object.keys(entrada).length > 1
    ? usuarioMembresiaActualizarEntradaSchema.parse(entrada)
    : null;
}

@Component({
  selector: 'nu-equipo',
  imports: [
    FormsModule,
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
    IonToggle,
    EsqueletoListaComponent,
    CampoComponent,
    ControlCampoDirective,
  ],
  styleUrls: ['./administracion.css', './equipo.page.css'],
  template: `<ion-content
    ><main class="administracion">
      <header>
        <div>
          <a id="equipo-volver" routerLink="/ajustes">Volver a Ajustes</a>
          <h1>Equipo</h1>
          <p class="ayuda">Personas y permisos de tu negocio.</p>
        </div>
        @if (!editor()) {
          <ion-button id="equipo-invitar" [disabled]="!editable()" (click)="abrirInvitacion()"
            >Invitar persona</ion-button
          >
        }
      </header>
      @if (!red.enLinea() || !acceso.sesion()) {
        <p class="aviso" role="status">Conéctate para consultar y administrar el equipo.</p>
      } @else if (!editable()) {
        <p class="aviso" role="status">
          Tu suscripción permite consultar el equipo. Para hacer cambios, actualiza la suscripción.
        </p>
      }
      @if (aviso()) {
        <p class="aviso" role="status">{{ aviso() }}</p>
      }
      @if (editor(); as e) {
        <section class="formulario-equipo" aria-labelledby="equipo-editor-titulo">
          <h2 id="equipo-editor-titulo" #editorTitulo tabindex="-1">
            {{ e.tipo === 'invitacion' ? 'Invitar a tu negocio' : 'Administrar acceso' }}
          </h2>
          @if (e.tipo === 'miembro') {
            <p class="identidad">
              {{ e.miembro.usuario.nombre }}<br /><span class="ayuda">{{
                e.miembro.usuario.correo
              }}</span>
            </p>
          }
          <form (ngSubmit)="guardar()" novalidate [attr.aria-busy]="guardando()">
            @if (e.tipo === 'invitacion') {
              <nu-campo
                nombre="Correo de la persona"
                [obligatorio]="true"
                ayuda="Enviaremos a este correo un enlace para entrar al negocio. El enlace vence en siete días."
                ejemplo="nombre@ejemplo.mx"
              >
                <ion-input
                  nuControl
                  label="Correo de la persona"
                  labelPlacement="stacked"
                  fill="outline"
                  type="email"
                  inputmode="email"
                  autocomplete="email"
                  name="correo"
                  [required]="true"
                  [(ngModel)]="correo"
                  (ionBlur)="correoTocado = true"
                  [disabled]="guardando()"
                  [class.ion-invalid]="correoInvalido()"
                  [class.ion-touched]="correoTocado"
                  errorText="Escribe un correo electrónico válido."
                />
              </nu-campo>
            }
            <nu-campo
              nombre="Rol"
              [obligatorio]="true"
              ayuda="El rol define las acciones que puede realizar esta persona en el negocio."
            >
              <ion-select
                nuControl
                label="Rol"
                labelPlacement="stacked"
                fill="outline"
                interface="popover"
                name="rol"
                [(ngModel)]="formulario.rol"
                [disabled]="guardando()"
                (ionChange)="cambioRol()"
              >
                @for (rol of rolesDisponibles(e); track rol) {
                  <ion-select-option
                    [value]="rol"
                    [disabled]="
                      rol === 'contador' &&
                      !contadorDisponible() &&
                      !(e.tipo === 'miembro' && e.miembro.rol === 'contador')
                    "
                    >{{ roles[rol] }}</ion-select-option
                  >
                }
              </ion-select>
            </nu-campo>
            <p class="ayuda" aria-live="polite">{{ descripciones[formulario.rol] }}</p>
            @if (!contadorDisponible()) {
              <p class="ayuda">
                El rol Contador requiere la capacidad de invitar contador en tu suscripción.
              </p>
            }
            @if (e.tipo === 'miembro') {
              <nu-campo
                nombre="Estado del acceso"
                [obligatorio]="true"
                ayuda="Suspender o dar de baja cierra las sesiones de esta persona en el negocio."
              >
                <ion-select
                  nuControl
                  label="Estado del acceso"
                  labelPlacement="stacked"
                  fill="outline"
                  interface="popover"
                  name="estado"
                  [(ngModel)]="formulario.estado"
                  [disabled]="guardando()"
                >
                  @if (e.miembro.estado === 'invitada') {
                    <ion-select-option value="invitada" [disabled]="true"
                      >Invitada</ion-select-option
                    >
                  }
                  <ion-select-option value="activa">Activa</ion-select-option
                  ><ion-select-option value="suspendida">Suspendida</ion-select-option
                  ><ion-select-option value="baja">Baja</ion-select-option>
                </ion-select>
              </nu-campo>
              @if (formulario.rol === 'vendedor') {
                <nu-campo
                  nombre="Datos que puede consultar"
                  [obligatorio]="true"
                  ayuda="Elige si el vendedor puede consultar solo los registros bajo su responsabilidad o también los de otras personas del negocio."
                >
                  <ion-select
                    nuControl
                    label="Datos que puede consultar"
                    labelPlacement="stacked"
                    fill="outline"
                    interface="popover"
                    name="alcance"
                    [(ngModel)]="formulario.alcance_datos"
                    [disabled]="guardando()"
                    ><ion-select-option value="propios">Solo los propios</ion-select-option
                    ><ion-select-option value="todos"
                      >Todos los del negocio</ion-select-option
                    ></ion-select
                  >
                </nu-campo>
                <ion-item lines="none"
                  ><ion-toggle
                    name="cobrar"
                    [(ngModel)]="formulario.puede_cobrar"
                    [disabled]="guardando()"
                    >Permitir registrar cobros</ion-toggle
                  ></ion-item
                >
              }
            } @else if (formulario.rol === 'vendedor') {
              <p class="ayuda">
                El vendedor inicia con datos propios y sin permiso de cobro. Puedes ajustar su
                acceso cuando acepte.
              </p>
            }
            @if (errorFormulario()) {
              <p class="error" role="alert">{{ errorFormulario() }}</p>
            }
            @if (conflicto()) {
              <ion-button
                id="equipo-recargar-edicion"
                fill="outline"
                [disabled]="guardando()"
                (click)="recargarEdicion()"
                >Descartar propuesta y actualizar lista</ion-button
              >
            }
            <div class="acciones-formulario">
              <ion-button
                id="equipo-guardar"
                type="submit"
                [disabled]="guardando() || !editable() || conflicto()"
                >{{
                  guardando()
                    ? 'Guardando…'
                    : e.tipo === 'invitacion'
                      ? 'Enviar invitación'
                      : 'Guardar acceso'
                }}</ion-button
              >
              <ion-button
                id="equipo-cancelar"
                fill="outline"
                [disabled]="guardando()"
                (click)="cancelar()"
                >Volver al equipo</ion-button
              >
            </div>
          </form>
        </section>
      } @else {
        <form class="filtros-equipo" (ngSubmit)="buscar()" novalidate>
          <ion-input
            label="Buscar por nombre o correo"
            labelPlacement="stacked"
            fill="outline"
            type="search"
            name="busqueda"
            maxlength="100"
            [(ngModel)]="busqueda"
          />
          <ion-select
            label="Estado"
            labelPlacement="stacked"
            fill="outline"
            interface="popover"
            name="filtro-estado"
            [(ngModel)]="estadoFiltro"
            ><ion-select-option value="">Todos</ion-select-option>
            @for (estado of estadosLista; track estado) {
              <ion-select-option [value]="estado">{{ estados[estado] }}</ion-select-option>
            }
          </ion-select>
          <ion-button
            id="equipo-buscar"
            fill="outline"
            type="submit"
            [disabled]="cargando() || !red.enLinea()"
            >Buscar</ion-button
          >
          <ion-button
            id="equipo-actualizar"
            fill="clear"
            [disabled]="cargando() || !red.enLinea()"
            (click)="actualizar()"
            >Sincronizar</ion-button
          >
        </form>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        @if (cargando()) {
          <nu-esqueleto-lista />
        }
        @if (!cargando() && !error() && red.enLinea() && acceso.sesion()) {
          <p class="ayuda" role="status">
            {{ filas().length }}
            {{ filas().length === 1 ? 'persona en esta página' : 'personas en esta página' }}
          </p>
          @if (filas().length) {
            <div class="tabla-equipo">
              <table>
                <caption>
                  Accesos al negocio. Orden por página.
                </caption>
                <thead>
                  <tr>
                    @for (col of columnas; track col.clave) {
                      <th
                        scope="col"
                        [attr.aria-sort]="
                          orden() === col.clave
                            ? descendente()
                              ? 'descending'
                              : 'ascending'
                            : 'none'
                        "
                      >
                        <button type="button" (click)="ordenar(col.clave)">
                          {{ col.nombre
                          }}{{ orden() === col.clave ? (descendente() ? ' (Z-A)' : ' (A-Z)') : '' }}
                        </button>
                      </th>
                    }
                    <th scope="col">Datos</th>
                    <th scope="col">Acceso</th>
                  </tr>
                </thead>
                <tbody>
                  @for (m of ordenadas(); track m.id) {
                    <tr>
                      <td>
                        <strong>{{ m.usuario.nombre }}{{ esPropia(m) ? ' (Tú)' : '' }}</strong
                        ><span class="correo">{{ m.usuario.correo }}</span>
                      </td>
                      <td>{{ roles[m.rol] }}</td>
                      <td>
                        <span class="estado">{{ estados[m.estado] }}</span>
                      </td>
                      <td>{{ alcance(m) }}</td>
                      <td>
                        <ion-button
                          [id]="'equipo-editar-' + m.id"
                          size="small"
                          fill="outline"
                          [disabled]="!editable()"
                          (click)="editar(m)"
                          [attr.aria-label]="'Administrar acceso de ' + m.usuario.nombre"
                          >Administrar</ion-button
                        >
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <ion-list class="lista-equipo" lines="full">
              @for (m of ordenadas(); track m.id) {
                <ion-item
                  ><span class="iniciales" slot="start" aria-hidden="true">{{
                    iniciales(m.usuario.nombre)
                  }}</span
                  ><ion-label
                    ><h2>{{ m.usuario.nombre }}{{ esPropia(m) ? ' (Tú)' : '' }}</h2>
                    <p>{{ m.usuario.correo }}</p>
                    <p>{{ roles[m.rol] }} · {{ estados[m.estado] }}</p>
                    <p>{{ alcance(m) }}</p>
                    <ion-button
                      [id]="'equipo-movil-editar-' + m.id"
                      fill="outline"
                      size="small"
                      [disabled]="!editable()"
                      (click)="editar(m)"
                      [attr.aria-label]="'Administrar acceso de ' + m.usuario.nombre"
                      >Administrar</ion-button
                    ></ion-label
                  ></ion-item
                >
              }
            </ion-list>
          } @else {
            <p>No hay personas con estos filtros. Cambia la búsqueda para revisar otros accesos.</p>
          }
          <nav class="paginacion-equipo" aria-label="Páginas del equipo">
            <ion-button
              id="equipo-anterior"
              fill="outline"
              [disabled]="cursores().length === 1"
              (click)="anterior()"
              >Anterior</ion-button
            ><span>Página {{ cursores().length }}</span
            ><ion-button
              id="equipo-siguiente"
              fill="outline"
              [disabled]="!siguiente()"
              (click)="avanzar()"
              >Siguiente</ion-button
            >
          </nav>
        }
      }
      <ion-alert
        [isOpen]="dialogo() !== null"
        [header]="dialogo()?.titulo"
        [message]="dialogo()?.mensaje"
        [buttons]="botonesDialogo()"
        (didDismiss)="cerrarDialogo($event)"
      /></main
  ></ion-content>`,
})
export class EquipoPage {
  readonly acceso = inject(AccesoService);
  readonly red = inject(RedService);
  private readonly api = inject(ApiClient);
  private readonly sesion = inject(SessionService);
  private readonly router = inject(Router);
  private readonly titulo = viewChild<ElementRef<HTMLElement>>('editorTitulo');
  readonly roles = ROLES_EQUIPO;
  readonly estados = ESTADOS;
  readonly estadosLista = ['activa', 'invitada', 'suspendida', 'baja'] as const;
  readonly descripciones = {
    dueno: 'Administra el negocio, sus datos y el acceso del equipo.',
    vendedor:
      'Registra clientes, cotizaciones y ventas; el alcance y los cobros son configurables.',
    caja_almacen: 'Emite ventas, registra cobros y administra existencias.',
    contador: 'Consulta y exporta información; no registra operaciones.',
  };
  readonly columnas = [
    { clave: 'nombre', nombre: 'Persona' },
    { clave: 'rol', nombre: 'Rol' },
    { clave: 'estado', nombre: 'Estado' },
  ] as const;
  readonly orden = signal<'nombre' | 'rol' | 'estado'>('nombre');
  readonly descendente = signal(false);
  readonly filas = signal<Miembro[]>([]);
  readonly siguiente = signal<string | null>(null);
  readonly cursores = signal<(string | null)[]>([null]);
  private readonly filtro = signal({ q: '', estado: '' });
  private readonly revision = signal(0);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly errorFormulario = signal('');
  readonly conflicto = signal(false);
  readonly guardando = signal(false);
  readonly editor = signal<Editor | null>(null);
  readonly editable = computed(
    () =>
      this.red.enLinea() &&
      this.acceso.permite({ permiso: 'usuarios.administrar', escritura: true }),
  );
  readonly contadorDisponible = computed(
    () => this.acceso.sesion()?.suscripcion.capacidades.includes('contador') ?? false,
  );
  readonly ordenadas = computed(() =>
    [...this.filas()].sort((a, b) => {
      const k = this.orden();
      const valor = (m: Miembro) =>
        k === 'nombre'
          ? m.usuario.nombre
          : k === 'rol'
            ? this.roles[m.rol]
            : this.estados[m.estado];
      return valor(a).localeCompare(valor(b), 'es-MX') * (this.descendente() ? -1 : 1);
    }),
  );
  busqueda = '';
  estadoFiltro = '';
  correo = '';
  correoTocado = false;
  formulario: Formulario = {
    rol: 'vendedor',
    estado: 'activa',
    alcance_datos: 'propios',
    puede_cobrar: false,
  };
  readonly dialogo = signal<{ titulo: string; mensaje: string; verbo: string } | null>(null);
  private resolver: ((valor: boolean) => void) | null = null;
  readonly botonesDialogo = computed(() => [
    { text: 'Volver', role: 'cancel' },
    { text: this.dialogo()?.verbo ?? 'Guardar acceso', role: 'destructive' },
  ]);
  constructor() {
    inject(DestroyRef).onDestroy(() => this.resolver?.(false));
    effect(() => {
      this.acceso.sesion();
      untracked(() => {
        this.cursores.set([null]);
        this.filtro.set({ q: '', estado: '' });
        this.busqueda = '';
        this.estadoFiltro = '';
        this.editor.set(null);
        this.correo = '';
        this.errorFormulario.set('');
        this.aviso.set('');
        this.guardando.set(false);
        this.dialogo.set(null);
        this.resolver?.(false);
        this.resolver = null;
      });
    });
    effect((limpiar) => {
      const contexto = this.acceso.sesion(),
        enLinea = this.red.enLinea(),
        filtro = this.filtro(),
        cursor = this.cursores().at(-1);
      this.revision();
      this.filas.set([]);
      this.siguiente.set(null);
      this.error.set('');
      this.cargando.set(false);
      if (
        !contexto ||
        !enLinea ||
        !this.acceso.permite({ permiso: 'usuarios.administrar', consulta: true })
      )
        return;
      this.cargando.set(true);
      const consulta = this.api
        .request('GET', '/usuarios', usuariosListaRespuestaSchema, {
          silenciosa: true,
          params: {
            limit: 50,
            ...(filtro.q ? { q: filtro.q } : {}),
            ...(filtro.estado ? { estado: filtro.estado } : {}),
            ...(cursor ? { cursor } : {}),
          },
        })
        .subscribe({
          next: (d) => {
            if (this.acceso.sesion() !== contexto) return;
            this.filas.set(d.datos);
            this.siguiente.set(d.siguiente_cursor);
            this.cargando.set(false);
          },
          error: (e: unknown) => {
            if (this.acceso.sesion() !== contexto) return;
            this.error.set(
              e instanceof ApiError
                ? e.message
                : 'No se pudo consultar el equipo. Vuelve a intentar.',
            );
            this.cargando.set(false);
          },
        });
      limpiar(() => consulta.unsubscribe());
    });
    effect(() => {
      if (this.editor() && this.titulo()) this.titulo()?.nativeElement.focus();
    });
  }
  buscar() {
    this.cursores.set([null]);
    this.filtro.set({ q: this.busqueda.trim(), estado: this.estadoFiltro });
  }
  actualizar() {
    this.cursores.set([null]);
    this.revision.update((n) => n + 1);
  }
  anterior() {
    this.cursores.update((c) => c.slice(0, -1));
  }
  avanzar() {
    const c = this.siguiente();
    if (c) this.cursores.update((v) => [...v, c]);
  }
  ordenar(clave: 'nombre' | 'rol' | 'estado') {
    if (this.orden() === clave) this.descendente.update((v) => !v);
    else {
      this.orden.set(clave);
      this.descendente.set(false);
    }
  }
  iniciales(nombre: string) {
    return nombre
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toLocaleUpperCase('es-MX');
  }
  esPropia(m: Miembro) {
    return this.acceso.sesion()?.perfil.membresia.id === m.id;
  }
  alcance(m: Miembro) {
    return m.rol === 'vendedor'
      ? `${m.alcance_datos === 'propios' ? 'Datos propios' : 'Todos los datos'} · ${m.puede_cobrar ? 'Con cobros' : 'Sin cobros'}`
      : m.rol === 'contador'
        ? 'Consulta y exportación'
        : 'Según su rol';
  }
  rolesDisponibles(e: Editor): Rol[] {
    return e.tipo === 'invitacion'
      ? ['vendedor', 'caja_almacen', 'contador']
      : ['dueno', 'vendedor', 'caja_almacen', 'contador'];
  }
  correoInvalido() {
    return (
      this.correoTocado &&
      !invitacionCrearEntradaSchema.safeParse({ correo: this.correo, rol: 'vendedor' }).success
    );
  }
  abrirInvitacion() {
    if (!this.editable()) return;
    this.correo = '';
    this.correoTocado = false;
    this.formulario = {
      rol: 'vendedor',
      estado: 'activa',
      alcance_datos: 'propios',
      puede_cobrar: false,
    };
    this.prepararEditor({ tipo: 'invitacion' });
  }
  editar(miembro: Miembro) {
    if (!this.editable()) return;
    this.formulario = {
      rol: miembro.rol,
      estado: miembro.estado,
      alcance_datos: miembro.alcance_datos,
      puede_cobrar: miembro.puede_cobrar,
    };
    this.prepararEditor({ tipo: 'miembro', miembro });
  }
  private prepararEditor(e: Editor) {
    this.errorFormulario.set('');
    this.conflicto.set(false);
    this.aviso.set('');
    this.editor.set(e);
  }
  cambioRol() {
    if (this.formulario.rol === 'vendedor' && this.editor()?.tipo === 'miembro') {
      const e = this.editor();
      if (e?.tipo === 'miembro' && e.miembro.rol !== 'vendedor') {
        this.formulario.alcance_datos = 'propios';
        this.formulario.puede_cobrar = false;
      }
    }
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
    const e = this.editor();
    const sucio =
      e?.tipo === 'invitacion'
        ? !!this.correo.trim() || this.formulario.rol !== 'vendedor'
        : e?.tipo === 'miembro' && !!cambiosMembresia(e.miembro, this.formulario);
    return (
      !sucio ||
      this.confirmar(
        'Descartar cambios del equipo',
        'Los datos que no guardaste se perderán.',
        'Descartar cambios',
      )
    );
  }
  async cancelar() {
    if (await this.puedeSalir()) {
      this.editor.set(null);
      this.errorFormulario.set('');
    }
  }
  async recargarEdicion() {
    if (await this.puedeSalir()) {
      this.editor.set(null);
      this.actualizar();
    }
  }
  async guardar() {
    const e = this.editor(),
      contexto = this.acceso.sesion();
    if (!e || !contexto || !this.editable() || this.guardando() || this.conflicto()) return;
    this.errorFormulario.set('');
    this.correoTocado = true;
    const invitacion =
      e.tipo === 'invitacion'
        ? invitacionCrearEntradaSchema.safeParse({ correo: this.correo, rol: this.formulario.rol })
        : null;
    if (invitacion && !invitacion.success) {
      this.errorFormulario.set('Revisa el correo y el rol de la invitación.');
      return;
    }
    const cambios = e.tipo === 'miembro' ? cambiosMembresia(e.miembro, this.formulario) : null;
    if (e.tipo === 'miembro' && !cambios) {
      this.errorFormulario.set('No hay cambios para guardar.');
      return;
    }
    if (
      e.tipo === 'miembro' &&
      (cambios?.rol || cambios?.estado) &&
      !(await this.confirmar(
        'Cambiar acceso al negocio',
        `Se guardará el rol ${this.roles[this.formulario.rol]} y el estado ${this.estados[this.formulario.estado]}. Suspender o dar de baja cierra sus sesiones.`,
        this.formulario.estado === 'suspendida'
          ? 'Suspender acceso'
          : this.formulario.estado === 'baja'
            ? 'Dar de baja acceso'
            : 'Cambiar acceso',
      ))
    )
      return;
    if (this.acceso.sesion() !== contexto || !this.editable() || this.editor() !== e) return;
    this.guardando.set(true);
    try {
      if (invitacion?.success) {
        const r = await firstValueFrom(
          this.api.request('POST', '/invitaciones', authMensajeRespuestaSchema, {
            body: invitacion.data,
            silenciosa: true,
          }),
        );
        if (this.acceso.sesion() !== contexto) return;
        this.aviso.set(r.mensaje);
      } else if (e.tipo === 'miembro' && cambios) {
        await firstValueFrom(
          this.api.request('PATCH', '/usuarios/' + e.miembro.id, usuarioMembresiaRespuestaSchema, {
            body: cambios,
            silenciosa: true,
          }),
        );
        if (this.acceso.sesion() !== contexto) return;
        if (this.esPropia(e.miembro)) {
          this.editor.set(null);
          try {
            // Fuerza la rotación: el JWT anterior todavía contiene el rol que se acaba de cambiar.
            await this.sesion.renovar(this.sesion.tokenActual());
          } catch {
            // El servidor revoca el refresh al suspender o dar de baja la membresía propia.
          }
          this.guardando.set(false);
          await this.router.navigateByUrl(
            this.acceso.sesion() || this.acceso.local() ? '/inicio' : '/acceso',
          );
          return;
        }
        this.aviso.set('Acceso actualizado.');
      }
      this.editor.set(null);
      this.correo = '';
      this.actualizar();
    } catch (error) {
      if (this.acceso.sesion() !== contexto) return;
      this.conflicto.set(error instanceof ApiError && error.code === 'VERSION_CONFLICT');
      this.errorFormulario.set(
        error instanceof ApiError
          ? error.code === 'LIMITE_DEL_PLAN'
            ? 'Se alcanzó el límite de usuarios del plan. Revisa Plan y uso antes de invitar o reactivar otro acceso.'
            : error.code === 'VERSION_CONFLICT'
              ? 'Otra persona cambió este acceso. Descarta tu propuesta y actualiza la lista antes de editar otra vez.'
              : error.message
          : 'No se pudo confirmar el cambio. Actualiza la lista antes de volver a intentar.',
      );
    } finally {
      if (this.acceso.sesion() === contexto) this.guardando.set(false);
    }
  }
}
