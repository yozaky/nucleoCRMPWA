import { Injectable, NotFoundException } from '@nestjs/common';
import {
  cotizacionOperacionSyncSchema,
  cotizacionCopiaSyncSchema,
  jsonObjetoSchema,
  type OperacionPush,
  type ResultadoSync,
  type CotizacionDetalle,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { CotizacionesService } from '../cotizaciones/cotizaciones.service.js';
import { copiaCotizacionSync } from '../cotizaciones/cotizacion-copia-sync.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class CotizacionSyncService implements ManejadorSync {
  readonly entidad = 'cotizacion' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly cotizaciones: CotizacionesService,
  ) {}

  async autorizarRepeticion(op: OperacionPush, resultado: ResultadoSync): Promise<void> {
    if (resultado.estado === 'rechazada') return;
    try {
      const actual = await this.cotizaciones.paraSync(op.entidad_id);
      const anterior = cotizacionCopiaSyncSchema.parse(resultado.datos);
      if (actual.cotizacion.cliente_id !== anterior.cliente_id) throw new NotFoundException();
    } catch (error) {
      if (error instanceof NotFoundException)
        throw new ProblemException(
          403,
          'SIN_PERMISO',
          'La respuesta anterior ya no está disponible.',
        );
      throw error;
    }
  }

  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    const validacion = cotizacionOperacionSyncSchema.safeParse(op);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa la captura y la versión de la cotización.',
      );
    const entrada = validacion.data;
    if (entrada.tipo === 'cotizacion.actualizar') {
      const actual = await this.cotizaciones.paraSync(op.entidad_id);
      const version = entrada.base_version;
      if (version === null) throw new Error('La versión de origen ya se comprobó.');
      if (version !== actual.cotizacion.version) return this.resultado(op, actual, true);
      if (actual.cotizacion.estado !== 'borrador')
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Solo puedes editar una cotización en borrador.',
        );
      const detalle = await this.cotizaciones.actualizar(
        op.entidad_id,
        { ...entrada.datos.captura, version },
        contexto.auditoria,
      );
      return this.resultado(op, detalle, false);
    }
    const existente = await this.tenant.db.cotizacion.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id },
      select: { id: true },
    });
    if (existente) return this.resultado(op, await this.cotizaciones.paraSync(op.entidad_id), true);
    const detalle = await this.cotizaciones.crear(
      entrada.datos.captura,
      contexto.auditoria,
      op.entidad_id,
      true,
    );
    return this.resultado(op, detalle, false);
  }

  private resultado(
    op: OperacionPush,
    detalle: CotizacionDetalle,
    conflicto: boolean,
  ): ResultadoSync {
    const copia = copiaCotizacionSync(detalle);
    const comun = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: copia.version,
      datos: jsonObjetoSchema.parse(copia),
    };
    return conflicto
      ? { ...comun, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...comun, estado: 'ok' };
  }
}
