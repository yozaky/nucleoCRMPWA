import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../common/prisma.js';
import {
  LOTE_INVENTARIO,
  trabajoInventarioSchema,
  type ResultadoVerificacionInventario,
} from './inventario-verificacion-contrato.js';
interface Diferencia {
  almacen_id: string;
  producto_id: string;
  observado: Record<string, string | boolean | null>;
  esperado: Record<string, string | boolean | null>;
}
/** Solo registra evidencia. El libro, las existencias y sus versiones permanecen intactos. */
@Injectable()
export class VerificarInventarioService {
  constructor(private readonly prisma: PrismaService) {}
  async procesar(entrada: unknown): Promise<ResultadoVerificacionInventario> {
    const trabajo = trabajoInventarioSchema.safeParse(entrada),
      vacio: ResultadoVerificacionInventario = { productos: 0, diferencias: 0, cursor: null };
    if (!trabajo.success) return vacio;
    const empresa_id = trabajo.data.empresa_id.toLowerCase(),
      cursor = trabajo.data.cursor?.toLowerCase();
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id',${empresa_id},true)`;
        // Mismo bloqueo y orden que las emisiones y movimientos del libro.
        const bloqueo = `nucleo:inventario:${empresa_id}`;
        await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text,0))::text`;
        const empresas = await db.$queryRaw<
          { id: string }[]
        >`SELECT id FROM empresa WHERE id=${empresa_id}::uuid AND estado='activa' FOR SHARE`;
        if (!empresas.length) return vacio;
        const productos = await db.producto.findMany({
          where: { empresa_id, ...(cursor ? { id: { gt: cursor } } : {}) },
          select: { id: true },
          orderBy: { id: 'asc' },
          take: LOTE_INVENTARIO,
        });
        if (!productos.length) return vacio;
        const ids = productos.map((p) => p.id);
        const diferencias = await db.$queryRaw<Diferencia[]>`
     WITH libro AS (
       SELECT almacen_id,producto_id,sum(cantidad) cantidad FROM movimiento_inventario
       WHERE empresa_id=${empresa_id}::uuid AND producto_id=ANY(${ids}::uuid[]) GROUP BY almacen_id,producto_id
     ), pares AS (
       SELECT almacen_id,producto_id FROM libro UNION
       SELECT almacen_id,producto_id FROM existencia WHERE empresa_id=${empresa_id}::uuid AND producto_id=ANY(${ids}::uuid[])
     )
     SELECT p.almacen_id,p.producto_id,
       jsonb_build_object('cantidad',e.cantidad::text,'presente',e.id IS NOT NULL,'eliminada',e.eliminado_en IS NOT NULL) observado,
       jsonb_build_object('cantidad',COALESCE(l.cantidad,0.000)::text,'presente',true,'eliminada',false) esperado
     FROM pares p LEFT JOIN libro l USING(almacen_id,producto_id)
     LEFT JOIN existencia e ON e.empresa_id=${empresa_id}::uuid AND e.almacen_id=p.almacen_id AND e.producto_id=p.producto_id
     WHERE e.id IS NULL OR e.eliminado_en IS NOT NULL OR e.cantidad<>COALESCE(l.cantidad,0.000)
     ORDER BY p.almacen_id,p.producto_id`;
        let nuevas = 0;
        for (const d of diferencias) {
          const huella = createHash('sha256').update(JSON.stringify(d)).digest('hex');
          const insertadas =
            await db.$executeRaw`INSERT INTO nucleo_jobs.diferencia_inventario(empresa_id,almacen_id,producto_id,huella,observado,esperado)
      VALUES(${empresa_id}::uuid,${d.almacen_id}::uuid,${d.producto_id}::uuid,${huella},${JSON.stringify(d.observado)}::jsonb,${JSON.stringify(d.esperado)}::jsonb)
      ON CONFLICT(empresa_id,almacen_id,producto_id,huella) DO NOTHING`;
          if (insertadas) {
            nuevas++;
            await db.bitacoraAuditoria.create({
              data: {
                empresa_id,
                accion: 'consultar',
                entidad_tipo: 'inventario_diferencia',
                entidad_id: d.producto_id,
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
            entidad_tipo: 'inventario_verificacion',
            usuario_id: null,
            creado_por: null,
          },
        });
        return {
          productos: productos.length,
          diferencias: nuevas,
          cursor: productos.length === LOTE_INVENTARIO ? (productos.at(-1)?.id ?? null) : null,
        };
      },
      { maxWait: 5000, timeout: 15000, isolationLevel: 'ReadCommitted' },
    );
  }
}
