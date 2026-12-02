import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../common/prisma.js';
import { LOTE_SALDOS, trabajoSaldosSchema, type ResultadoVerificacion } from './saldos-contrato.js';

interface Diferencia {
  entidad_tipo: 'cliente' | 'nota_venta' | 'pago';
  entidad_id: string;
  observado: Record<string, string>;
  esperado: Record<string, string>;
}

/** Revisa importes; los documentos y el dinero nunca se reparan automáticamente. */
@Injectable()
export class VerificarSaldosService {
  constructor(private readonly prisma: PrismaService) {}

  async procesar(entrada: unknown): Promise<ResultadoVerificacion> {
    const trabajo = trabajoSaldosSchema.safeParse(entrada);
    const vacio: ResultadoVerificacion = { clientes: 0, diferencias: 0, cursor: null };
    if (!trabajo.success) return vacio;
    const { empresa_id, cursor } = trabajo.data;
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
        // Los cobros y las emisiones bloquean empresa primero: la lectura no mezcla dos saldos.
        const empresas = await db.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM empresa WHERE id=${empresa_id}::uuid AND estado='activa' FOR SHARE`;
        if (!empresas.length) return vacio;
        const clientes = await db.cliente.findMany({
          // Incluye bloqueados y eliminados: su dinero histórico también se verifica.
          where: { empresa_id, ...(cursor ? { id: { gt: cursor } } : {}) },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: LOTE_SALDOS,
        });
        if (!clientes.length) return vacio;
        const ids = clientes.map((c) => c.id);
        // NUMERIC de PostgreSQL conserva centavos y permite agregados mayores al campo de caché.
        // Cliente se contrasta contra el libro, nunca contra las cachés de notas o pagos.
        const diferencias = await db.$queryRaw<Diferencia[]>`
        WITH clientes AS MATERIALIZED (
          SELECT id,saldo_cache FROM cliente WHERE empresa_id=${empresa_id}::uuid AND id=ANY(${ids}::uuid[])
        ), pagos AS MATERIALIZED (
          SELECT p.id,p.cliente_id,p.estado,p.moneda,p.monto,p.monto_aplicado,
            CASE WHEN p.estado='aplicado' THEN COALESCE(a.aplicado,0.00) ELSE 0.00 END esperado
          FROM pago p JOIN clientes c ON c.id=p.cliente_id
          LEFT JOIN LATERAL (SELECT sum(monto_aplicado) aplicado FROM pago_aplicacion
            WHERE empresa_id=p.empresa_id AND pago_id=p.id) a ON true
          WHERE p.empresa_id=${empresa_id}::uuid AND p.eliminado_en IS NULL
        ), notas AS MATERIALIZED (
          SELECT n.id,n.cliente_id,n.estado,n.moneda,n.total,n.total_pagado,n.saldo,
            COALESCE(a.pagado,0.00) pagado,
            CASE WHEN n.estado='emitida' THEN n.total-COALESCE(a.pagado,0.00) ELSE 0.00 END esperado
          FROM nota_venta n JOIN clientes c ON c.id=n.cliente_id
          LEFT JOIN LATERAL (SELECT sum(a.monto_aplicado) pagado FROM pago_aplicacion a
            JOIN pago p ON p.empresa_id=a.empresa_id AND p.id=a.pago_id
            WHERE a.empresa_id=n.empresa_id AND a.nota_venta_id=n.id AND p.estado='aplicado' AND p.eliminado_en IS NULL) a ON true
          WHERE n.empresa_id=${empresa_id}::uuid AND n.eliminado_en IS NULL
        ), saldos AS (
          SELECT c.id,c.saldo_cache,COALESCE(n.saldo,0.00)-COALESCE(p.favor,0.00) esperado
          FROM clientes c
          LEFT JOIN (SELECT cliente_id,sum(esperado) saldo FROM notas WHERE estado='emitida'
            AND moneda=(SELECT moneda FROM empresa WHERE id=${empresa_id}::uuid) GROUP BY cliente_id) n ON n.cliente_id=c.id
          LEFT JOIN (SELECT cliente_id,sum(monto-esperado) favor FROM pagos WHERE estado='aplicado'
            AND moneda=(SELECT moneda FROM empresa WHERE id=${empresa_id}::uuid) GROUP BY cliente_id) p ON p.cliente_id=c.id
        )
        SELECT 'pago' entidad_tipo,id::text entidad_id,
          jsonb_build_object('monto_aplicado',monto_aplicado::text) observado,
          jsonb_build_object('monto_aplicado',esperado::text) esperado
        FROM pagos WHERE monto_aplicado<>esperado
        UNION ALL
        SELECT 'nota_venta',id::text,jsonb_build_object('total_pagado',total_pagado::text,'saldo',saldo::text),
          jsonb_build_object('total_pagado',pagado::text,'saldo',esperado::text)
        FROM notas WHERE total_pagado<>pagado OR saldo<>esperado
        UNION ALL
        SELECT 'cliente',id::text,jsonb_build_object('saldo_cache',saldo_cache::text),
          jsonb_build_object('saldo_cache',esperado::text)
        FROM saldos WHERE saldo_cache<>esperado`;
        let nuevas = 0;
        for (const d of diferencias) {
          const huella = createHash('sha256').update(JSON.stringify(d)).digest('hex');
          const insertadas = await db.$executeRaw`
          INSERT INTO nucleo_jobs.diferencia_saldo(empresa_id,entidad_tipo,entidad_id,huella,observado,esperado)
          VALUES(${empresa_id}::uuid,${d.entidad_tipo},${d.entidad_id}::uuid,${huella},
            ${JSON.stringify(d.observado)}::jsonb,${JSON.stringify(d.esperado)}::jsonb)
          ON CONFLICT(empresa_id,entidad_tipo,entidad_id,huella) DO NOTHING`;
          if (insertadas) {
            nuevas++;
            await db.bitacoraAuditoria.create({
              data: {
                empresa_id,
                accion: 'consultar',
                entidad_tipo: 'saldo_diferencia',
                entidad_id: d.entidad_id,
                usuario_id: null,
                creado_por: null,
              },
            });
          }
        }
        await db.bitacoraAuditoria.create({
          data: {
            empresa_id,
            accion: 'consultar',
            entidad_tipo: 'saldo_verificacion',
            usuario_id: null,
            creado_por: null,
          },
        });
        return {
          clientes: clientes.length,
          diferencias: nuevas,
          cursor: clientes.length === LOTE_SALDOS ? (clientes.at(-1)?.id ?? null) : null,
        };
      },
      { maxWait: 5000, timeout: 15_000, isolationLevel: 'ReadCommitted' },
    );
  }
}
