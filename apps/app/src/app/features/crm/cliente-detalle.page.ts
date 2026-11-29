import { Component, computed, effect, inject, isDevMode, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { IonButton, IonContent, IonLabel, IonSegment, IonSegmentButton } from '@ionic/angular';
import { idSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { FichaClientes, accionesCliente, type FichaCliente } from '../../data/ficha-cliente.js';
import { AvatarInicialesComponent } from '../../shared/avatar-iniciales.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { ModalFormularioService } from '../../shared/modal-formulario.service.js';
import { ContactosClienteComponent } from './contactos-cliente.component.js';
import { DireccionesEtiquetasComponent } from './direcciones-etiquetas.component.js';
import { PreparacionCrm } from '../../core/preparacion-crm.js';
import { RedService } from '../../core/red.service.js';
import { ConsultaClienteComponent } from './consulta-cliente.component.js';
import { HistorialClienteComponent } from './historial-cliente.component.js';
import { WhatsappClienteComponent } from './whatsapp-cliente.component.js';
import { VentaRapidaModalComponent } from '../ventas/venta-rapida-modal.component.js';
import { FavoritosInicioComponent } from '../panel/favoritos-inicio.component.js';

@Component({
  selector: 'nu-cliente-detalle',
  imports: [
    RouterLink,
    IonButton,
    IonContent,
    AvatarInicialesComponent,
    EsqueletoListaComponent,
    ImporteComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    ContactosClienteComponent,
    DireccionesEtiquetasComponent,
    ConsultaClienteComponent,
    HistorialClienteComponent,
    WhatsappClienteComponent,
    VentaRapidaModalComponent,
  ],
  templateUrl: './cliente-detalle.page.html',
  styleUrl: './cliente-detalle.page.css',
})
export class ClienteDetallePage {
  readonly acceso = inject(AccesoService);
  readonly modales = inject(ModalFormularioService);
  readonly esFavorito = signal(false);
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
      local: this.acceso.local(),
    });
  });
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly recursos = inject(PreparacionCrm);
  private readonly red = inject(RedService);
  private readonly ruta = inject(ActivatedRoute);
  readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id'))), {
    initialValue: this.ruta.snapshot.paramMap.get('id'),
  });
  readonly ficha = signal<FichaCliente | null>(null);
  readonly completo = computed(() => {
    const c = this.ficha()?.datos;
    return c && 'ciclo' in c ? c : null;
  });
  readonly acciones = computed(() => {
    const ficha = this.ficha();
    return ficha ? accionesCliente(ficha) : { llamar: null, whatsapp: null };
  });
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly pestana = signal<'resumen' | 'contactos' | 'notas' | 'documentos' | 'saldo'>('resumen');
  readonly consulta = computed(() => {
    const p = this.pestana();
    return this.completo() && (p === 'notas' || p === 'documentos' || p === 'saldo') ? p : null;
  });
  private readonly contactos = viewChild(ContactosClienteComponent);
  private readonly historial = viewChild(HistorialClienteComponent);
  private readonly direcciones = viewChild(DireccionesEtiquetasComponent);
  readonly editandoRelacion = signal(false);
  readonly ventaRapidaAbierta = signal(false);
  readonly puedeVender = computed(() =>
    this.acceso.permite({ permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true }),
  );
  private readonly segmento = viewChild(IonSegment);
  private ultimoId: string | null = null;
  readonly etapas = { prospecto: 'Prospecto', cliente: 'Cliente', inactivo: 'Inactivo' };
  readonly editar = computed(() => {
    const c = this.completo();
    const perfil = this.acceso.sesion()?.perfil;
    if (
      !c ||
      !perfil ||
      !this.acceso.permite({ permiso: 'clientes.editar', capacidad: 'crm', escritura: true })
    )
      return false;
    const permiso = perfil.permisos.find((p) => p.clave === 'clientes.editar');
    return (
      permiso?.alcance === 'todos' ||
      (permiso?.alcance === 'propios' && c.responsable_id === perfil.membresia.id)
    );
  });
  constructor() {
    effect(() => {
      if (
        !this.red.enLinea() ||
        !this.acceso.permite({ capacidad: 'crm', permiso: 'clientes.ver', consulta: true })
      )
        return;
      if (!isDevMode()) void this.recursos.preparar().catch(() => {});
      if (this.acceso.permite({ capacidad: 'crm', permiso: 'clientes.editar', escritura: true }))
        void import('./cliente-formulario.page.js').catch(() => {});
    });
    effect((limpiar) => {
      this.derechos();
      const id = this.id();
      if (id !== this.ultimoId) {
        this.pestana.set('resumen');
        this.ultimoId = id;
        // Actualizar estado de favorito al cambiar de cliente
        this.esFavorito.set(FavoritosInicioComponent.esFavorito(id ?? ''));
      }
      let vigente = true;
      let retirar: (() => void) | undefined;
      this.ficha.set(null);
      this.cargando.set(true);
      this.error.set('');
      limpiar(() => {
        vigente = false;
        retirar?.();
      });
      const fallar = () => {
        if (vigente) {
          this.ficha.set(null);
          this.cargando.set(false);
          this.error.set('No se pudo leer el cliente. Revisa tu acceso y vuelve a abrirlo.');
        }
      };
      void this.dispositivo
        .abrir()
        .then((datos) => {
          if (!vigente) return;
          const lector = new FichaClientes(datos, this.acceso);
          retirar = lector.observar(
            idSchema.parse(id),
            (ficha) => {
              if (vigente) {
                this.ficha.set(ficha);
                this.cargando.set(false);
              }
            },
            fallar,
          );
        })
        .catch(fallar);
    });
  }
  async puedeSalir() {
    if (this.historial() && !(await this.historial()?.puedeSalir())) return false;
    if (this.contactos() && !(await this.contactos()?.puedeSalir())) return false;
    if (this.direcciones() && !(await this.direcciones()?.puedeSalir())) return false;
    this.editandoRelacion.set(false);
    return true;
  }
  alternarFavorito(): void {
    const id = this.id();
    if (!id) return;
    if (this.esFavorito()) {
      FavoritosInicioComponent.quitarFavorito(id);
      this.esFavorito.set(false);
    } else {
      FavoritosInicioComponent.agregarFavorito(id);
      this.esFavorito.set(true);
    }
  }
  ionViewWillEnter(): void {
    const id = this.id();
    if (id) this.esFavorito.set(FavoritosInicioComponent.esFavorito(id));
  }
  async seleccionar(evento: CustomEvent<{ value?: string | number }>) {
    const valor = evento.detail.value;
    if (
      (valor !== 'resumen' &&
        valor !== 'contactos' &&
        valor !== 'notas' &&
        valor !== 'documentos' &&
        valor !== 'saldo') ||
      valor === this.pestana()
    )
      return;
    if (await this.puedeSalir()) this.pestana.set(valor);
    const segmento = this.segmento();
    if (segmento) segmento.value = this.pestana();
  }
}
