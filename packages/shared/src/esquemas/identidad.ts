import { z } from 'zod';
import {
  ALCANCES,
  CAPACIDADES,
  ESTADOS_MEMBRESIA,
  ESTADOS_SUSCRIPCION,
  LIMITES,
  MODULOS,
  PERMISOS,
  PLANES,
  ROLES,
} from '../constantes.js';
import {
  camposEntidad,
  camposGlobal,
  camposMixtos,
  correoSchema,
  cpSchema,
  enteroSchema,
  fechaHoraSchema,
  idSchema,
  importeSchema,
  nombreSchema,
  rfcSchema,
  telefonoSchema,
  monedaNegocioSchema,
  textoSchema,
  zonaHorariaSchema,
} from './base.js';

const idiomaSchema = z.literal('es-MX');
const monedaSchema = z.literal('MXN');
const versionDocumentoSchema = z.string().trim().min(1).max(80);
const tokenEntradaSchema = z
  .string()
  .min(32)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+$/);
const claveSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9_]*$/);
const passwordsComunes = new Set([
  '1234567890',
  '12345678901',
  '123456789012',
  '12345678910',
  'password123',
  'password1234',
  'qwerty12345',
  'contraseña123',
  'contrasena123',
  'abcdefghij',
  'iloveyou123',
  'admin12345',
  'bienvenido123',
]);

/** Conserva la contraseña original; la normalización solo consulta la lista de rechazo. */
export const passwordEntradaSchema = z
  .string()
  .min(10)
  .max(128)
  .refine(
    (valor) => !passwordsComunes.has(valor.trim().toLowerCase()) && !/^(.)\1+$/u.test(valor),
    'Elige una contraseña menos común.',
  );

/** Respuesta pública: excluye password_hash, incluso cuando exista en la fila interna. */
export const usuarioSchema = z.strictObject({
  ...camposGlobal,
  correo: correoSchema,
  correo_verificado_en: fechaHoraSchema.nullable(),
  nombre: nombreSchema,
  telefono: telefonoSchema.nullable(),
  idioma: idiomaSchema,
  estado: z.enum(['activo', 'bloqueado']),
  intentos_fallidos: enteroSchema,
  bloqueado_hasta: fechaHoraSchema.nullable(),
  ultimo_acceso_en: fechaHoraSchema.nullable(),
  creado_en: fechaHoraSchema,
  actualizado_en: fechaHoraSchema,
});

export const empresaSchema = z.strictObject({
  ...camposGlobal,
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  nombre_comercial: nombreSchema,
  razon_social: nombreSchema.nullable(),
  rfc: rfcSchema.nullable(),
  regimen_fiscal: z
    .string()
    .regex(/^\d{3}$/)
    .nullable(),
  cp_fiscal: cpSchema.nullable(),
  telefono: telefonoSchema.nullable(),
  correo: correoSchema.nullable(),
  logo_archivo_id: idSchema.nullable(),
  zona_horaria: zonaHorariaSchema,
  moneda: monedaNegocioSchema,
  permite_stock_negativo: z.boolean(),
  estado: z.enum(['activa', 'suspendida', 'cancelada']),
  terminos_version: versionDocumentoSchema.nullable(),
  terminos_aceptados_en: fechaHoraSchema.nullable(),
  creado_en: fechaHoraSchema,
  actualizado_en: fechaHoraSchema,
});

const datosNegocioSchema = empresaSchema.pick({
  nombre_comercial: true,
  razon_social: true,
  correo: true,
  telefono: true,
});
export const negocioPerfilSchema = datosNegocioSchema.extend({
  id: idSchema,
  correo: z.email().max(254).nullable(),
  telefono: z
    .string()
    .regex(/^\+[1-9]\d{1,14}$/)
    .nullable(),
  logo_archivo_id: idSchema.nullable(),
  moneda: monedaNegocioSchema,
  actualizado_en: fechaHoraSchema,
});
export const negocioEditarSchema = datosNegocioSchema.extend({
  actualizado_en: fechaHoraSchema,
  moneda: monedaNegocioSchema.optional(),
});

export const rolSchema = z.strictObject({
  ...camposMixtos,
  clave: z.enum(ROLES),
  nombre: nombreSchema,
  es_sistema: z.boolean(),
});

export const permisoSchema = z.strictObject({
  clave: z.enum(PERMISOS),
  modulo: claveSchema,
  descripcion: textoSchema,
});

export const rolPermisoSchema = z.strictObject({
  rol_id: idSchema,
  permiso_clave: z.enum(PERMISOS),
  alcance: z.enum(ALCANCES),
});

