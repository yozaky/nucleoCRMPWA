import { z } from 'zod';
import { CODIGOS_ERROR, MAX_OPERACIONES_SYNC } from '../constantes.js';
import type { problemDetailsSchema } from './http.js';
export { problemDetailsSchema } from './http.js';
import {
  bigintSchema,
  camposEmpresa,
  camposEntidad,
  camposMixtos,
  fechaHoraSchema,
  fechaSchema,
  idSchema,
  jsonSchema,
  jsonObjetoSchema,
  nombreSchema,
  textoSchema,
  versionSchema,
} from './base.js';

// Las rutas privadas de almacenamiento no forman parte de los contratos públicos.
export const archivoSchema = z.strictObject({
  ...camposEntidad,
  categoria: z.enum(['logo', 'producto', 'comprobante', 'importacion', 'pdf']),
  nombre_original: z.string().min(1).max(255),
  mime: z.string().min(1).max(100),
  tamano_bytes: bigintSchema,
  sha256: z.string().regex(/^[a-f\d]{64}$/i),
  subido_por: idSchema.nullable(),
});
export const adjuntoSchema = z.strictObject({
  ...camposEntidad,
  archivo_id: idSchema,
  entidad_tipo: z.string().min(1).max(80),
  entidad_id: idSchema,
});
export const bitacoraAuditoriaSchema = z.strictObject({
  ...camposEmpresa,
  id: bigintSchema,
  usuario_id: idSchema.nullable(),
  dispositivo_id: idSchema.nullable(),
  accion: z.enum([
    'crear',
    'actualizar',
    'eliminar',
    'exportar',
    'login',
    'login_fallido',
    'cambio_rol',
    'cambio_plan',
    'arco',
    'consultar',
  ]),
  entidad_tipo: z.string().max(80).nullable(),
  entidad_id: idSchema.nullable(),
  cambios: jsonObjetoSchema.nullable(),
  ip_truncada: z.string().max(64).nullable(),
  request_id: z.string().max(100).nullable(),
  ocurrio_en: fechaHoraSchema,
});
export const notificacionSchema = z.strictObject({
  ...camposEntidad,
  usuario_id: idSchema,
  tipo: z.enum(['cobro', 'tarea', 'limite_plan', 'sistema']),
  titulo: nombreSchema,
  cuerpo: z.string().max(1000),
  ref_tipo: z.string().max(80).nullable(),
  ref_id: idSchema.nullable(),
  leida_en: fechaHoraSchema.nullable(),
  push_enviada_en: fechaHoraSchema.nullable(),
});
export const operacionSyncSchema = z.strictObject({
  ...camposEmpresa,
  op_id: idSchema,
  dispositivo_id: idSchema.nullable(),
  tipo: z.string().min(1).max(80),
  entidad_tipo: z.string().min(1).max(80),
  entidad_id: idSchema,
  resultado: z.enum(['ok', 'duplicada', 'conflicto', 'rechazada']),
  codigo_error: z.enum(CODIGOS_ERROR).nullable(),
  resultado_json: jsonSchema.nullable(),
  recibida_en: fechaHoraSchema,
});
export const avisoPrivacidadVersionSchema = z.strictObject({
  ...camposMixtos,
  tipo: z.enum(['integral', 'simplificado']),
  version: z.string().min(1).max(80),
  contenido: z.string().min(1).max(100_000),
  vigente_desde: fechaHoraSchema,
  vigente_hasta: fechaHoraSchema.nullable(),
});

function unaPersona(valor: { cliente_id: string | null; usuario_id: string | null }) {
  return (valor.cliente_id === null) !== (valor.usuario_id === null);
}
const camposPersona = { cliente_id: idSchema.nullable(), usuario_id: idSchema.nullable() };
const finalidades = ['principal', 'comunicaciones', 'marketing'] as const;
const derechos = ['acceso', 'rectificacion', 'cancelacion', 'oposicion', 'revocacion'] as const;
export const consentimientoSchema = z
  .strictObject({
    ...camposEntidad,
    ...camposPersona,
    finalidad: z.enum(finalidades),
    otorgado: z.boolean(),
    aviso_version_id: idSchema,
    medio: z.enum(['app', 'verbal', 'formulario', 'importado']),
    otorgado_en: fechaHoraSchema,
    revocado_en: fechaHoraSchema.nullable(),
  })
  .refine(unaPersona, 'Selecciona exactamente un cliente o un usuario.');
