import { Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { ModalController, ToastController } from '@ionic/angular';
import { animarAperturaModal } from './motion-ui.js';
import type { MonedaNegocio } from 'shared';

export interface FormularioModalContexto {
  readonly id?: string | null;
  readonly parametros?: Readonly<Record<string, string>> | undefined;
  cerrar(guardado?: boolean, mensaje?: string): Promise<boolean>;
  puedeSalir?: () => boolean | Promise<boolean>;
}

export const FORMULARIO_MODAL = new InjectionToken<FormularioModalContexto>('FORMULARIO_MODAL');

const FORMULARIOS = {
  cliente: {
    crear: 'Nuevo cliente',
    editar: 'Editar cliente',
    guardado: 'Cliente guardado.',
    cssClass: 'nu-modal-formulario',
    cargar: () =>
      import('../features/crm/cliente-formulario.page.js').then((m) => m.ClienteFormularioPage),
  },
  producto: {
    crear: 'Nuevo producto',
    editar: 'Editar producto',
    guardado: 'Producto guardado.',
    cssClass: 'nu-modal-formulario',
    cargar: () =>
      import('../features/productos/producto-formulario.page.js').then(
        (m) => m.ProductoFormularioPage,
      ),
  },
  movimiento: {
    crear: 'Movimiento de inventario',
    editar: 'Reverso de inventario',
    guardado: 'Movimiento registrado.',
    cssClass: 'nu-modal-formulario',
    cargar: () =>
      import('../features/inventario/movimiento-formulario.page.js').then(
        (m) => m.MovimientoFormularioPage,
      ),
  },
  pago: {
    crear: 'Registrar cobro',
    editar: 'Registrar cobro',
    guardado: 'Cobro registrado.',
    cssClass: 'nu-modal-formulario modal-pago',
    cargar: () =>
      import('../features/cobranza/pago-formulario.page.js').then((m) => m.PagoFormularioPage),
  },
} as const;

@Injectable({ providedIn: 'root' })
export class ModalFormularioService {
  private readonly modales = inject(ModalController, { optional: true });
  private readonly injector = inject(Injector);
  private readonly avisos = inject(ToastController, { optional: true });
  private abierto = false;

  abrirCliente(id: string | null = null): Promise<boolean> {
    return this.abrir('cliente', { id });
  }

  abrirProducto(id: string | null = null, soloImagen = false): Promise<boolean> {
    return this.abrir('producto', {
      id,
      parametros: soloImagen ? { seccion: 'imagen' } : undefined,
    });
  }

  abrirMovimiento(parametros?: Readonly<Record<string, string>>): Promise<boolean> {
    return this.abrir('movimiento', {
      id: parametros?.['tipo'] === 'reverso' ? (parametros['movimiento_id'] ?? 'reverso') : null,
      parametros,
    });
  }

  abrirPago(clienteId?: string | null, moneda?: MonedaNegocio): Promise<boolean> {
    const parametros =
      clienteId || moneda
        ? { ...(clienteId ? { cliente_id: clienteId } : {}), ...(moneda ? { moneda } : {}) }
        : undefined;
    return this.abrir('pago', { parametros });
  }

  private async abrir(
    tipo: keyof typeof FORMULARIOS,
    opciones: {
      id?: string | null;
      parametros?: Readonly<Record<string, string>> | undefined;
    } = {},
  ): Promise<boolean> {
    if (this.abierto || !this.modales) return false;
    this.abierto = true;
    let modal: HTMLIonModalElement | undefined;
    const def = FORMULARIOS[tipo];
    const alPresionarEscape = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape' || !modal) return;
      evento.preventDefault();
      void modal.dismiss(undefined, 'cancel');
    };
    try {
      const contexto: FormularioModalContexto = {
        id: opciones.id ?? null,
        parametros: opciones.parametros,
        cerrar: (guardado, mensaje) =>
          modal?.dismiss(mensaje, guardado ? 'guardado' : 'cancel') ?? Promise.resolve(false),
      };
      modal = await this.modales.create({
        component: await def.cargar(),
        injector: Injector.create({
          parent: this.injector,
          providers: [{ provide: FORMULARIO_MODAL, useValue: contexto }],
        }),
        cssClass: def.cssClass,
        htmlAttributes: {
          'aria-label':
            tipo === 'producto' && opciones.parametros?.['seccion'] === 'imagen'
              ? 'Agregar imagen'
              : opciones.id
                ? def.editar
                : def.crear,
        },
        backdropDismiss: true,
        keyboardClose: true,
        canDismiss: async (_datos?: unknown, rol?: string) =>
          rol === 'guardado' || (await (contexto.puedeSalir?.() ?? true)),
      });
      const elemento = modal;
      const alPresentar = () => animarAperturaModal(elemento);
      elemento.addEventListener('ionModalDidPresent', alPresentar, { once: true });
      window.addEventListener('keydown', alPresionarEscape);
      const cierre = elemento.onDidDismiss<string>();
      await elemento.present();
      const resultado = await cierre;
      if (resultado.role === 'guardado') {
        await this.avisar(resultado.data || def.guardado);
        return true;
      }
      return false;
    } catch {
      modal?.remove();
      await this.avisar('No se pudo abrir el formulario. Vuelve a intentar.');
      return false;
    } finally {
      window.removeEventListener('keydown', alPresionarEscape);
      this.abierto = false;
    }
  }

  private async avisar(message: string) {
    if (!this.avisos) return;
    const aviso = await this.avisos.create({
      message,
      duration: 4000,
      cssClass: 'nu-aviso',
    });
    await aviso.present();
  }
}
