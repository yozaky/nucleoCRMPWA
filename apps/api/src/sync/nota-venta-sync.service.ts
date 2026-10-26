import { Injectable, NotFoundException } from '@nestjs/common';
import {
  notaVentaOperacionSyncSchema,
  notaVentaEmitirOperacionSyncSchema,
  notaVentaCopiaSyncSchema,
  conservaOrigenNotaVenta,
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
    if (op.tipo === 'nota_venta.emitir') {
      const e = notaVentaEmitirOperacionSyncSchema.safeParse(op);
      if (!e.success)
        throw new ProblemException(400, 'VALIDACION', 'Revisa la versión de la emisión.');
      await this.notas.paraSync(op.entidad_id);
      // Un rechazo de una partida posterior no debe conservar salidas anteriores.
      await this.tenant.db.$executeRawUnsafe('SAVEPOINT sync_emision');
      try {
        const detalle = await this.notas.emitir(
          op.entidad_id,
          { version: e.data.base_version },
          `sync:nota_venta:${op.entidad_id}`,
          contexto.auditoria,
        );
        await this.tenant.db.$executeRawUnsafe('RELEASE SAVEPOINT sync_emision');
        return this.resultado(op, detalle, false);
      } catch (error) {
        await this.tenant.db.$executeRawUnsafe('ROLLBACK TO SAVEPOINT sync_emision');
        await this.tenant.db.$executeRawUnsafe('RELEASE SAVEPOINT sync_emision');
        if (error instanceof ProblemException) {
          const cuerpo = error.getResponse();
          if (
            typeof cuerpo === 'object' &&
            cuerpo !== null &&
            'code' in cuerpo &&
            cuerpo.code === 'VERSION_CONFLICT'
          )
            return this.resultado(op, await this.notas.paraSync(op.entidad_id), true);
        }
        throw error;
      }
    }
    const validacion = notaVentaOperacionSyncSchema.safeParse(op);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa la captura y la versión de la nota de venta.',
      );
    const entrada = validacion.data;
    if (entrada.tipo === 'nota_venta.actualizar') {
      const actual = await this.notas.paraSync(op.entidad_id);
      const version = entrada.base_version;
      if (version === null) throw new Error('La versión de origen ya se comprobó.');
      if (version !== actual.nota_venta.version) return this.resultado(op, actual, true);
      if (actual.nota_venta.estado !== 'borrador')
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Solo puedes editar una nota de venta en borrador.',
        );
      const captura = entrada.datos.captura;
      const copia = copiaNotaVentaSync(actual);
      if (!conservaOrigenNotaVenta(copia, captura))
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'Conserva el cliente, vendedor y partidas del documento de origen.',
        );
      const cambios =
        copia.pedido_id || copia.cotizacion_id
          ? {
              fecha_emision: captura.fecha_emision,
              condicion_pago: captura.condicion_pago,
              ...(captura.almacen_id !== undefined ? { almacen_id: captura.almacen_id } : {}),
              ...(captura.notas !== undefined ? { notas: captura.notas } : {}),
            }
          : captura;
      const detalle = await this.notas.actualizar(
        op.entidad_id,
        { ...cambios, version },
        contexto.auditoria,
      );
      return this.resultado(op, detalle, false);
    }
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