export const membresiaSchema = z.strictObject({
  ...camposEntidad,
  usuario_id: idSchema,
  rol_id: idSchema,
  estado: z.enum(ESTADOS_MEMBRESIA),
  alcance_datos: z.enum(ALCANCES),
  puede_cobrar: z.boolean(),
  desde: fechaHoraSchema,
  hasta: fechaHoraSchema.nullable(),
});

/** Respuesta pública: excluye token_hash; el token se recibe solo en la aceptación. */
export const invitacionSchema = z.strictObject({
  ...camposEntidad,
  correo: correoSchema,
  rol_id: idSchema,
  expira_en: fechaHoraSchema,
  aceptada_en: fechaHoraSchema.nullable(),
  invitada_por: idSchema,
});

/** Respuesta pública: excluye refresh_hash y cualquier token de renovación. */
export const sesionSchema = z.strictObject({
  ...camposGlobal,
  usuario_id: idSchema,
  empresa_id: idSchema,
  dispositivo_id: idSchema.nullable(),
  familia_id: idSchema,
  expira_en: fechaHoraSchema,
  revocada_en: fechaHoraSchema.nullable(),
  ip_truncada: z.string().max(80).nullable(),
  user_agent: z.string().max(1024).nullable(),
  creado_en: fechaHoraSchema,
});

export const dispositivoSchema = z.strictObject({
  ...camposGlobal,
  usuario_id: idSchema,
  plataforma: z.enum(['web', 'android', 'ios']),
  nombre: nombreSchema.nullable(),
  version_app: z.string().min(1).max(80).nullable(),
  ultimo_sync_en: fechaHoraSchema.nullable(),
});

/** Respuesta pública: excluye endpoint_o_token y claves de las suscripciones push. */
export const pushSuscripcionSchema = z.strictObject({
  ...camposGlobal,
  dispositivo_id: idSchema,
  tipo: z.enum(['webpush', 'fcm']),
  activa: z.boolean(),
});

/** Respuesta pública: excluye secreto_cifrado; TOTP permanece inactivo en el MVP. */
export const mfaMetodoSchema = z.strictObject({
  ...camposGlobal,
  usuario_id: idSchema,
  tipo: z.literal('totp'),
  confirmado_en: fechaHoraSchema.nullable(),
});

export const planSchema = z.strictObject({
  ...camposGlobal,
  clave: z.enum(PLANES),
  nombre: nombreSchema,
  precio_mensual_mxn: importeSchema,
  precio_anual_mxn: importeSchema,
  dias_prueba: enteroSchema,
  visible: z.boolean(),
  orden: enteroSchema,
});

export const capacidadSchema = z
  .strictObject({
    clave: z.enum(CAPACIDADES),
    tipo: z.enum(['modulo', 'funcion']),
    nombre: nombreSchema,
    descripcion: textoSchema.nullable(),
  })
  .refine(
    (valor) => MODULOS.some((modulo) => modulo === valor.clave) === (valor.tipo === 'modulo'),
    { message: 'La capacidad no corresponde al tipo indicado.', path: ['tipo'] },
  );

export const planCapacidadSchema = z.strictObject({
  plan_id: idSchema,
  capacidad_clave: z.enum(CAPACIDADES),
});

export const planLimiteSchema = z.strictObject({
  plan_id: idSchema,
  limite_clave: z.enum(LIMITES),
  valor: enteroSchema.nullable(),
});

export const suscripcionSchema = z.strictObject({
  ...camposEntidad,
  plan_id: idSchema,
  estado: z.enum(ESTADOS_SUSCRIPCION),
  periodicidad: z.enum(['mensual', 'anual']),
  inicio_en: fechaHoraSchema,
  periodo_actual_fin: fechaHoraSchema.nullable(),
  gracia_hasta: fechaHoraSchema.nullable(),
  cancelar_al_final: z.boolean(),
  proveedor_pago: z.enum(['manual', 'mercadopago', 'stripe']),
  referencia_externa: z.string().max(200).nullable(),
});

export const suscripcionAjusteSchema = z
  .strictObject({
    ...camposEntidad,
    suscripcion_id: idSchema,
    tipo: z.enum(['capacidad', 'limite']),
    clave: z.union([z.enum(CAPACIDADES), z.enum(LIMITES)]),
    valor: z.int().min(-2_147_483_648).max(2_147_483_647).nullable(),
    activo: z.boolean(),
    vigente_hasta: fechaHoraSchema.nullable(),
    motivo: textoSchema.nullable(),
  })
  .refine(
    (valor) =>
      valor.tipo === 'capacidad'
        ? CAPACIDADES.some((clave) => clave === valor.clave)
        : LIMITES.some((clave) => clave === valor.clave),
    { message: 'La clave no corresponde al tipo de ajuste.', path: ['clave'] },
  );