export const solicitudArcoSchema = z
  .strictObject({
    ...camposEntidad,
    ...camposPersona,
    derecho: z.enum(derechos),
    solicitante: nombreSchema,
    contacto: z.string().min(1).max(254),
    descripcion: textoSchema,
    estado: z.enum(['recibida', 'en_proceso', 'atendida', 'rechazada']),
    recibida_en: fechaHoraSchema,
    fecha_limite: fechaSchema,
    resuelta_en: fechaHoraSchema.nullable(),
    resolucion: textoSchema.nullable(),
    atendida_por: idSchema.nullable(),
  })
  .refine(unaPersona, 'Selecciona exactamente un cliente o un usuario.');
export const exportacionSchema = z.strictObject({
  ...camposEntidad,
  tipo: z.enum(['clientes', 'ventas', 'datos_de_cliente', 'empresa_completa']),
  estado: z.enum(['pendiente', 'lista', 'expirada']),
  archivo_id: idSchema.nullable(),
  solicitada_por: idSchema,
  expira_en: fechaHoraSchema,
});

export const tiposHistorialNegocio = [
  'clientes',
  'productos',
  'cotizaciones',
  'pedidos',
  'notas_venta',
  'pagos',
  'movimientos_inventario',
  'oportunidades',
  'tareas',
  'notas',
  'actividades',
] as const;

export const historialNegocioConsultaSchema = z.strictObject({
  tipo: z.enum(tiposHistorialNegocio),
  cursor: idSchema.optional(),
});

export const historialNegocioRespuestaSchema = z.strictObject({
  datos: z
    .array(
      z.strictObject({
        id: idSchema,
        titulo: z.string().max(200),
        detalle: z.string().max(200).nullable(),
        fecha: fechaHoraSchema,
      }),
    )
    .max(20),
  siguiente_cursor: idSchema.nullable(),
});

export type HistorialNegocioConsulta = z.infer<typeof historialNegocioConsultaSchema>;
export type HistorialNegocioRespuesta = z.infer<typeof historialNegocioRespuestaSchema>;

export const incidenteSeguridadSchema = z.strictObject({
  ...camposMixtos,
  descripcion: textoSchema,
  severidad: z.enum(['baja', 'media', 'alta']),
  detectado_en: fechaHoraSchema,
  notificado_en: fechaHoraSchema.nullable(),
  acciones: textoSchema.nullable(),
});

export const consentimientoCrearSchema = z
  .strictObject({
    ...camposPersona,
    finalidad: z.enum(finalidades),
    otorgado: z.boolean(),
    aviso_version_id: idSchema,
    medio: z.enum(['app', 'verbal', 'formulario', 'importado']),
  })
  .refine(unaPersona, 'Selecciona exactamente un cliente o un usuario.');
export const solicitudArcoCrearSchema = z
  .strictObject({
    ...camposPersona,
    derecho: z.enum(derechos),
    solicitante: nombreSchema,
    contacto: z.string().min(1).max(254),
    descripcion: z.string().min(1).max(10_000),
  })
  .refine(unaPersona, 'Selecciona exactamente un cliente o un usuario.');
export const solicitudArcoActualizarSchema = z
  .strictObject({
    version: versionSchema,
    estado: z.enum(['en_proceso', 'atendida', 'rechazada']),
    resolucion: z.string().trim().min(1).max(10_000).optional(),
  })
  .refine(
    (valor) => !['atendida', 'rechazada'].includes(valor.estado) || !!valor.resolucion,
    'Escribe la resolución de la solicitud.',
  );
export const exportacionCrearSchema = z
  .strictObject({
    tipo: z.enum(['clientes', 'ventas', 'datos_de_cliente', 'empresa_completa']),
    cliente_id: idSchema.optional(),
  })
  .refine(
    (v) => (v.tipo === 'datos_de_cliente') === (v.cliente_id !== undefined),
    'Indica un cliente únicamente al exportar sus datos.',
  );

