import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.js';
import { LOTE_VENCIMIENTO, trabajoVencimientoSchema } from './vencimiento-contrato.js';

@Injectable()
export class VencerCotizacionesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Reloj del servidor; no se publica una fecha modificable en el trabajo ni en HTTP. */
  async procesar(entrada: unknown, instante = new Date()): Promise<number> {
    const trabajo = trabajoVencimientoSchema.safeParse(entrada);
    if (!trabajo.success) return 0;
    if (!Number.isFinite(instante.getTime()))
      throw new Error('El reloj del vencimiento no es válido.');
    const { empresa_id } = trabajo.data;
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
        const empresa = await db.empresa.findFirst({
          where: { id: empresa_id, estado: 'activa' },
          select: { zona_horaria: true },
        });
        if (!empresa) return 0;
        // La fecha es inclusiva: una cotización sigue vigente durante todo ese día local.
        const vencidas = await db.$queryRaw<Array<{ id: string; cliente_id: string }>>`
        WITH candidatas AS (
          SELECT id FROM cotizacion
          WHERE empresa_id=${empresa_id}::uuid AND eliminado_en IS NULL
            AND estado='enviada'
            AND vigencia_hasta < (${instante}::timestamptz AT TIME ZONE ${empresa.zona_horaria})::date
          ORDER BY vigencia_hasta,id LIMIT ${LOTE_VENCIMIENTO} FOR UPDATE SKIP LOCKED
        )
        UPDATE cotizacion c SET estado='vencida', actualizado_por=NULL
        FROM candidatas v WHERE c.empresa_id=${empresa_id}::uuid AND c.id=v.id
          AND c.estado='enviada' AND c.eliminado_en IS NULL
        RETURNING c.id,c.cliente_id`;
        if (!vencidas.length) return 0;
        await db.bitacoraAuditoria.createMany({
          data: vencidas.map(({ id }) => ({
            empresa_id,
            accion: 'actualizar',
            entidad_tipo: 'cotizacion',
            entidad_id: id,
            // Proceso automático: no atribuirlo al último editor ni al autor del documento.
            usuario_id: null,
            creado_por: null,
          })),
        });
        await db.actividad.createMany({
          data: vencidas.map(({ id, cliente_id }) => ({
            empresa_id,
            cliente_id,
            tipo: 'documento',
            resumen: 'Cotización vencida automáticamente.',
            ref_tipo: 'cotizacion',
            ref_id: id,
            ocurrio_en: instante,
          })),
        });
        return vencidas.length;
      },
      { maxWait: 5000, timeout: 15_000, isolationLevel: 'ReadCommitted' },
    );
  }
}