export const cobroSuscripcionSchema = z.strictObject({
  ...camposEntidad,
  suscripcion_id: idSchema,
  monto: importeSchema,
  moneda: monedaSchema,
  estado: z.enum(['pendiente', 'pagado', 'fallido']),
  proveedor: z.string().max(80).nullable(),
  referencia_externa: z.string().max(200).nullable(),
  periodo_inicio: fechaHoraSchema.nullable(),
  periodo_fin: fechaHoraSchema.nullable(),
  pagado_en: fechaHoraSchema.nullable(),
});

export const usoEmpresaSchema = z.strictObject({
  ...camposEntidad,
  limite_clave: z.enum(LIMITES),
  periodo: z.string().regex(/^(?:total|\d{4}-(?:0[1-9]|1[0-2]))$/),
  valor: importeSchema,
});

export const registroEntradaSchema = z.strictObject({
  correo: correoSchema,
  password: passwordEntradaSchema,
  nombre: nombreSchema,
  nombre_empresa: nombreSchema,
  acepta_terminos: z.literal(true),
  terminos_version: versionDocumentoSchema,
  acepta_aviso_privacidad: z.literal(true),
  aviso_privacidad_version: versionDocumentoSchema,
});

export const loginEntradaSchema = z.strictObject({
  correo: correoSchema,
  password: z.string().min(10).max(128),
  membresia_id: idSchema.optional(),
});

/** La PWA renueva con cookie; el adaptador nativo exige el token en el cuerpo. */
export const refreshEntradaSchema = z.strictObject({
  refresh_token: tokenEntradaSchema.optional(),
});

export const olvidePasswordEntradaSchema = z.strictObject({ correo: correoSchema });
export const restablecerPasswordEntradaSchema = z.strictObject({
  token: tokenEntradaSchema,
  password: passwordEntradaSchema,
});
export const verificarCorreoEntradaSchema = z.strictObject({ token: tokenEntradaSchema });

export const authMensajeRespuestaSchema = z.strictObject({ mensaje: z.string().min(1).max(300) });
export const authAccesoRespuestaSchema = z.strictObject({
  access_token: z.string().min(100).max(4096),
  token_type: z.literal('Bearer'),
  expires_in: z.literal(900),
  refresh_token: tokenEntradaSchema.optional(),
});
export const fotoGoogleUrlSchema = z
  .string()
  .max(1500)
  .refine((valor) => {
    try {
      const url = new URL(valor);
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        /^lh\d+\.googleusercontent\.com$/.test(url.hostname) &&
        url.pathname.length > 1
      );
    } catch {
      return false;
    }
  }, 'La foto debe proceder del servicio de imágenes de Google.');
export const authMeRespuestaSchema = z.strictObject({
  // En salida se validan valores canónicos; no se ejecutan transformaciones de captura.
  usuario: usuarioSchema.pick({ id: true, nombre: true, idioma: true }).extend({
    correo: z.email().max(254),
    foto_google_url: fotoGoogleUrlSchema.nullable().optional(),
    telefono: z
      .string()
      .regex(/^\+[1-9]\d{1,14}$/)
      .nullable(),
  }),
  empresa: empresaSchema.pick({
    id: true,
    nombre_comercial: true,
    zona_horaria: true,
    moneda: true,
    permite_stock_negativo: true,
  }),
  membresia: z.strictObject({ id: idSchema, rol: z.enum(ROLES), alcance_datos: z.enum(ALCANCES) }),
  permisos: z.array(z.strictObject({ clave: z.enum(PERMISOS), alcance: z.enum(ALCANCES) })),
});
const documentoRegistroSchema = z.strictObject({
  version: versionDocumentoSchema,
  contenido: z.string().min(1).max(20_000),
});
export const documentosRegistroRespuestaSchema = z.strictObject({
  borrador: z.literal(true),
  terminos: documentoRegistroSchema,
  encargo: documentoRegistroSchema,
  aviso_privacidad: z.strictObject({
    version: versionDocumentoSchema,
    integral: z.string().min(1).max(20_000),
    simplificado: z.string().min(1).max(20_000),
  }),
});

/** La empresa se obtiene de una membresía comprobada de la cuenta del refresh. */
export const cambiarEmpresaEntradaSchema = refreshEntradaSchema.extend({
  membresia_id: idSchema,
});
export const authEmpresasEntradaSchema = refreshEntradaSchema.extend({
  limit: z.int().min(1).max(50).default(50),
  cursor: idSchema.optional(),
});
export const authEmpresasRespuestaSchema = z.strictObject({
  datos: z
    .array(
      z.strictObject({
        membresia_id: idSchema,
        empresa: empresaSchema.pick({ id: true, nombre_comercial: true }),
        rol: z.enum(ROLES),
        actual: z.boolean(),
      }),
    )
    .max(50),
  siguiente_cursor: idSchema.nullable(),
});

