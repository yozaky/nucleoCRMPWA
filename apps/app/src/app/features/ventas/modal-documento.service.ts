import { Injectable, InjectionToken, Injector, inject } from '@angular/core';
import { ModalController, ToastController } from '@ionic/angular';

const documentos = {
  cotizacion: {
    titulo: 'cotización',
    cargar: () => import('./cotizacion-formulario.page.js').then((m) => m.CotizacionFormularioPage),
  },
  pedido: {
    titulo: 'pedido',
    cargar: () => import('./pedido-formulario.page.js').then((m) => m.PedidoFormularioPage),
  },
  nota: {
    titulo: 'nota de venta',
    cargar: () => import('./nota-venta-formulario.page.js').then((m) => m.NotaVentaFormularioPage),
  },
};

interface CapturaEnModal {
  readonly id: string | null;
  cerrar(guardado?: boolean): Promise<boolean>;
  puedeSalir?: () => boolean | Promise<boolean>;
}

export const CAPTURA_EN_MODAL = new InjectionToken<CapturaEnModal>('CAPTURA_EN_MODAL');

@Injectable()
export class ModalDocumentoService {
  private readonly modales = inject(ModalController);
  private readonly injector = inject(Injector);
  private readonly avisos = inject(ToastController);
  private abierto = false;

  async abrir(tipo: keyof typeof documentos, id: string | null = null): Promise<void> {
    if (this.abierto) return;
    this.abierto = true;
    let modal: HTMLIonModalElement | undefined;
    const documento = documentos[tipo];
    try {
      const captura: CapturaEnModal = {
        id,
        cerrar: (guardado) =>
          modal?.dismiss(undefined, guardado ? 'guardado' : 'cancel') ?? Promise.resolve(false),
      };
      modal = await this.modales.create({
        component: await documento.cargar(),
        injector: Injector.create({
          parent: this.injector,
          providers: [{ provide: CAPTURA_EN_MODAL, useValue: captura }],
        }),
        cssClass: 'modal-documento-venta',
        htmlAttributes: {
          'aria-label': id ? `Editar ${documento.titulo}` : `Crear ${documento.titulo}`,
        },
        backdropDismiss: false,
        canDismiss: async () => captura.puedeSalir?.() ?? true,
      });
      const cierre = modal.onDidDismiss();
      await modal.present();
      if ((await cierre).role === 'guardado') await this.avisar('Borrador guardado.');
    } catch {
      modal?.remove();
      await this.avisar('No se pudo abrir el formulario. Vuelve a intentar.');
    } finally {
      this.abierto = false;
    }
  }

  private async avisar(message: string) {
    const aviso = await this.avisos.create({ message, duration: 4000 });
    await aviso.present();
  }
}
