import {
  authMeRespuestaSchema,
  empresaSuscripcionRespuestaSchema,
  fechaHoraSchema,
  idSchema,
  textoSchema,
} from 'shared';
import type { EmpresaSuscripcionRespuesta } from 'shared';
import type { LecturaSesionLocal, PerfilSesion } from '../core/acceso.service.js';

/** Solo identidad y derechos: sin perfil, nombres, correo, JWT ni refresh. */
const lecturaSchema = authMeRespuestaSchema.extend({
  usuario: authMeRespuestaSchema.shape.usuario.pick({ id: true }),
  empresa: authMeRespuestaSchema.shape.empresa.pick({ id: true }),
  capacidades: empresaSuscripcionRespuestaSchema.shape.capacidades,
  modo: empresaSuscripcionRespuestaSchema.shape.modo,
  verificada_en: fechaHoraSchema,
});
const guardadaSchema = lecturaSchema.extend({ epoca: idSchema, huella: textoSchema });
const VIGENCIA_LECTURA_MS = 30 * 24 * 60 * 60 * 1000;

export function crearLecturaSesion(
  perfil: PerfilSesion,
  suscripcion: EmpresaSuscripcionRespuesta,
  epoca: string,
  huella: string,
): string {
  return JSON.stringify(
    guardadaSchema.parse({
      usuario: { id: perfil.usuario.id },
      empresa: { id: perfil.empresa.id },
      membresia: perfil.membresia,
      permisos: perfil.permisos,
      capacidades: suscripcion.capacidades,
      modo: suscripcion.modo,
      verificada_en: new Date().toISOString(),
      epoca,
      huella,
    }),
  );
}

export function leerSesionGuardada(valor: string | null | undefined) {
  try {
    const guardada = guardadaSchema.parse(JSON.parse(valor ?? 'null'));
    const antiguedad = Date.now() - Date.parse(guardada.verificada_en);
    // Un reloj anterior a la comprobación tampoco prolonga el acceso local.
    if (antiguedad < 0 || antiguedad >= VIGENCIA_LECTURA_MS) return null;
    const { epoca, huella, ...lectura } = guardada;
    return { epoca, huella, lectura: lectura satisfies LecturaSesionLocal };
  } catch {
    return null;
  }
}
