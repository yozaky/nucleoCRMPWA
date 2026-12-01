import { z } from 'zod';
import { createECDH } from 'node:crypto';
import { esVersionApp, idSchema } from 'shared';

const clavesEntorno = [
  'NODE_ENV',
  'PORT',
  'HOST',
  'APP_ORIGIN',
  'LOG_LEVEL',
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'OPERADORES_PLANES_IDS',
  'STRIPE_MODO',
  'STRIPE_API_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_INICIO_PRECIO_ID',
  'STRIPE_INICIO_MONTO_CENTAVOS',
  'STRIPE_PORTAL_CONFIG_ID',
  'STRIPE_NUEVAS_ALTAS',
  'STRIPE_GRACIA_DIAS',
  'MIN_APP_VERSION',
  'SMTP_URL',
  'MAIL_FROM',
  'DOCUMENTOS_BORRADOR',
  'STORAGE_DIR',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
  'FCM_PROJECT_ID',
  'FCM_CLIENT_EMAIL',
  'FCM_PRIVATE_KEY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
] as const;

/** La aplicación nunca usa el rol administrador ni el dueño de las tablas. */
export const conexionAplicacionSchema = z.string().refine((valor) => {
  try {
    const url = new URL(valor);
    const usuario = decodeURIComponent(url.username);
    return (
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      (usuario === 'nucleo_app' || usuario.startsWith('nucleo_app.')) &&
      decodeURIComponent(url.password).length > 0 &&
      url.hostname !== '' &&
      // '/postgres' es la base predeterminada de Supabase; las pruebas siempre usan nucleo_test.
      ['/nucleo_dev', '/nucleo_test', '/nucleo_prod', '/postgres'].includes(url.pathname) &&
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

const opcional = (s: z.ZodString) => z.preprocess((v) => (v === '' ? undefined : v), s.optional());

/** Selecciona únicamente la configuración del servidor; descarta las demás variables. */
export const entornoSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).prefault('development'),
    PORT: puertoSchema,
    HOST: z.union([z.ipv4(), z.ipv6()]).optional(),
    APP_ORIGIN: origenSchema,
    MIN_APP_VERSION: z.string().refine(esVersionApp).prefault('0.0.0'),
    STRIPE_GRACIA_DIAS: opcional(z.string().regex(/^(?:[0-9]|[12][0-9]|30)$/)).transform((valor) =>
      valor === undefined ? undefined : Number(valor),
    ),
    OPERADORES_PLANES_IDS: z
      .string()
      .trim()
      .transform((valor) =>
        valor === '' ? [] : valor.split(',').map((id) => id.trim().toLowerCase()),
      )
      .pipe(z.array(idSchema))
      .prefault(''),
    STRIPE_MODO: z.preprocess(
      (valor) => (valor === '' ? undefined : valor),
      z.enum(['prueba', 'produccion']).optional(),
    ),
    STRIPE_API_KEY: opcional(z.string().regex(/^(?:sk|rk)_(?:test|live)_[a-zA-Z0-9]{8,200}$/)),
    STRIPE_WEBHOOK_SECRET: opcional(z.string().regex(/^whsec_[a-zA-Z0-9]{8,200}$/)),
    STRIPE_INICIO_PRECIO_ID: opcional(z.string().regex(/^price_[a-zA-Z0-9]{8,100}$/)),
    STRIPE_INICIO_MONTO_CENTAVOS: opcional(z.string().regex(/^[1-9]\d{0,7}$/)),
    STRIPE_PORTAL_CONFIG_ID: opcional(z.string().regex(/^bpc_[a-zA-Z0-9]{8,100}$/)),
    STRIPE_NUEVAS_ALTAS: z
      .enum(['true', 'false'])
      .transform((valor) => valor === 'true')
      .optional(),
    STORAGE_DIR: z
      .string()
      .min(1)
      .max(1024)
      .refine(
        (valor) => valor.trim() === valor && [...valor].every((letra) => letra.charCodeAt(0) >= 32),
      )
      .prefault('./tmp/archivos'),
    // Envío de correo real con nodemailer; opcional en desarrollo, obligatorio en producción.
    SMTP_URL: opcional(
      z
        .string()
        .max(2048)
        .refine((valor) => {
          try {
            const url = new URL(valor);
            return ['smtp:', 'smtps:'].includes(url.protocol) && url.hostname !== '';
          } catch {
            return false;
          }
        }),
    ),
    MAIL_FROM: opcional(
      z
        .string()
        .max(254)
        .refine((valor) => z.email().safeParse(valor).success),
    ),
    // Decision explícita para registrar con documentos borrador en producción (demo).
    DOCUMENTOS_BORRADOR: z
      .preprocess(
        (valor) => (valor === '' || valor === undefined ? undefined : valor),
        z.enum(['0', '1']).optional(),
      )
      .transform((valor) => valor === '1'),
    // Almacenamiento de objetos (Cloudflare R2, compatible con S3); opcional.
    // Con las cuatro variables presentes la API guarda en R2; sin ellas usa disco local.
    R2_ACCOUNT_ID: opcional(z.string().regex(/^[0-9a-f]{32}$/)),
    R2_ACCESS_KEY_ID: opcional(z.string().regex(/^[A-Za-z0-9]{16,128}$/)),
    R2_SECRET_ACCESS_KEY: opcional(z.string().regex(/^[A-Za-z0-9+/=_-]{32,128}$/)),
    R2_BUCKET: opcional(z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)),
    DATABASE_URL: conexionAplicacionSchema.optional(),
    VAPID_PUBLIC_KEY: opcional(z.string().regex(/^B[A-Za-z0-9_-]{86}$/)),
    VAPID_PRIVATE_KEY: opcional(z.string().regex(/^[A-Za-z0-9_-]{43}$/)),
    VAPID_SUBJECT: opcional(
      z
        .string()
        .max(254)
        .refine((v) => v.startsWith('mailto:') && z.email().safeParse(v.slice(7)).success),
    ),
    FCM_PROJECT_ID: opcional(z.string().regex(/^[a-z][a-z0-9-]{4,62}$/)),
    FCM_CLIENT_EMAIL: opcional(z.string().email().max(254)),
    FCM_PRIVATE_KEY: opcional(
      z.string().min(40).max(8192).startsWith('-----BEGIN PRIVATE KEY-----'),
    ),
    GOOGLE_CLIENT_ID: opcional(z.string().min(10).max(200)),
    GOOGLE_CLIENT_SECRET: opcional(z.string().min(10).max(200)),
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
    const servidorProduccion = entorno.NODE_ENV === 'production';
    const modoReal =
      (entorno.STRIPE_MODO ?? (servidorProduccion ? 'produccion' : 'prueba')) === 'produccion';
    const { STRIPE_API_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PORTAL_CONFIG_ID } = entorno;
    const variablesPiloto = ['STRIPE_INICIO_PRECIO_ID', 'STRIPE_INICIO_MONTO_CENTAVOS'] as const;
    const piloto = variablesPiloto.some((clave) => entorno[clave]);
    const issueStripe = (clave: (typeof clavesEntorno)[number], message: string) =>
      contexto.addIssue({ code: 'custom', path: [clave], message });

    if (modoReal && !servidorProduccion)
      issueStripe('STRIPE_MODO', 'Stripe real requiere un servidor de producción.');
    if (STRIPE_API_KEY || STRIPE_WEBHOOK_SECRET || STRIPE_PORTAL_CONFIG_ID || piloto) {
      if (!STRIPE_API_KEY || STRIPE_API_KEY.includes('_live_') !== modoReal)
        issueStripe('STRIPE_API_KEY', 'Usa una clave de Stripe del modo de este servidor.');
      if (!STRIPE_WEBHOOK_SECRET)
        issueStripe('STRIPE_WEBHOOK_SECRET', 'Configura la firma de Stripe del mismo modo.');
      if (servidorProduccion && !entorno.APP_ORIGIN.startsWith('https://'))
        issueStripe('APP_ORIGIN', 'El retorno de Stripe en producción requiere HTTPS.');
      if (piloto) {
        for (const clave of variablesPiloto) {
          if (servidorProduccion || !entorno[clave])
            issueStripe(clave, 'El precio del piloto se configura completo y solo en local.');
        }
      }
    }
    if (entorno.VAPID_PUBLIC_KEY && entorno.VAPID_PRIVATE_KEY) {
      try {
        const clave = createECDH('prime256v1');
        clave.setPrivateKey(Buffer.from(entorno.VAPID_PRIVATE_KEY, 'base64url'));
        if (clave.getPublicKey('base64url') !== entorno.VAPID_PUBLIC_KEY) throw new Error();
      } catch {
        contexto.addIssue({
          code: 'custom',
          path: ['VAPID_PUBLIC_KEY'],
          message: 'Las claves VAPID no corresponden.',
        });
      }
    }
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
    const variablesR2 = [
      'R2_ACCOUNT_ID',
      'R2_ACCESS_KEY_ID',
      'R2_SECRET_ACCESS_KEY',
      'R2_BUCKET',
    ] as const;
    const presentesR2 = variablesR2.filter((clave) => entorno[clave] !== undefined);
    if (presentesR2.length > 0 && presentesR2.length < variablesR2.length) {
      for (const clave of variablesR2.filter((c) => entorno[c] === undefined)) {
        contexto.addIssue({
          code: 'custom',
          path: [clave],
          message: 'Configura las cuatro variables de R2 o ninguna.',
        });
      }
    }
    const smtpIncompleto = (entorno.SMTP_URL !== undefined) !== (entorno.MAIL_FROM !== undefined);
    if (smtpIncompleto) {
      contexto.addIssue({
        code: 'custom',
        path: [entorno.SMTP_URL === undefined ? 'SMTP_URL' : 'MAIL_FROM'],
        message: 'Configura SMTP_URL y MAIL_FROM juntas.',
      });
    }
    if (entorno.NODE_ENV === 'production' && (!entorno.SMTP_URL || !entorno.MAIL_FROM)) {
      contexto.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message:
          'La producción requiere SMTP_URL y MAIL_FROM para verificar correos e invitaciones.',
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
