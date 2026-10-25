import { Injectable } from '@nestjs/common';
import {
  jsonObjetoSchema,
  pagoCopiaSyncSchema,
  pagoOperacionSyncSchema,
  type OperacionPush,
  type ResultadoSync,
  type PagoDetalle,
} from 'shared';
import { PagosService } from '../pagos/pagos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class PagoSyncService implements ManejadorSync {
  readonly entidad = 'pago' as const;
  constructor(private readonly pagos: PagosService) {}

  private entrada(op: OperacionPush) {
    const r = pagoOperacionSyncSchema.safeParse(op);
    if (!r.success)
      throw new ProblemException(400, 'VALIDACION', 'Revisa la captura y la versión del pago.');
    return r.data;
  }
  async autorizarRepeticion(op: OperacionPush, resultado: ResultadoSync): Promise<void> {
    if (resultado.estado === 'rechazada') return;
    const e = this.entrada(op);
    if (e.tipo === 'pago.cancelar') {
      await this.pagos.paraCancelarSync(e.entidad_id);
      return;
    }
    // La ruta idempotente revalida permiso, cliente y hash sin volver a registrar dinero.
    await this.pagos.registrarSync(e.entidad_id, e.datos.captura, {
      ip_truncada: null,
      request_id: null,
    });
  }
  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    const e = this.entrada(op);
    if (e.tipo === 'pago.cancelar') {
      const actual = await this.pagos.paraCancelarSync(e.entidad_id);
      if (actual.pago.version !== e.base_version) return this.resultado(op, actual, true);
      return this.resultado(
        op,
        await this.pagos.cancelar(
          e.entidad_id,
          { ...e.datos, version: e.base_version },
          contexto.auditoria,
        ),
      );
    }
    return this.resultado(
      op,
      await this.pagos.registrarSync(e.entidad_id, e.datos.captura, contexto.auditoria),
    );
  }
  private resultado(op: OperacionPush, detalle: PagoDetalle, conflicto = false): ResultadoSync {
    const copia = pagoCopiaSyncSchema.parse({
      ...detalle.pago,
      aplicaciones: detalle.aplicaciones,
    });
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
