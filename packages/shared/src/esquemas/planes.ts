import { z } from 'zod';
import { CAPACIDADES } from '../constantes.js';
import { enteroSchema } from './base.js';
import { planSchema, suscripcionSchema } from './identidad.js';

const limiteVigenteSchema = z.strictObject({
  maximo: enteroSchema.nullable(),
  // Cadenas exactas: los archivos se miden en MB decimales, sin redondear el uso.
  usado: z.string().regex(/^(?:0|[1-9]\d{0,18})(?:\.\d{1,6})?$/),
});

export const empresaSuscripcionRespuestaSchema = z.strictObject({
  suscripcion: suscripcionSchema.pick({
    id: true,
    empresa_id: true,
    estado: true,
    periodicidad: true,
    inicio_en: true,
    periodo_actual_fin: true,
    gracia_hasta: true,
    cancelar_al_final: true,
  }),
  estado_efectivo: suscripcionSchema.shape.estado,
  modo: z.enum(['escritura', 'lectura', 'exportacion']),
  plan: planSchema.pick({
    id: true,
    clave: true,
    nombre: true,
    precio_mensual_mxn: true,
    precio_anual_mxn: true,
  }),
  capacidades: z.array(z.enum(CAPACIDADES)),
  limites: z.strictObject({
    usuarios: limiteVigenteSchema,
    clientes: limiteVigenteSchema,
    productos: limiteVigenteSchema,
    archivos_mb: limiteVigenteSchema,
  }),
});

export type EmpresaSuscripcionRespuesta = z.infer<typeof empresaSuscripcionRespuestaSchema>;