export const paginacionSchema = z.strictObject({
  limit: z
    .string()
    .regex(/^[1-9]\d?$/)
    .transform(Number)
    .pipe(z.int().min(1).max(50))
    .optional()
    .default(50),
  cursor: z.string().min(1).max(2048).optional(),
  q: z.string().trim().max(200).optional(),
});
export const bitacoraConsultaSchema = paginacionSchema
  .pick({ limit: true })
  .extend({
    cursor: bigintSchema.optional(),
    accion: bitacoraAuditoriaSchema.shape.accion.optional(),
    entidad_tipo: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z][a-z0-9_]*$/)
      .optional(),
    entidad_id: idSchema.optional(),
    usuario_id: idSchema.optional(),
    desde: fechaHoraSchema.optional(),
    hasta: fechaHoraSchema.optional(),
  })
  .refine((v) => !v.desde || !v.hasta || Date.parse(v.desde) <= Date.parse(v.hasta), {
    message: 'La fecha inicial debe ser anterior o igual a la final.',
    path: ['hasta'],
  });
export const bitacoraListaRespuestaSchema = z.strictObject({
  datos: z.array(bitacoraAuditoriaSchema).max(50),
  siguiente_cursor: bigintSchema.nullable(),
});
export const ENTIDADES_SYNC = [
  'cliente',
  'contacto',
  'direccion',
  'etiqueta',
  'cliente_etiqueta',
  'nota',
  'tarea',
  'actividad',
  'oportunidad',
  'pipeline_etapa',
  'plantilla_mensaje',
  'cotizacion',
  'cotizacion_partida',
  'pedido',
  'pedido_partida',
  'nota_venta',
  'nota_venta_partida',
  'pago',
  'pago_aplicacion',
  'producto',
  'categoria_producto',
  'unidad_medida',
  'impuesto',
  'almacen',
  'existencia',
] as const;
// El registro de manejadores valida los datos con el esquema de cada operación (T3.2).
// El sobre no acepta empresa, usuario o permisos. Los datos requieren su manejador estricto.
export const operacionPushSchema = z
  .strictObject({
    op_id: idSchema,
    reemplaza_op_id: idSchema.optional(),
    tipo: z
      .string()
      .regex(/^[a-z_]+\.[a-z_]+$/)
      .max(80),
    entidad: z.enum(ENTIDADES_SYNC),
    entidad_id: idSchema,
    base_version: versionSchema.nullable(),
    datos: jsonObjetoSchema,
    creada_en: fechaHoraSchema,
  })
  .refine(
    (v) => v.tipo.split('.')[0] === v.entidad,
    'La operación debe corresponder con su entidad.',
  )
  .refine((v) => v.op_id !== v.reemplaza_op_id, 'El reintento necesita un identificador nuevo.');
export const syncPushEntradaSchema = z
  .strictObject({
    operaciones: z.array(operacionPushSchema).min(1).max(MAX_OPERACIONES_SYNC),
  })
  .refine(
    (v) => new Set(v.operaciones.map((op) => op.op_id)).size === v.operaciones.length,
    'No repitas una operación dentro del mismo lote.',
  );
const camposCambioSync = {
  entidad: z.enum(ENTIDADES_SYNC),
  id: idSchema,
  version: versionSchema,
  // Orden efectivo de visibilidad, independiente de la versión de la fila hija.
  marca: fechaHoraSchema.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/).optional(),
};
export const cambioSyncSchema = z.discriminatedUnion('accion', [
  z.strictObject({ ...camposCambioSync, accion: z.literal('upsert'), datos: jsonObjetoSchema }),
  z.strictObject({
    ...camposCambioSync,
    accion: z.literal('delete'),
    datos: jsonObjetoSchema.nullable(),
  }),
]);
export type Archivo = z.infer<typeof archivoSchema>;
export type Adjunto = z.infer<typeof adjuntoSchema>;
export type BitacoraAuditoria = z.infer<typeof bitacoraAuditoriaSchema>;
export type BitacoraConsulta = z.infer<typeof bitacoraConsultaSchema>;
export type Notificacion = z.infer<typeof notificacionSchema>;
export type OperacionSync = z.infer<typeof operacionSyncSchema>;
export type AvisoPrivacidadVersion = z.infer<typeof avisoPrivacidadVersionSchema>;
export type Consentimiento = z.infer<typeof consentimientoSchema>;
export type SolicitudArco = z.infer<typeof solicitudArcoSchema>;
export type Exportacion = z.infer<typeof exportacionSchema>;
export type ExportacionCrearEntrada = z.infer<typeof exportacionCrearSchema>;
export type IncidenteSeguridad = z.infer<typeof incidenteSeguridadSchema>;
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
export type OperacionPush = z.infer<typeof operacionPushSchema>;
export type CambioSync = z.infer<typeof cambioSyncSchema>;
