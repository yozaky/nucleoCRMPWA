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

interface PeriodoSuscripcion {
  estado: string;
  periodo_actual_fin: Date | null;
  gracia_hasta: Date | null;
  cancelar_al_final: boolean;
}

/** Deriva el acceso por fecha sin depender de que haya corrido un trabajo diario. */
export function resolverVigencia(suscripcion: PeriodoSuscripcion, ahora: Date) {
  let estado = suscripcionSchema.shape.estado.parse(suscripcion.estado);
  const fin = suscripcion.periodo_actual_fin;
  const gracia = suscripcion.gracia_hasta;
  if (estado === 'en_gracia') {
    if (!gracia || gracia <= ahora) estado = 'vencida';
  } else if (estado === 'activa' || estado === 'prueba') {
    if ((fin && fin <= ahora) || (estado === 'prueba' && !fin)) {
      if (suscripcion.cancelar_al_final && fin) estado = 'cancelada';
      else estado = gracia && gracia > ahora ? 'en_gracia' : 'vencida';
    }
  }
  const modo =
    estado === 'cancelada' ? 'exportacion' : estado === 'vencida' ? 'lectura' : 'escritura';
  return { estado_efectivo: estado, modo } as const;
}

export function regresoAGratis(
  suscripcion: PeriodoSuscripcion,
  planContratado: string,
  ahora: Date,
  vigencia = resolverVigencia(suscripcion, ahora),
): boolean {
  const fin =
    suscripcion.periodo_actual_fin ??
    (suscripcion.estado === 'en_gracia' ? suscripcion.gracia_hasta : null);
  return (
    planContratado !== 'gratis' &&
    suscripcion.estado !== 'prueba' &&
    fin !== null &&
    fin <= ahora &&
    vigencia.modo !== 'escritura' &&
    (vigencia.estado_efectivo === 'cancelada' ||
      !suscripcion.gracia_hasta ||
      suscripcion.gracia_hasta <= ahora)
  );
}
