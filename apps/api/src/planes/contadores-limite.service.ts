import { Injectable } from '@nestjs/common';
import type { Limite } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import type { Prisma } from '../generated/prisma/client.js';

type Contador = (db: Prisma.TransactionClient, empresaId: string) => Promise<bigint>;

@Injectable()
export class ContadoresLimite {
  private readonly contadores = new Map<Limite, Contador>();

  constructor(private readonly tenant: TenantContext) {
    this.contadores.set('clientes', async (db, empresa_id) =>
      BigInt(await db.cliente.count({ where: { empresa_id, eliminado_en: null } })),
    );
    this.contadores.set('usuarios', async (db, empresa_id) => {
      const ahora = new Date();
      return BigInt(
        await db.membresia.count({
          where: {
            empresa_id,
            eliminado_en: null,
            estado: 'activa',
            desde: { lte: ahora },
            OR: [{ hasta: null }, { hasta: { gt: ahora } }],
          },
        }),
      );
    });
    this.contadores.set('archivos_mb', async (db, empresa_id) => {
      const suma = await db.archivo.aggregate({
        where: { empresa_id, eliminado_en: null },
        _sum: { tamano_bytes: true },
      });
      return suma._sum.tamano_bytes ?? 0n;
    });
  }

  /** Los módulos pendientes registran su conteo real; nunca un contador enviado por el cliente. */
  registrar(clave: 'clientes' | 'productos', contar: Contador): void {
    if (!['clientes', 'productos'].includes(clave) || this.contadores.has(clave))
      throw new Error('El contador ya existe o no corresponde al catálogo.');
    this.contadores.set(clave, contar);
  }

  async contar(clave: Limite): Promise<bigint> {
    return this.enTransaccion(this.tenant.db, this.tenant.sesion.empresa_id, clave);
  }

  async enTransaccion(
    db: Prisma.TransactionClient,
    empresaId: string,
    clave: Limite,
  ): Promise<bigint> {
    const contar = this.contadores.get(clave);
    if (!contar)
      throw new Error(
        'El módulo de negocio debe registrar su conteo real antes de crear registros.',
      );
    return contar(db, empresaId);
  }
}