/** La capacidad contador y los permisos de invitación se verifican en el servidor. */
export const invitacionCrearEntradaSchema = z.strictObject({
  correo: correoSchema,
  rol: z.enum(['vendedor', 'caja_almacen', 'contador']),
});
export const invitacionAceptarEntradaSchema = registroEntradaSchema
  .pick({
    password: true,
    acepta_terminos: true,
    terminos_version: true,
    acepta_aviso_privacidad: true,
    aviso_privacidad_version: true,
  })
  .extend({
    token: tokenEntradaSchema,
    nombre: nombreSchema.optional(),
    devolver_membresia: z.literal(true).optional(),
  });
export const invitacionAceptarRespuestaSchema = authMensajeRespuestaSchema.extend({
  membresia_id: idSchema.optional(),
});

/** Cambia solo el perfil propio; no modifica correo, estado, empresa ni permisos. */
export const usuarioPerfilActualizarEntradaSchema = z
  .strictObject({
    nombre: nombreSchema.optional(),
    telefono: telefonoSchema.nullable().optional(),
    idioma: idiomaSchema.optional(),
  })
  .refine(
    (valor) => Object.values(valor).some((campo) => campo !== undefined),
    'Indica al menos un campo del perfil para actualizar.',
  );

/**
 * Entrada para autenticación con Google: el cliente entrega el ID Token
 * emitido por Google Identity Services (credential de tipo JWT) o un
 * código de autorización para el flujo servidor-servidor.
 * Al menos uno de los dos campos debe estar presente.
 */
export const googleAuthEntradaSchema = z
  .strictObject({
    /** ID Token firmado por Google (preferido en web y Android con GIS). */
    id_token: z.string().min(100).max(4096).optional(),
    /** Código de autorización para el flujo servidor-servidor (solo si no hay id_token). */
    code: z.string().min(10).max(1024).optional(),
  })
  .refine(
    (v) => v.id_token !== undefined || v.code !== undefined,
    'Se requiere id_token o code para autenticar con Google.',
  );

export type GoogleAuthEntrada = z.infer<typeof googleAuthEntradaSchema>;

export type Usuario = z.infer<typeof usuarioSchema>;
export type Empresa = z.infer<typeof empresaSchema>;
export type RolEntidad = z.infer<typeof rolSchema>;
export type PermisoEntidad = z.infer<typeof permisoSchema>;
export type RolPermiso = z.infer<typeof rolPermisoSchema>;
export type Membresia = z.infer<typeof membresiaSchema>;
export type Invitacion = z.infer<typeof invitacionSchema>;
export type Sesion = z.infer<typeof sesionSchema>;
export type Dispositivo = z.infer<typeof dispositivoSchema>;
export type PushSuscripcion = z.infer<typeof pushSuscripcionSchema>;
export type MfaMetodo = z.infer<typeof mfaMetodoSchema>;
export type Plan = z.infer<typeof planSchema>;
export type CapacidadEntidad = z.infer<typeof capacidadSchema>;
export type PlanCapacidad = z.infer<typeof planCapacidadSchema>;
export type PlanLimite = z.infer<typeof planLimiteSchema>;
export type Suscripcion = z.infer<typeof suscripcionSchema>;
export type SuscripcionAjuste = z.infer<typeof suscripcionAjusteSchema>;
export type CobroSuscripcion = z.infer<typeof cobroSuscripcionSchema>;
export type UsoEmpresa = z.infer<typeof usoEmpresaSchema>;
export type RegistroEntrada = z.infer<typeof registroEntradaSchema>;
export type LoginEntrada = z.infer<typeof loginEntradaSchema>;
export type RefreshEntrada = z.infer<typeof refreshEntradaSchema>;
export type OlvidePasswordEntrada = z.infer<typeof olvidePasswordEntradaSchema>;
export type RestablecerPasswordEntrada = z.infer<typeof restablecerPasswordEntradaSchema>;
export type VerificarCorreoEntrada = z.infer<typeof verificarCorreoEntradaSchema>;
export type CambiarEmpresaEntrada = z.infer<typeof cambiarEmpresaEntradaSchema>;
export type AuthEmpresasEntrada = z.infer<typeof authEmpresasEntradaSchema>;
export type AuthEmpresasRespuesta = z.infer<typeof authEmpresasRespuestaSchema>;
export type InvitacionCrearEntrada = z.infer<typeof invitacionCrearEntradaSchema>;
export type InvitacionAceptarEntrada = z.infer<typeof invitacionAceptarEntradaSchema>;
export type UsuarioPerfilActualizarEntrada = z.infer<typeof usuarioPerfilActualizarEntradaSchema>;
