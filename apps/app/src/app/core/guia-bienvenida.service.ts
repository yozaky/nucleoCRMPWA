import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DatosDispositivoService } from './datos-dispositivo.service.js';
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
  /** Entidad local cuya existencia marca el paso como listo. */
  entidad: 'cliente' | 'producto' | 'cotizacion' | 'nota_venta';
}

export const PASOS_GUIA: readonly PasoGuia[] = [
  {
    id: 'cliente',
    entidad: 'cliente',
    titulo: 'Agrega tu primer cliente',
    descripcion: 'Registra los datos de contacto y condiciones para comenzar a vender.',
    icono: 'person-add-outline',
    ruta: '/clientes/nuevo',
    accionTexto: 'Agregar cliente',
  },
  {
    id: 'producto',
    entidad: 'producto',
    titulo: 'Crea tu catálogo de productos',
    descripcion: 'Define precios, costos y controla existencias e inventario.',
    icono: 'cube-outline',
    ruta: '/productos/nuevo',
    accionTexto: 'Registrar producto',
  },
  {
    id: 'cotizacion',
    entidad: 'cotizacion',
    titulo: 'Crea tu primera cotización',
    descripcion: 'Prepara una propuesta formal en PDF para enviar por WhatsApp o correo.',
    icono: 'document-text-outline',
    ruta: '/ventas/cotizaciones/nueva',
    accionTexto: 'Nueva cotización',
  },
  {
    id: 'venta',
    entidad: 'nota_venta',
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
  /** Pasos ya cubiertos por datos reales del negocio en este dispositivo. */
  readonly completados = signal<Record<string, boolean>>({});
  private readonly dispositivo = inject(DatosDispositivoService);

  comprobarPrimerAcceso(): void {
    if (!this.acceso.sesion() && !this.acceso.local()) return;
    try {
      const completada = this.ventana?.localStorage.getItem(CLAVE_GUIA_COMPLETADA);
      if (!completada) {
        this.visible.set(true);
        void this.evaluarPasos();
      }
    } catch {
      // El bloqueo de almacenamiento no interrumpe el uso.
    }
  }

  abrir(): void {
    this.visible.set(true);
    void this.evaluarPasos();
  }

  /** Marca cada paso con lo que ya existe; nunca crea ni envía datos. */
  async evaluarPasos(): Promise<void> {
    try {
      const datos = await this.dispositivo.abrir();
      const ambito = datos.actual();
      if (!ambito) return;
      const empresa = ambito.contexto.empresa_id;
      const estado: Record<string, boolean> = {};
      for (const paso of PASOS_GUIA) {
        const total = await datos.base
          .entidad(paso.entidad)
          .filter((r: { eliminado_en: string | null; empresa_id: string }) => {
            return !r.eliminado_en && r.empresa_id === empresa;
          })
          .count();
        estado[paso.id] = total > 0;
      }
      this.completados.set(estado);
    } catch {
      // Sin copia local aún: ningún paso queda marcado.
    }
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
