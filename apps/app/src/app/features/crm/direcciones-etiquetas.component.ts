import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
  IonAlert,
  IonButton,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular';
import { etiquetaCrearSchema, type DireccionCrearEntrada } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import {
  DireccionesEtiquetasCliente,
  type DireccionLista,
  type EtiquetaAsignada,
  type PaginaRelaciones,
} from '../../data/direcciones-etiquetas-cliente.js';
import { ErrorEdicionCliente } from '../../data/editor-clientes.js';
import { ErrorEscrituraLocal } from '../../data/repositorio-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { validarCampo } from '../acceso/formulario-acceso.js';
import { DireccionFormularioComponent } from './direccion-formulario.component.js';

@Component({
  selector: 'nu-direcciones-etiquetas',
  imports: [
    ReactiveFormsModule,
    IonAlert,
    IonButton,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonSelect,
    IonSelectOption,
    EsqueletoListaComponent,
    DireccionFormularioComponent,
  ],
  templateUrl: './direcciones-etiquetas.component.html',
  styleUrl: './direcciones-etiquetas.component.css',
  host: { '[attr.aria-busy]': 'cargando()' },
})
export class DireccionesEtiquetasComponent {
  readonly clienteId = input.required<string>();
  readonly editable = input(false);
  readonly editandoCambio = output<boolean>();
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  readonly formulario = viewChild(DireccionFormularioComponent);
  readonly edicion = signal<{ anterior: DireccionLista | null } | null>(null);
  readonly pagina = signal<PaginaRelaciones | null>(null);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly busqueda = signal('');
  readonly seleccion = signal('');
  readonly cursoresDireccion = signal<readonly (string | null)[]>([null]);
  readonly cursoresCatalogo = signal<readonly (string | null)[]>([null]);
  readonly cursoresAsignadas = signal<readonly (string | null)[]>([null]);
  readonly nuevaEtiqueta = new FormControl('', {
    nonNullable: true,
    validators: validarCampo(etiquetaCrearSchema.shape.nombre),
  });
  readonly textoEtiqueta = toSignal(this.nuevaEtiqueta.valueChanges, { initialValue: '' });
  readonly puedeCrear = computed(
    () =>
      this.editable() &&
      this.acceso
        .sesion()
        ?.perfil.permisos.some((p) => p.clave === 'clientes.editar' && p.alcance === 'todos') ===
        true,
  );
  readonly dialogo = signal<{ titulo: string; mensaje: string; verbo: string } | null>(null);
  readonly botones = computed(() => [
    { text: 'Seguir aquí', role: 'cancel' },
    { text: this.dialogo()?.verbo ?? 'Descartar cambios', role: 'destructive' },
  ]);
  private resolver: ((valor: boolean) => void) | null = null;
  private servicio: DireccionesEtiquetasCliente | null = null;
  private claveAcceso = '';
  constructor() {
    effect(() => this.editandoCambio.emit(!!this.edicion() || !!this.textoEtiqueta().trim()));
    effect((limpiar) => {
      const id = this.clienteId();
      const consulta = {
        direccion: this.cursoresDireccion().at(-1) ?? null,
        catalogo: this.cursoresCatalogo().at(-1) ?? null,
        asignadas: this.cursoresAsignadas().at(-1) ?? null,
        busqueda: this.busqueda(),
      };
      const sesion = this.acceso.sesion();
      const clave = JSON.stringify({
        id,
        usuario: sesion?.perfil.usuario.id,
        empresa: sesion?.perfil.empresa.id,
        membresia: sesion?.perfil.membresia,
        permisos: sesion?.perfil.permisos,
        capacidades: sesion?.suscripcion.capacidades,
        modo: sesion?.suscripcion.modo,
        limites: sesion
          ? Object.entries(sesion.suscripcion.limites).map(([k, v]) => [k, v.maximo])
          : [],
        local: this.acceso.local(),
      });
      let vigente = true;
      let retirar: (() => void) | undefined;
      this.cargando.set(true);
      if (clave !== this.claveAcceso) {
        this.pagina.set(null);
        this.claveAcceso = clave;
      }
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
          const servicio = new DireccionesEtiquetasCliente(datos, this.acceso, id);
          this.servicio = servicio;
          retirar = servicio.observar(
            consulta,
            (pagina) => {
              if (vigente) {
                this.pagina.set(pagina);
                this.cargando.set(false);
              }
            },
            () => {
              if (vigente) {
                this.cargando.set(false);
                this.pagina.set(null);
                this.error.set(
                  'No se pudieron leer las direcciones y etiquetas. Vuelve a abrir el cliente.',
                );
              }
            },
          );
        })
        .catch(() => {
          if (vigente) {
            this.cargando.set(false);
            this.pagina.set(null);
            this.error.set(
              'No se pudieron abrir las direcciones y etiquetas. Vuelve a abrir el cliente.',
            );
          }
        });
    });
  }
  private confirmar(titulo: string, mensaje: string, verbo: string) {
    if (this.resolver) return Promise.resolve(false);
    this.dialogo.set({ titulo, mensaje, verbo });
    return new Promise<boolean>((r) => {
      this.resolver = r;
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
      (this.formulario()?.formulario.dirty ||
        (this.nuevaEtiqueta.dirty && this.nuevaEtiqueta.value.trim())) &&
      !(await this.confirmar(
        'Descartar cambios del cliente',
        'Los datos de dirección o etiqueta que no guardaste se perderán.',
        'Descartar cambios',
      ))
    )
      return false;
    this.edicion.set(null);
    this.nuevaEtiqueta.reset('');
    return true;
  }
  async editarDireccion(anterior: DireccionLista | null) {
    if (this.editable() && (await this.puedeSalir())) {
      this.error.set('');
      this.aviso.set('');
      this.edicion.set({ anterior });
    }
  }
  async cancelarDireccion() {
    await this.puedeSalir();
  }
  private async ejecutar(accion: () => Promise<unknown>, mensaje: string) {
    if (this.guardando() || !this.editable()) return;
    this.guardando.set(true);
    this.nuevaEtiqueta.disable({ emitEvent: false });
    this.error.set('');
    try {
      await accion();
      this.aviso.set(mensaje);
      this.edicion.set(null);
      this.nuevaEtiqueta.reset('');
      this.seleccion.set('');
    } catch (e) {
      this.error.set(
        e instanceof ErrorEdicionCliente || e instanceof ErrorEscrituraLocal
          ? e.message
          : 'No se pudo guardar. Revisa el espacio del dispositivo y vuelve a intentar.',
      );
    } finally {
      this.guardando.set(false);
      this.nuevaEtiqueta.enable({ emitEvent: false });
    }
  }
  async guardarDireccion(entrada: DireccionCrearEntrada) {
    const servicio = this.servicio;
    if (servicio)
      await this.ejecutar(
        () => servicio.guardarDireccion(entrada, this.edicion()?.anterior ?? null),
        'Dirección guardada en este dispositivo. Se enviará cuando haya conexión.',
      );
  }
  async borrarDireccion(fila: DireccionLista) {
    const servicio = this.servicio;
    if (
      servicio &&
      this.editable() &&
      (await this.confirmar(
        'Eliminar dirección',
        'Se retirará esta dirección del cliente. El cambio se enviará cuando haya conexión.',
        'Eliminar dirección',
      ))
    )
      await this.ejecutar(
        () => servicio.borrarDireccion(fila),
        'Dirección eliminada en este dispositivo.',
      );
  }
  async asignar() {
    const servicio = this.servicio;
    const id = this.seleccion();
    if (servicio && id)
      await this.ejecutar(
        () => servicio.asignarEtiqueta(id),
        'Etiqueta asignada en este dispositivo. Se enviará cuando haya conexión.',
      );
  }
  async crearEtiqueta() {
    this.nuevaEtiqueta.markAsTouched();
    const servicio = this.servicio;
    const nombre = this.nuevaEtiqueta.value;
    if (servicio && this.nuevaEtiqueta.valid && this.puedeCrear())
      await this.ejecutar(
        () => servicio.crearYAsignar(nombre),
        'Etiqueta creada y asignada en este dispositivo. Se enviará cuando haya conexión.',
      );
  }
  async quitar(fila: EtiquetaAsignada) {
    const servicio = this.servicio;
    if (
      servicio &&
      this.editable() &&
      (await this.confirmar(
        'Quitar etiqueta del cliente',
        'La etiqueta seguirá en el catálogo del negocio. El cambio se enviará cuando haya conexión.',
        'Quitar etiqueta',
      ))
    )
      await this.ejecutar(
        () => servicio.quitarEtiqueta(fila),
        'Etiqueta retirada de este cliente en el dispositivo.',
      );
  }
  buscar(evento: CustomEvent<{ value?: string | null }>) {
    this.busqueda.set(evento.detail.value ?? '');
    this.cursoresCatalogo.set([null]);
    this.cursoresAsignadas.set([null]);
    this.seleccion.set('');
  }
  elegir(evento: CustomEvent<{ value: unknown }>) {
    if (typeof evento.detail.value === 'string') this.seleccion.set(evento.detail.value);
  }
  avanzar(tipo: 'direccion' | 'catalogo' | 'asignadas') {
    const p = this.pagina();
    const siguiente =
      tipo === 'direccion'
        ? p?.siguienteDireccion
        : tipo === 'catalogo'
          ? p?.siguienteCatalogo
          : p?.siguienteAsignadas;
    const cursores = this.cursores(tipo);
    if (siguiente) cursores.update((c) => [...c, siguiente]);
    if (tipo === 'catalogo') this.seleccion.set('');
  }
  retroceder(tipo: 'direccion' | 'catalogo' | 'asignadas') {
    const c = this.cursores(tipo);
    if (c().length > 1) c.update((v) => v.slice(0, -1));
    if (tipo === 'catalogo') this.seleccion.set('');
  }
  private cursores(tipo: 'direccion' | 'catalogo' | 'asignadas') {
    return tipo === 'direccion'
      ? this.cursoresDireccion
      : tipo === 'catalogo'
        ? this.cursoresCatalogo
        : this.cursoresAsignadas;
  }
  textoDireccion(fila: DireccionLista) {
    const d = fila.datos;
    return [
      d.calle,
      d.num_exterior,
      d.num_interior ? `Interior ${d.num_interior}` : null,
      d.colonia,
      d.municipio,
      d.estado,
      d.cp ? `CP ${d.cp}` : null,
    ]
      .filter(Boolean)
      .join(', ');
  }
}
