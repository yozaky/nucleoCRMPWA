import { Injectable, NotFoundException } from '@nestjs/common';
import {
  pedidoOperacionSyncSchema,
  pedidoCopiaSyncSchema,
  jsonObjetoSchema,
  type OperacionPush,
  type ResultadoSync,
  type PedidoDetalle,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { copiaPedidoSync } from '../pedidos/pedido-copia-sync.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class PedidoSyncService implements ManejadorSync {
  readonly entidad = 'pedido' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly pedidos: PedidosService,
  ) {}

  async autorizarRepeticion(op: OperacionPush, resultado: ResultadoSync): Promise<void> {
    if (resultado.estado === 'rechazada') return;
    try {
      const actual = await this.pedidos.paraSync(op.entidad_id);
      const anterior = pedidoCopiaSyncSchema.parse(resultado.datos);
      if (actual.pedido.cliente_id !== anterior.cliente_id) throw new NotFoundException();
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
    const validacion = pedidoOperacionSyncSchema.safeParse(op);
    if (!validacion.success)
      throw new ProblemException(400, 'VALIDACION', 'Revisa la captura y la versión del pedido.');
    const entrada = validacion.data;
    if (entrada.tipo === 'pedido.actualizar') {
      const actual = await this.pedidos.paraSync(op.entidad_id);
      const version = entrada.base_version;
      if (version === null) throw new Error('La versión de origen ya se comprobó.');
      if (version !== actual.pedido.version) return this.resultado(op, actual, true);
      if (actual.pedido.estado !== 'borrador')
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Solo puedes editar un pedido en borrador.',
        );
      const detalle = await this.pedidos.actualizar(
        op.entidad_id,
        { ...entrada.datos.captura, version },
        contexto.auditoria,
      );
      return this.resultado(op, detalle, false);
    }
    const existente = await this.tenant.db.pedido.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id },
      select: { id: true },
    });
    if (existente) return this.resultado(op, await this.pedidos.paraSync(op.entidad_id), true);
    const detalle = await this.pedidos.crear(
      entrada.datos.captura,
      contexto.auditoria,
      op.entidad_id,
      true,
    );
    return this.resultado(op, detalle, false);
  }

  private resultado(op: OperacionPush, detalle: PedidoDetalle, conflicto: boolean): ResultadoSync {
    const copia = copiaPedidoSync(detalle);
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
