import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { resultadoSyncSchema, syncPushRespuestaSchema } from 'shared';
import type { OperacionPush, ResultadoSync } from 'shared';
import { TenantGuard } from '../auth/tenant.guard.js';
import type { DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { LimitesService } from '../planes/limites.service.js';
import { ManejadoresSync } from './manejadores-sync.js';
import { huellaOperacionPago } from './huella-operacion.js';

@Injectable()
export class SyncService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly limites: LimitesService,
    private readonly membresias: TenantGuard,
    private readonly manejadores: ManejadoresSync,
  ) {}

  async push(
    operaciones: OperacionPush[],
    sesionId: string | undefined,
    auditoria: DatosAuditoria,
  ) {
    if (!sesionId) throw new UnauthorizedException();
    const { usuario_id, empresa_id, membresia_id } = this.tenant.sesion;
    const db = this.tenant.db;
    // Auth/administración toman usuario antes del cupo. Mantener ese orden evita ciclos de FK.
    await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    // La solicitud pudo esperar detrás de una revocación o cambio de permisos.
    await this.membresias.canActivate();
    const sesion = await db.sesion.findFirst({
      where: {
        id: sesionId,
        usuario_id,
        empresa_id,
        usada_en: null,
        revocada_en: null,
        expira_en: { gt: new Date() },
      },
      select: { dispositivo_id: true },
    });
    if (!sesion) throw new UnauthorizedException();
    const resultados: ResultadoSync[] = [];
    for (const op of operaciones) {
      const solicitud_hash =
        op.entidad === 'pago' || (op.entidad === 'nota_venta' && op.tipo === 'nota_venta.emitir')
          ? huellaOperacionPago(op)
          : null;
      const anterior = await db.operacionSync.findUnique({
        where: { empresa_id_op_id: { empresa_id, op_id: op.op_id } },
      });
      const manejador = this.manejadores.obtener(op.entidad);
      if (anterior) {
        if (solicitud_hash !== null && anterior.solicitud_hash !== solicitud_hash)
          throw new ProblemException(
            409,
            'ESTADO_INVALIDO',
            'La operación de dinero ya identifica otra captura o no puede verificarse.',
          );
        if (
          anterior.tipo !== op.tipo ||
          anterior.entidad_tipo !== op.entidad ||
          anterior.entidad_id !== op.entidad_id ||
          anterior.reemplaza_op_id !== (op.reemplaza_op_id ?? null)
        )
          throw new ProblemException(
            409,
            'ESTADO_INVALIDO',
            'La clave de la operación ya identifica otro cambio.',
          );
        const resultado = resultadoSyncSchema.parse(anterior.resultado_json);
        if (resultado.estado !== 'rechazada') {
          if (!manejador)
            throw new ProblemException(
              403,
              'SIN_PERMISO',
              'La respuesta anterior no está disponible.',
            );
          await manejador.autorizarRepeticion(op, resultado);
        }
        resultados.push(resultado);
        continue;
      }
      if (op.reemplaza_op_id) await this.validarReemplazo(op, op.reemplaza_op_id, solicitud_hash);
      let resultado: ResultadoSync;
      try {
        if (!manejador)
          throw new ProblemException(
            409,
            'ESTADO_INVALIDO',
            'La entidad todavía no admite cambios por sincronización.',
          );
        resultado = await manejador.aplicar(op, {
          auditoria,
          dispositivo_id: sesion.dispositivo_id,
        });
      } catch (error) {
        resultado = this.rechazo(op, error);
      }
      resultado = resultadoSyncSchema.parse(resultado);
      await db.operacionSync.create({
        data: {
          empresa_id,
          op_id: op.op_id,
          tipo: op.tipo,
          entidad_tipo: op.entidad,
          entidad_id: op.entidad_id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
          dispositivo_id: sesion.dispositivo_id,
          resultado: resultado.estado,
          codigo_error: 'code' in resultado ? resultado.code : null,
          resultado_json: resultado,
          solicitud_hash,
          reemplaza_op_id: op.reemplaza_op_id ?? null,
        },
      });
      resultados.push(resultado);
    }
    return syncPushRespuestaSchema.parse({ resultados });
  }

  private async validarReemplazo(
    op: OperacionPush,
    anteriorId: string,
    huella: string | null,
  ): Promise<void> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const db = this.tenant.db;
    const anterior = await db.operacionSync.findFirst({
      where: {
        empresa_id,
        op_id: anteriorId,
        creado_por: membresia_id,
        tipo: op.tipo,
        entidad_tipo: op.entidad,
        entidad_id: op.entidad_id,
        resultado: 'rechazada',
        codigo_error: { in: ['CAPACIDAD_NO_DISPONIBLE', 'LIMITE_DEL_PLAN'] },
        ...(huella === null ? {} : { solicitud_hash: huella }),
        reemplazo: null,
      },
      select: { op_id: true },
    });
    if (!anterior)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El rechazo ya no admite un reintento.');
  }

  private rechazo(op: OperacionPush, error: unknown): ResultadoSync {
    const referencia = {
      op_id: op.op_id,
      entidad: op.entidad,
      entidad_id: op.entidad_id,
      estado: 'rechazada' as const,
    };
    if (error instanceof NotFoundException)
      return {
        ...referencia,
        code: 'NO_ENCONTRADO',
        detail: 'El registro solicitado no está disponible.',
      };
    if (error instanceof ProblemException) {
      const cuerpo = error.getResponse();
      if (typeof cuerpo === 'object' && cuerpo !== null) {
        const candidato = resultadoSyncSchema.safeParse({
          ...referencia,
          ...cuerpo,
          detail: error.detalleConfiable,
        });
        if (candidato.success) return candidato.data;
      }
    }
    // SQL, red, 401, 426, 429 y fallas internas revierten el lote, sin rechazo definitivo.
    throw error;
  }
}
