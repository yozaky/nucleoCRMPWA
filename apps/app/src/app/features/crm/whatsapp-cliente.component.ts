import { Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonButton,
  IonContent,
  IonIcon,
  IonSelect,
  IonSelectOption,
  IonTextarea,
} from '@ionic/angular';
import { IonModal } from '@ionic/angular/ion-modal';
import type { PlantillaMensaje } from 'shared';
import { AccesoService } from '../../core/acceso.service.js';
import { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { CrmLocal } from '../../data/crm-local.js';
import type { FichaCliente } from '../../data/ficha-cliente.js';
import { MotionModalDirective } from '../../shared/motion-ui.js';
import { CrmComandos } from './crm-comandos.js';

@Component({
  selector: 'nu-whatsapp-cliente',
  imports: [
    FormsModule,
    RouterLink,
    IonModal,
    IonButton,
    IonContent,
    IonIcon,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    MotionModalDirective,
  ],
  providers: [CrmComandos],
  templateUrl: './whatsapp-cliente.component.html',
  styleUrl: './crm-ui.css',
})
export class WhatsappClienteComponent {
  readonly cliente = input.required<FichaCliente>();
  readonly editable = input(false);
  readonly comandos = inject(CrmComandos);
  private readonly acceso = inject(AccesoService);
  private readonly dispositivo = inject(DatosDispositivoService);
  private readonly alertas = inject(AlertController);
  private readonly modal = viewChild(IonModal);
  readonly abierto = signal(false);
  readonly guardando = signal(false);
  readonly registrada = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly enlace = signal<string | null>(null);
  readonly plantillas = signal<PlantillaMensaje[]>([]);
  readonly avanzado = computed(() =>
    this.acceso.permite({ permiso: 'clientes.editar', capacidad: 'crm_avanzado', consulta: true }),
  );
  mensaje = '';
  plantilla = '';
  private generacion = 0;
  private readonly clienteId = computed(() => this.cliente().datos.id);
  private readonly contexto = computed(() => {
    const s = this.acceso.sesion(),
      c = this.cliente().datos;
    return JSON.stringify({
      usuario: s?.perfil.usuario.id,
      empresa: s?.perfil.empresa.id,
      membresia: s?.perfil.membresia,
      permisos: s?.perfil.permisos,
      capacidades: s?.suscripcion.capacidades,
      modo: s?.suscripcion.modo,
      cliente: c.id,
      version: 'version' in c ? c.version : null,
      local: this.acceso.local(),
    });
  });
  constructor() {
    effect((limpiar) => {
      const abierto = this.abierto(),
        id = this.clienteId(),
        avanzado = this.avanzado();
      this.contexto();
      this.generacion++;
      this.enlace.set(null);
      this.error.set('');
      this.plantillas.set([]);
      let vivo = true;
      let retirar: (() => void) | undefined;
      limpiar(() => {
        vivo = false;
        retirar?.();
      });
      if (!abierto || !avanzado) return;
      const fallo = () => {
        if (vivo)
          this.error.set(
            'No se pudieron leer las plantillas. Revisa el estado de guardado o escribe un mensaje.',
          );
      };
      void this.dispositivo
        .abrir()
        .then((d) => {
          if (!vivo) return;
          retirar = new CrmLocal(d, this.acceso).observar(
            'plantilla_mensaje',
            id,
            null,
            (p) => {
              if (vivo) this.plantillas.set(p.filas);
            },
            fallo,
          );
        })
        .catch(fallo);
    });
  }
  abrir() {
    this.mensaje = '';
    this.plantilla = '';
    this.registrada.set(false);
    this.aviso.set('');
    this.abierto.set(true);
  }
  usarChip(tipo: 'seguimiento' | 'cobro' | 'confirmacion') {
    const nombre = this.cliente().datos.nombre.trim() || 'cliente';
    const empresa = this.acceso.sesion()?.perfil.empresa.nombre_comercial ?? 'nuestro equipo';
    const textos = {
      seguimiento: `Hola ${nombre}, te saluda ${empresa}. Queríamos saber si tienes alguna duda con nuestra cotización o si te apoyamos con algún pedido.`,
      cobro: `Hola ${nombre}, te recordamos amablemente de parte de ${empresa} tu saldo pendiente. Con gusto te compartimos los datos para tu pago.`,
      confirmacion: `Hola ${nombre}, gracias por tu compra con ${empresa}. Tu pedido ya está en proceso y te avisamos cualquier novedad.`,
    };
    this.plantilla = '';
    this.mensaje = textos[tipo];
    this.cambiar();
  }
  cambiar() {
    this.generacion++;
    this.enlace.set(null);
    this.registrada.set(false);
    this.aviso.set('');
    this.error.set('');
  }
  async preparar() {
    if (this.guardando() || !this.editable()) return;
    const generacion = this.generacion;
    this.guardando.set(true);
    this.error.set('');
    this.enlace.set(null);
    try {
      const r = await this.comandos.prepararMensaje(
        this.cliente().datos.id,
        this.mensaje,
        this.plantilla || null,
      );
      if (generacion !== this.generacion) return;
      this.mensaje = r.texto;
      this.enlace.set(r.enlace);
    } catch (e) {
      if (generacion === this.generacion)
        this.error.set(
          e instanceof Error ? e.message : 'No se pudo preparar el mensaje. Revisa la conexión.',
        );
    } finally {
      this.guardando.set(false);
    }
  }
  abrirChat(evento: Event) {
    if (
      this.guardando() ||
      this.registrada() ||
      !this.enlace() ||
      !this.editable() ||
      !this.comandos.red.enLinea()
    ) {
      evento.preventDefault();
      return;
    }
    this.guardando.set(true);
    this.error.set('');
    const generacion = this.generacion;
    void this.comandos
      .actividad(this.cliente().datos.id, 'whatsapp', 'Se solicitó abrir WhatsApp con un mensaje.')
      .then(() => {
        if (generacion === this.generacion) {
          this.registrada.set(true);
          this.aviso.set('Confirma el envío en WhatsApp.');
        }
      })
      .catch(() => {
        if (generacion === this.generacion)
          this.error.set(
            'No se pudo confirmar el registro. El chat pudo abrirse; revisa el historial antes de intentarlo de nuevo.',
          );
      })
      .finally(() => this.guardando.set(false));
  }
  readonly puedeCerrar = async () => {
    if (this.guardando()) return false;
    if (!this.mensaje.trim() || this.registrada()) return true;
    const a = await this.alertas.create({
      header: 'Descartar mensaje',
      message: 'El mensaje todavía no se ha abierto en WhatsApp.',
      buttons: [
        { text: 'Seguir aquí', role: 'cancel' },
        { text: 'Descartar mensaje', role: 'destructive' },
      ],
    });
    await a.present();
    return (await a.onDidDismiss()).role === 'destructive';
  };
  cerrar() {
    void this.modal()?.dismiss();
  }
  salir() {
    this.abierto.set(false);
    this.generacion++;
    this.mensaje = '';
    this.enlace.set(null);
  }
}
