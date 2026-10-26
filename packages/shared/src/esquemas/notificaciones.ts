import { z } from 'zod';
import { fechaHoraSchema, idSchema, versionSchema } from './base.js';
import { paginacionSchema } from './transversales.js';
export const tipoAvisoSchema = z.enum(['cobro', 'tarea', 'limite_plan', 'sistema']);
export const TEXTOS_AVISO = {
  cobro: {
    titulo: 'Cobros por revisar',
    cuerpo: 'Consulta los recordatorios de cobro.',
    destino: 'cobranza',
  },
  tarea: {
    titulo: 'Tareas por revisar',
    cuerpo: 'Consulta tus tareas pendientes.',
    destino: 'tareas',
  },
  limite_plan: {
    titulo: 'Revisa el uso del negocio',
    cuerpo: 'Consulta el plan y los límites disponibles.',
    destino: 'ajustes/plan',
  },
  sistema: {
    titulo: 'Aviso de Núcleo',
    cuerpo: 'Hay información pendiente por revisar.',
    destino: 'inicio',
  },
} as const;
export const avisoBandejaSchema = z
  .strictObject({
    id: idSchema,
    version: versionSchema,
    tipo: tipoAvisoSchema,
    creado_en: fechaHoraSchema,
    leida_en: fechaHoraSchema.nullable(),
    titulo: z.string().max(200),
    cuerpo: z.string().max(1000),
    destino: z.enum(['cobranza', 'tareas', 'ajustes/plan', 'inicio']),
  })
  .superRefine((a, c) => {
    const texto = TEXTOS_AVISO[a.tipo];
    if (a.titulo !== texto.titulo || a.cuerpo !== texto.cuerpo || a.destino !== texto.destino)
      c.addIssue({ code: 'custom', message: 'El aviso debe conservar su contenido genérico.' });
  });
export const avisosConsultaSchema = paginacionSchema.pick({ limit: true }).extend({
  cursor: idSchema.optional(),
  estado: z.enum(['todas', 'no_leidas']).prefault('todas'),
});
export const avisosListaSchema = z.strictObject({
  datos: z.array(avisoBandejaSchema).max(50),
  siguiente_cursor: idSchema.nullable(),
});
export const avisoLeerSchema = z.strictObject({ version: versionSchema });
export const dispositivoRegistrarSchema = z.strictObject({
  id: idSchema,
  plataforma: z.enum(['web', 'android']),
  nombre: z.string().trim().min(1).max(80).nullable().prefault(null),
});
export const dispositivoPublicoSchema = dispositivoRegistrarSchema;
/** Solo proveedores push conocidos; evita convertir la API en un cliente de URLs arbitrarias. */
export const endpointWebpushSchema = z
  .string()
  .max(2048)
  .refine((valor) => {
    try {
      const u = new URL(valor),
        h = u.hostname;
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        !u.hash &&
        u.pathname !== '/' &&
        (h === 'fcm.googleapis.com' ||
          h === 'web.push.apple.com' ||
          h === 'updates.push.services.mozilla.com' ||
          h.endsWith('.push.services.mozilla.com') ||
          h.endsWith('.notify.windows.com'))
      );
    } catch {
      return false;
    }
  }, 'La dirección push debe pertenecer al proveedor del navegador.');
export const claveWebpushSchema = z.string().regex(/^B[A-Za-z0-9_-]{86}$/);
export const pushRegistrarSchema = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('webpush'),
    endpoint: endpointWebpushSchema,
    claves: z.strictObject({
      p256dh: claveWebpushSchema,
      auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    }),
  }),
  z.strictObject({ tipo: z.literal('fcm'), token: z.string().regex(/^[A-Za-z0-9:_-]{20,4096}$/) }),
]);
export const pushEstadoSchema = z.strictObject({
  activa: z.boolean(),
  tipo: z.enum(['webpush', 'fcm']).nullable(),
});
export const pushConfiguracionSchema = z
  .strictObject({
    webpush_disponible: z.boolean(),
    clave_publica: claveWebpushSchema.nullable(),
    fcm_disponible: z.boolean(),
  })
  .refine((c) => c.webpush_disponible === (c.clave_publica !== null));
export const MENSAJE_PUSH = {
  notification: {
    title: 'Núcleo',
    body: 'Tienes avisos pendientes. Abre Núcleo para revisarlos.',
    tag: 'nucleo-avisos',
    data: {
      onActionClick: {
        default: { operation: 'navigateLastFocusedOrOpen', url: '/notificaciones' },
      },
    },
  },
} as const;
export type AvisoBandeja = z.infer<typeof avisoBandejaSchema>;
export type AvisosConsulta = z.infer<typeof avisosConsultaSchema>;
export type AvisosLista = z.infer<typeof avisosListaSchema>;
export type PushRegistrar = z.infer<typeof pushRegistrarSchema>;
