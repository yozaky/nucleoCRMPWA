import { Injectable, NotFoundException } from '@nestjs/common';
import { notaCrearSchema, type OperacionPush, type ResultadoSync } from 'shared';
import type { Nota } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { NotaReglasService } from '../clientes/nota-reglas.service.js';
import { datosNota } from '../clientes/nota-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';
@Injectable()
export class NotaSyncService implements ManejadorSync {
  readonly entidad = 'nota' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly reglas: NotaReglasService,
    private readonly bitacora: BitacoraService,
  ) {}
  async autorizarRepeticion(op: OperacionPush) {
    try {
      await this.reglas.localizar(op.entidad_id);
    } catch (e) {
      if (e instanceof NotFoundException)
        throw new ProblemException(
          403,
          'SIN_PERMISO',
          'La respuesta anterior ya no está disponible.',
        );
      throw e;
    }
  }
  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    if (op.tipo !== 'nota.crear')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Las notas solo se agregan por sincronización.',
      );
    if (op.base_version !== null)
      throw new ProblemException(
        400,
        'VALIDACION',
        'El alta de una nota no lleva versión de origen.',
      );
    const validacion = notaCrearSchema.safeParse(op.datos);
    if (!validacion.success)
      throw new ProblemException(400, 'VALIDACION', 'Revisa los campos de la nota.');
    const { cliente_id, ...datos } = validacion.data;
    await this.reglas.autorizar(cliente_id);
    const existente = await this.tenant.db.nota.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id, cliente_id },
    });
    if (existente?.eliminado_en) throw new NotFoundException();
    if (existente) return this.resultado(op, existente, true);
    const fila = await this.reglas.crear(cliente_id, op.entidad_id, datos);
    await this.bitacora.registrar(
      { accion: 'crear', entidad_tipo: 'nota', entidad_id: fila.id },
      contexto.auditoria,
      contexto.dispositivo_id,
    );
    return this.resultado(op, fila, false);
  }
  private resultado(op: OperacionPush, f: Nota, conflicto: boolean): ResultadoSync {
    const comun = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: f.version,
      datos: datosNota(f),
    };
    return conflicto
      ? { ...comun, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...comun, estado: 'ok' };
  }
}
