import { z } from 'zod';

const clavesEntorno = ['NODE_ENV', 'PORT', 'HOST', 'APP_ORIGIN', 'LOG_LEVEL'] as const;

const puertoSchema = z
  .string()
  .regex(/^\d{1,5}$/)
  .transform((valor) => Number.parseInt(valor, 10))
  .pipe(z.int().min(1).max(65_535))
  .prefault('3000');

/** Admite la barra raíz opcional; entrega el origen canónico sin ruta ni credenciales. */
const origenSchema = z
  .string()
  .refine((valor) => {
    if (!/^https?:\/\/[^/?#\\@\s]+\/?$/i.test(valor)) return false;
    try {
      const url = new URL(valor);
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        url.username === '' &&
        url.password === '' &&
        url.pathname === '/' &&
        url.search === '' &&
        url.hash === ''
      );
    } catch {
      return false;
    }
  })
  .transform((valor) => new URL(valor).origin)
  .prefault('http://localhost:8100');

/** Selecciona únicamente la configuración del servidor; descarta las demás variables. */
export const entornoSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).prefault('development'),
    PORT: puertoSchema,
    HOST: z.union([z.ipv4(), z.ipv6()]).optional(),
    APP_ORIGIN: origenSchema,
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .prefault('info'),
  })
  .transform((entorno) => ({
    ...entorno,
    HOST: entorno.HOST ?? (entorno.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
  }));

export type EntornoApi = z.infer<typeof entornoSchema>;

/** Nunca propaga el error de Zod, valores recibidos ni cadenas de conexión. */
export function validarEntorno(entrada: Record<string, unknown>): EntornoApi {
  const resultado = entornoSchema.safeParse(entrada);
  if (!resultado.success) {
    const invalidas = clavesEntorno.filter((clave) =>
      resultado.error.issues.some((incidencia) => incidencia.path[0] === clave),
    );
    throw new Error(
      invalidas.length
        ? `Configuración de entorno inválida en: ${invalidas.join(', ')}.`
        : 'La configuración de entorno debe ser un objeto válido.',
    );
  }
  return resultado.data;
}
