import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccesoService } from './acceso.service.js';
import { AvisosService } from './avisos.service.js';
import { PushPreferenciasService } from '../features/ajustes/push-preferencias.service.js';

export const CLAVE_GUIA_COMPLETADA = 'nu_guia_completada';

export interface PasoGuia {
  id: string;
  titulo: string;
  descripcion: string;
  icono: string;
  ruta: string;
  accionTexto: string;
}

export const PASOS_GUIA: readonly PasoGuia[] = [
  {
    id: 'cliente',
    titulo: 'Agrega tu primer cliente',
    descripcion: 'Registra los datos de contacto y condiciones para comenzar a vender.',
    icono: 'person-add-outline',
    ruta: '/clientes/nuevo',
    accionTexto: 'Agregar cliente',
  },
  {
    id: 'producto',
    titulo: 'Crea tu catálogo de productos',
    descripcion: 'Define precios, costos y controla existencias e inventario.',
    icono: 'cube-outline',
    ruta: '/productos/nuevo',
    accionTexto: 'Registrar producto',
  },
  {
    id: 'cotizacion',
    titulo: 'Crea tu primera cotización',
    descripcion: 'Prepara una propuesta formal en PDF para enviar por WhatsApp o correo.',
    icono: 'document-text-outline',
    ruta: '/ventas/cotizaciones/nueva',
    accionTexto: 'Nueva cotización',
  },
  {
    id: 'venta',
    titulo: 'Emite una nota y registra pagos',
    descripcion: 'Convierte pedidos a notas de venta, descuenta existencias y lleva el cobro.',
    icono: 'receipt-outline',
    ruta: '/ventas/notas-venta/nueva',
    accionTexto: 'Nueva nota de venta',
  },
];

@Injectable({ providedIn: 'root' })
export class GuiaBienvenidaService {
  private readonly ventana = inject(DOCUMENT).defaultView;
  private readonly router = inject(Router);
  private readonly acceso = inject(AccesoService);
  private readonly push = inject(PushPreferenciasService);
  private readonly avisos = inject(AvisosService);

  readonly visible = signal(false);
  readonly pasos = PASOS_GUIA;

  comprobarPrimerAcceso(): void {
    if (!this.acceso.sesion() && !this.acceso.local()) return;
    try {
      const completada = this.ventana?.localStorage.getItem(CLAVE_GUIA_COMPLETADA);
      if (!completada) {
        this.visible.set(true);
      }
    } catch {
      // El bloqueo de almacenamiento no interrumpe el uso.
    }
  }

  abrir(): void {
    this.visible.set(true);
  }

  cerrar(): void {
    this.marcarCompletada();
    this.visible.set(false);
    void this.push.comprobarYActivarAutomatico(this.avisos);
  }

  omitir(): void {
    this.cerrar();
  }

  irAPaso(paso: PasoGuia): Promise<boolean> {
    this.cerrar();
    return this.router.navigateByUrl(paso.ruta);
  }

  private marcarCompletada(): void {
    try {
      this.ventana?.localStorage.setItem(CLAVE_GUIA_COMPLETADA, '1');
    } catch {
      // Almacenamiento no disponible.
    }
  }
}
