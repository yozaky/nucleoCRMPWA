import { Injectable } from '@nestjs/common';
import type { OperacionPush, ResultadoSync } from 'shared';
import type { DatosAuditoria } from '../common/bitacora.service.js';

export interface ContextoPush {
  auditoria: DatosAuditoria;
  dispositivo_id: string | null;
}

export interface ManejadorSync {
  readonly entidad: OperacionPush['entidad'];
  aplicar(operacion: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync>;
  /** Revalida el acceso actual antes de entregar una copia histórica con datos personales. */
  autorizarRepeticion(operacion: OperacionPush, resultado: ResultadoSync): Promise<void>;
}

@Injectable()
export class ManejadoresSync {
  private readonly manejadores = new Map<OperacionPush['entidad'], ManejadorSync>();

  registrar(manejador: ManejadorSync): void {
    if (this.manejadores.has(manejador.entidad))
      throw new Error('La entidad ya tiene un manejador de sincronización.');
    this.manejadores.set(manejador.entidad, manejador);
  }

  obtener(entidad: OperacionPush['entidad']): ManejadorSync | undefined {
    return this.manejadores.get(entidad);
  }
}
