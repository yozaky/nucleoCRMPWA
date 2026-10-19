import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { IonButton, IonContent, IonSegment, IonSegmentButton } from '@ionic/angular';
import { idSchema } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { FichaClientes, accionesCliente, type FichaCliente } from '../../data/ficha-cliente.js';
import { AvatarInicialesComponent } from '../../shared/avatar-iniciales.component.js';
import { EsqueletoListaComponent } from '../../shared/esqueleto-lista.component.js';
import { ImporteComponent } from '../../shared/importe.component.js';
import { ContactosClienteComponent } from './contactos-cliente.component.js';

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
    ContactosClienteComponent,
  ],
  templateUrl: './cliente-detalle.page.html',
  styleUrl: './cliente-detalle.page.css',
})
export class ClienteDetallePage {
  readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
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
  readonly pestana = signal<'resumen' | 'contactos'>('resumen');
  private readonly contactos = viewChild(ContactosClienteComponent);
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
    effect((limpiar) => {
      this.acceso.sesion();
      this.acceso.local();
      const id = this.id();
      if (id !== this.ultimoId) {
        this.pestana.set('resumen');
        this.ultimoId = id;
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
  puedeSalir() {
    return this.contactos()?.puedeSalir() ?? Promise.resolve(true);
  }
  async seleccionar(evento: CustomEvent<{ value?: string | number }>) {
    const valor = evento.detail.value;
    if ((valor !== 'resumen' && valor !== 'contactos') || valor === this.pestana()) return;
    if (await this.puedeSalir()) this.pestana.set(valor);
    const segmento = this.segmento();
    if (segmento) segmento.value = this.pestana();
  }
}
