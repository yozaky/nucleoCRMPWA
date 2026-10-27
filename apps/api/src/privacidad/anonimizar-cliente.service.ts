import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { idSchema } from 'shared';
import { PrismaService } from '../common/prisma.js';
export const trabajoAnonimizarSchema = z.strictObject({
  empresa_id: idSchema,
  cliente_id: idSchema,
});
export const COLA_ANONIMIZAR = 'privacidad_anonimizar';
@Injectable()
export class AnonimizarClienteService {
  constructor(private readonly prisma: PrismaService) {}
  async procesar(entrada: unknown): Promise<boolean> {
    const e = trabajoAnonimizarSchema.safeParse(entrada);
    if (!e.success) return false;
    return this.prisma.cliente.$transaction(
      async (db) => {
        await db.$queryRaw`SELECT set_config('app.empresa_id',${e.data.empresa_id},true)`;
        const filas = await db.$queryRaw<
          Array<{ hecho: boolean }>
        >`SELECT public.anonimizar_cliente_programado(${e.data.cliente_id}::uuid) hecho`;
        return filas[0]?.hecho ?? false;
      },
      { maxWait: 5000, timeout: 15000 },
    );
  }
}
