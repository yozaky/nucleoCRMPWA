import { Injectable } from '@nestjs/common';
import {
  tipoReversionStripeSchema,
  type ConsultarReversiones,
  type ResolverReversion,
} from 'shared';
import { OperadorPlanesGuard } from '../admin/admin.guard.js';
import type { DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { LimitesService } from '../planes/limites.service.js';

@Injectable()
export class RevisionReversionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly operadores: OperadorPlanesGuard,
    private readonly limites: LimitesService,
  ) {}

  async listar(consulta: ConsultarReversiones) {
    const db = await this.entrar(consulta.empresa_id);
    const filas = await db.reversionCobroStripe.findMany({
      where: {
        empresa_id: consulta.empresa_id,
        revisado_en: consulta.estado === 'pendiente' ? null : { not: null },
        ...(consulta.cursor ? { id: { lt: consulta.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: consulta.limite + 1,
      select: {
        id: true,
        cobro_id: true,
        tipo: true,
        cargo_externo: true,
        referencia_externa: true,
        monto_centavos: true,
        creado_en: true,
        revisado_en: true,
        motivo_revision: true,
        cobro: { select: { periodo_fin: true, referencia_externa: true } },
      },
    });
    const datos = filas
      .slice(0, consulta.limite)
      .map(({ creado_en, revisado_en, cobro, ...fila }) => ({
        ...fila,
        tipo: tipoReversionStripeSchema.parse(fila.tipo),
        periodo_fin: cobro.periodo_fin?.toISOString() ?? null,
        factura_externa: cobro.referencia_externa,
        creado_en: creado_en.toISOString(),
        revisado_en: revisado_en?.toISOString() ?? null,
      }));
    return {
      datos,
      siguiente_cursor: filas.length > consulta.limite ? (datos.at(-1)?.id ?? null) : null,
    };
  }

  async resolver(entrada: ResolverReversion, datos: DatosAuditoria) {
    const { empresa_id, reversion_id, motivo } = entrada;
    const operador = this.tenant.sesion;
    const db = await this.entrar(empresa_id);
    await this.limites.bloquearEnTransaccion(db, empresa_id);
    const caso = await db.reversionCobroStripe.findFirst({
      where: { empresa_id, id: reversion_id },
      select: { id: true, revisado_en: true, cobro_id: true },
    });
    if (!caso) throw new ProblemException(404, 'NO_ENCONTRADO', 'La revisión no está disponible.');
    if (caso.revisado_en)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El operador ya resolvió esta revisión.');
    await db.reversionCobroStripe.update({
      where: { id: caso.id },
      data: { revisado_en: new Date(), revisado_por: operador.usuario_id, motivo_revision: motivo },
    });
    const mismaEmpresa = operador.empresa_id === empresa_id;
    await db.bitacoraAuditoria.create({
      data: {
        empresa_id,
        usuario_id: mismaEmpresa ? operador.usuario_id : null,
        creado_por: mismaEmpresa ? operador.membresia_id : null,
        accion: 'actualizar',
        entidad_tipo: 'reversion_cobro_stripe',
        entidad_id: caso.id,
        ...datos,
        cambios: {
          resolucion: 'conservar_cobertura',
          cobro_id: caso.cobro_id,
          motivo,
          operador_usuario_id: operador.usuario_id,
        },
      },
    });
  }

  private async entrar(empresaId: string) {
    this.operadores.exigir(this.tenant.sesion.usuario_id);
    const db = this.tenant.db;
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresaId}, true)`;
    const empresa = await db.empresa.findUnique({ where: { id: empresaId }, select: { id: true } });
    if (!empresa)
      throw new ProblemException(
        404,
        'NO_ENCONTRADO',
        'La empresa especificada no está disponible.',
      );
    return db;
  }
}
