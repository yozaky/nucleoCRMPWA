import { SetMetadata } from '@nestjs/common';

/**
 * Marca una ruta cuyas respuestas arman muchas consultas dentro de la única
 * transacción de la petición (por ejemplo los lotes de sincronización sobre un
 * pooler con latencia por consulta). TenantInterceptor usa este tiempo en vez
 * del techo de 15 s; el valor se acota entre 15 s y 120 s.
 */
export const CLAVE_TRANSACCION_MS = 'nu_transaccion_ms';

export function TransaccionLenta(ms = 60_000): MethodDecorator {
  return SetMetadata(CLAVE_TRANSACCION_MS, ms);
}
