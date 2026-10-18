import { z } from 'zod';
import { esVersionApp } from 'shared';

const clavesEntorno = [
  'NODE_ENV',
  'PORT',
  'HOST',
  'APP_ORIGIN',
  'LOG_LEVEL',
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'MIN_APP_VERSION',
  'STORAGE_DIR',
] as const;

/** La aplicación nunca usa el rol administrador ni el dueño de las tablas. */
export const conexionAplicacionSchema = z.string().refine((valor) => {
  try {
    const url = new URL(valor);
    return (
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      decodeURIComponent(url.username) === 'nucleo_app' &&
      decodeURIComponent(url.password).length > 0 &&
      url.hostname !== '' &&
      ['/nucleo_dev', '/nucleo_test', '/nucleo_prod'].includes(url.pathname) &&
      url.search === '' &&
      url.hash === ''
    );
  } catch {
    return false;
  }
});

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
    MIN_APP_VERSION: z.string().refine(esVersionApp).prefault('0.0.0'),
    STORAGE_DIR: z
      .string()
      .min(1)
      .max(1024)
      .refine(
        (valor) => valor.trim() === valor && [...valor].every((letra) => letra.charCodeAt(0) >= 32),
      )
      .prefault('./tmp/archivos'),
    DATABASE_URL: conexionAplicacionSchema.optional(),
    JWT_ACCESS_SECRET: z.preprocess(
      (valor) => (valor === '' ? undefined : valor),
      z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    ),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .prefault('info'),
  })
  .superRefine((entorno, contexto) => {
    if (
      entorno.NODE_ENV === 'test' &&
      entorno.DATABASE_URL &&
      !entorno.DATABASE_URL.endsWith('/nucleo_test')
    ) {
      contexto.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'Las pruebas requieren su propia base.',
      });
    }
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
