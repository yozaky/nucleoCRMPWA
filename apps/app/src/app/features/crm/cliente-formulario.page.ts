import { CampoTelefonoComponent } from '../../shared/campo-telefono.component.js';
import { CampoComponent, ControlCampoDirective } from '../../shared/campo.component.js';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { IonButton, IonAlert, IonContent, IonIcon, IonInput, IonToggle } from '@ionic/angular';
import { clienteCrearSchema, idSchema, type Cliente } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import {
  EditorClientes,
  ErrorEdicionCliente,
  type ClienteEdicion,
} from '../../data/editor-clientes.js';
import { ErrorEscrituraLocal } from '../../data/repositorio-local.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { FORMULARIO_MODAL } from '../../shared/modal-formulario.service.js';
import { validarCampo } from '../acceso/formulario-acceso.js';

function textoOpcional(esquema: { safeParse(v: unknown): { success: boolean } }) {
  return validarCampo({
    safeParse: (v) => esquema.safeParse(typeof v === 'string' ? v.trim() || null : v),
  });
}
@Component({
  selector: 'nu-cliente-formulario',
  imports: [
    ReactiveFormsModule,
    CampoTelefonoComponent,
    CampoComponent,
    ControlCampoDirective,
    RouterLink,
    IonButton,
    IonAlert,
    IonContent,
    IonIcon,
    IonInput,
    IonToggle,
    EsqueletoListaComponent,
  ],
  templateUrl: './cliente-formulario.page.html',
  styleUrl: './cliente-formulario.page.css',
})
export class ClienteFormularioPage {
  private readonly acceso = inject(AccesoService);
  private readonly derechos = computed(() => {
    const sesion = this.acceso.sesion();
    return JSON.stringify({
      usuario: sesion?.perfil.usuario.id,
      empresa: sesion?.perfil.empresa.id,
      membresia: sesion?.perfil.membresia,
      permisos: sesion?.perfil.permisos,
      capacidades: sesion?.suscripcion.capacidades,
      modo: sesion?.suscripcion.modo,
      limites: sesion
        ? Object.entries(sesion.suscripcion.limites).map(([k, v]) => [k, v.maximo])
        : [],
      local: !!this.acceso.local(),
    });
  });
  readonly modalCtx = inject(FORMULARIO_MODAL, { optional: true });
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly ruta = inject(ActivatedRoute, { optional: true });
  private readonly idRuta = this.ruta
    ? toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
        initialValue: this.ruta.snapshot.paramMap.get('id'),
      })
    : signal<string | null>(null);
  readonly id = computed(() => (this.modalCtx ? (this.modalCtx.id ?? null) : this.idRuta()));
  readonly cargando = signal(true);
  readonly contactoRetirado = signal(false);
  readonly guardando = signal(false);
  readonly guardado = signal(false);
  readonly error = signal('');
  readonly errorValidacion = signal('');
  readonly pestanaModal = signal<'esencial' | 'credito'>('esencial');
  readonly confirmarDescarte = signal(false);
  readonly botonesDescarte = [
    { text: 'Seguir editando', role: 'cancel' },
    { text: 'Descartar cambios', role: 'destructive' },
  ];
  private salida: Promise<boolean> | null = null;
  private resolverSalida: ((permitir: boolean) => void) | null = null;
  private editor: EditorClientes | null = null;
  private anterior: ClienteEdicion | null = null;
  private revision = 0;
  private destruido = false;
  readonly formulario = new FormGroup({
    tipo: new FormControl<Cliente['tipo']>('persona', {
      nonNullable: true,
      validators: validarCampo(clienteCrearSchema.shape.tipo),
    }),
    nombre: new FormControl('', {
      nonNullable: true,
      validators: validarCampo(clienteCrearSchema.shape.nombre),
    }),
    razon_social: new FormControl('', {
      nonNullable: true,
      validators: textoOpcional(clienteCrearSchema.shape.razon_social),
    }),
    correo: new FormControl('', {
      nonNullable: true,
      validators: textoOpcional(clienteCrearSchema.shape.correo),
    }),
    telefono: new FormControl('', {
      nonNullable: true,
      validators: textoOpcional(clienteCrearSchema.shape.telefono),
    }),
    whatsapp: new FormControl('', {
      nonNullable: true,
      validators: textoOpcional(clienteCrearSchema.shape.whatsapp),
    }),
    ciclo: new FormControl<Cliente['ciclo']>('cliente', {
      nonNullable: true,
      validators: validarCampo(clienteCrearSchema.shape.ciclo),
    }),
    limite_credito: new FormControl('', {
      nonNullable: true,
      validators: textoOpcional(clienteCrearSchema.shape.limite_credito),
    }),
    dias_credito: new FormControl('0', {
      nonNullable: true,
      validators: validarCampo({
        safeParse: (v) =>
          clienteCrearSchema.shape.dias_credito.safeParse(
            typeof v === 'string' && /^\d+$/u.test(v) ? Number(v) : NaN,
          ),
      }),
    }),
    acepta_contacto: new FormControl(true, { nonNullable: true }),
  });
  constructor() {
    if (this.modalCtx) this.modalCtx.puedeSalir = () => this.puedeSalir();
    this.formulario.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.errorValidacion.set(''));
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.resolverSalida?.(false);
      this.revision++;
    });
    effect(() => {
      this.derechos();
      this.abrir(this.id());
    });
  }
  ionViewWillEnter() {
    this.abrir(this.id());
  }
  private abrir(id: string | null) {
    const revision = ++this.revision;
    this.editor = null;
    this.anterior = null;
    this.cargando.set(true);
    this.error.set('');
    this.errorValidacion.set('');
    this.guardado.set(false);
    void this.dispositivo
      .abrir()
      .then(async (datos) => {
        const editor = new EditorClientes(datos, this.acceso);
        const anterior = id ? await editor.cargar(idSchema.parse(id)) : null;
        if (revision !== this.revision || this.destruido) return;
        this.editor = editor;
        this.anterior = anterior;
        const c = anterior?.datos;
        this.contactoRetirado.set(c?.acepta_contacto === false);
        this.formulario.reset({
          tipo: c?.tipo ?? 'persona',
          nombre: c?.nombre ?? '',
          razon_social: c?.razon_social ?? '',
          correo: c?.correo ?? '',
          telefono: c?.telefono ?? '',
          whatsapp: c?.whatsapp ?? '',
          ciclo: c?.ciclo ?? 'cliente',
          limite_credito: c?.limite_credito ?? '',
          dias_credito: String(c?.dias_credito ?? 0),
          acepta_contacto: c?.acepta_contacto ?? true,
        });
        this.cargando.set(false);
      })
      .catch(() => {
        if (revision === this.revision && !this.destruido) {
          this.error.set(
            id
              ? 'No se pudo abrir este cliente para editar. Revisa tu acceso y vuelve a Clientes.'
              : 'No se pudo abrir el formulario. Revisa tu acceso y vuelve a Clientes.',
          );
          this.cargando.set(false);
        }
      });
  }
  cambiarTipo(tipo: Cliente['tipo']): void {
    this.formulario.controls.tipo.setValue(tipo);
    this.formulario.controls.tipo.markAsDirty();
    this.formulario.controls.tipo.markAsTouched();
  }

  cambiarCiclo(ciclo: Cliente['ciclo']): void {
    this.formulario.controls.ciclo.setValue(ciclo);
    this.formulario.controls.ciclo.markAsDirty();
    this.formulario.controls.ciclo.markAsTouched();
  }

  async guardar() {
    if (this.guardando() || this.guardado() || !this.editor || this.cargando()) return;
    this.formulario.markAllAsTouched();
    this.errorValidacion.set('');
    if (this.formulario.invalid) {
      const c = this.formulario.controls;
      if (
        c.nombre.invalid ||
        c.correo.invalid ||
        c.whatsapp.invalid ||
        c.tipo.invalid ||
        c.ciclo.invalid
      ) {
        this.pestanaModal.set('esencial');
      } else if (
        c.razon_social.invalid ||
        c.telefono.invalid ||
        c.limite_credito.invalid ||
        c.dias_credito.invalid
      ) {
        this.pestanaModal.set('credito');
      }
      this.errorValidacion.set('Revisa los campos marcados antes de guardar.');
      return;
    }
    const valor = this.formulario.getRawValue();
    const opcional = (texto: string) => texto.trim() || null;
    const entrada = clienteCrearSchema.safeParse({
      ...valor,
      nombre: valor.nombre.trim(),
      razon_social: opcional(valor.razon_social),
      correo: opcional(valor.correo),
      telefono: opcional(valor.telefono),
      whatsapp: opcional(valor.whatsapp),
      limite_credito: opcional(valor.limite_credito),
      dias_credito: Number(valor.dias_credito),
    });
    if (!entrada.success) {
      this.errorValidacion.set('Revisa los campos marcados antes de guardar.');
      return;
    }
    this.guardando.set(true);
    this.formulario.disable({ emitEvent: false });
    this.error.set('');
    const revision = this.revision;
    try {
      await this.editor.guardar(entrada.data, this.anterior);
      if (revision !== this.revision || this.destruido) return;
      this.formulario.markAsPristine();
      this.guardado.set(true);
      if (this.modalCtx) {
        await this.modalCtx.cerrar(
          true,
          'Cliente guardado en este dispositivo. Se enviará automáticamente.',
        );
      }
    } catch (error) {
      if (revision === this.revision && !this.destruido)
        this.error.set(
          error instanceof ErrorEdicionCliente || error instanceof ErrorEscrituraLocal
            ? error.message
            : 'No se pudo guardar en este dispositivo. Revisa que haya espacio y vuelve a intentar.',
        );
    } finally {
      if (!this.destruido) {
        this.guardando.set(false);
        this.formulario.enable({ emitEvent: false });
      }
    }
  }
  async puedeSalir(): Promise<boolean> {
    if (this.guardando()) return false;
    if (!this.formulario.dirty || this.guardado()) return true;
    this.salida ??= new Promise<boolean>((resolver) => {
      this.resolverSalida = resolver;
      this.confirmarDescarte.set(true);
    });
    return this.salida;
  }
  cerrarDescarte(evento: CustomEvent<{ role?: string }>) {
    this.confirmarDescarte.set(false);
    this.resolverSalida?.(evento.detail.role === 'destructive');
    this.resolverSalida = null;
    this.salida = null;
  }
}
