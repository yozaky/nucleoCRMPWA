import type { Prisma } from '../generated/prisma/client.js';

const MAX_INTENTOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;

/** El llamador debe bloquear antes la fila del usuario y confirmar el fallo antes de devolver 401. */
export async function registrarFalloAuth(
  db: Prisma.TransactionClient,
  usuario: { id: string; intentos_fallidos: number; bloqueado_hasta: Date | null },
  ahora: Date,
): Promise<void> {
  const intentos = usuario.bloqueado_hasta ? 1 : usuario.intentos_fallidos + 1;
  await db.usuario.update({
    where: { id: usuario.id },
    data: {
      intentos_fallidos: intentos,
      bloqueado_hasta: intentos >= MAX_INTENTOS ? new Date(ahora.getTime() + BLOQUEO_MS) : null,
    },
    select: { id: true },
  });
}
