import { Injectable, NotFoundException } from '@nestjs/common';
import {
  notaVentaOperacionSyncSchema,
  notaVentaCopiaSyncSchema,
  jsonObjetoSchema,
  type OperacionPush,
  type ResultadoSync,
  type NotaVentaDetalle,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { NotasVentaService } from '../notas-venta/notas-venta.service.js';
import { copiaNotaVentaSync } from '../notas-venta/nota-venta-copia-sync.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class NotaVentaSyncService implements ManejadorSync {
  readonly entidad = 'nota_venta' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly notas: NotasVentaService,
  ) {}

  async autorizarRepeticion(op: OperacionPush, resultado: ResultadoSync): Promise<void> {
    if (resultado.estado === 'rechazada') return;
    try {
      const actual = await this.notas.paraSync(op.entidad_id);
      const anterior = notaVentaCopiaSyncSchema.parse(resultado.datos);
      if (actual.nota_venta.cliente_id !== anterior.cliente_id) throw new NotFoundException();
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
    const validacion = notaVentaOperacionSyncSchema.safeParse(op);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa la captura y la versión de la nota de venta.',
      );
    const entrada = validacion.data;
    if (entrada.tipo !== 'nota_venta.crear')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La edición de notas todavía no está disponible por sincronización.',
      );
    const existente = await this.tenant.db.notaVenta.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id },
      select: { id: true },
    });
    if (existente) return this.resultado(op, await this.notas.paraSync(op.entidad_id), true);
    const detalle = await this.notas.crear(
      entrada.datos.captura,
      contexto.auditoria,
      op.entidad_id,
      true,
    );
    return this.resultado(op, detalle, false);
  }

  private resultado(
    op: OperacionPush,
    detalle: NotaVentaDetalle,
    conflicto: boolean,
  ): ResultadoSync {
    const copia = copiaNotaVentaSync(detalle);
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
