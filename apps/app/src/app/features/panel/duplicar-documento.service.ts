import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

/**
 * Servicio para duplicar documentos de venta (cotizaciones y notas de venta).
 * Almacena temporalmente los datos del documento a duplicar en sessionStorage
 * y navega al formulario de creacion correspondiente.
 */
@Injectable({ providedIn: 'root' })
export class DuplicarDocumentoService {
  private readonly router = inject(Router);

  private readonly CLAVE = 'nu_duplicar_documento';

  /**
   * Almacena las partidas y el cliente del documento original y navega
   * al formulario de creacion.
   */
  async duplicar(opciones: {
    tipo: 'cotizacion' | 'nota';
    clienteId: string;
    clienteNombre: string;
    partidas: readonly {
      producto_id: string;
      descripcion: string;
      cantidad: string;
      precio_unitario: string;
      descuento_porcentaje: string;
      unidad: string;
    }[];
    notas?: string;
  }): Promise<void> {
    try {
      sessionStorage.setItem(this.CLAVE, JSON.stringify(opciones));
    } catch {
      // Sin almacenamiento disponible.
    }
    const ruta =
      opciones.tipo === 'cotizacion' ? '/ventas/cotizaciones/nueva' : '/ventas/notas-venta/nueva';
    await this.router.navigate([ruta], {
      queryParams: { duplicar: '1' },
    });
  }

  /**
   * Recupera y limpia los datos de duplicacion almacenados.
   * Retorna null si no hay datos pendientes.
   */
  consumir(): {
    tipo: string;
    clienteId: string;
    clienteNombre: string;
    partidas: {
      producto_id: string;
      descripcion: string;
      cantidad: string;
      precio_unitario: string;
      descuento_porcentaje: string;
      unidad: string;
    }[];
    notas?: string;
  } | null {
    try {
      const bruto = sessionStorage.getItem(this.CLAVE);
      sessionStorage.removeItem(this.CLAVE);
      if (!bruto) return null;
      return JSON.parse(bruto);
    } catch {
      return null;
    }
  }
}
