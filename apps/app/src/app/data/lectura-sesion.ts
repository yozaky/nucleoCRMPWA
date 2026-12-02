import {
  authMeRespuestaSchema,
  empresaSuscripcionRespuestaSchema,
  fechaHoraSchema,
  idSchema,
  monedaNegocioSchema,
  textoSchema,
} from 'shared';
import type { EmpresaSuscripcionRespuesta } from 'shared';
import type { LecturaSesionLocal, PerfilSesion } from '../core/acceso.service.js';

/** Solo identidad y derechos: sin perfil, nombres, correo, JWT ni refresh. */
const lecturaSchema = authMeRespuestaSchema.extend({
  usuario: authMeRespuestaSchema.shape.usuario.pick({ id: true }),
  empresa: authMeRespuestaSchema.shape.empresa
    .pick({ id: true })
    .extend({ moneda: monedaNegocioSchema.optional() }),
  capacidades: empresaSuscripcionRespuestaSchema.shape.capacidades,
  modo: empresaSuscripcionRespuestaSchema.shape.modo,
  verificada_en: fechaHoraSchema,
});
const guardadaSchema = lecturaSchema.extend({
  epoca: idSchema,
  huella: textoSchema,
  captura_hasta: fechaHoraSchema.optional(),
});
const VIGENCIA_LECTURA_MS = 30 * 24 * 60 * 60 * 1000;
const VIGENCIA_CAPTURA_MS = 72 * 60 * 60 * 1000;

function limiteCaptura(suscripcion: EmpresaSuscripcionRespuesta, verificada: number): string {
  const limiteLocal = verificada + VIGENCIA_CAPTURA_MS;
  const contrato = suscripcion.suscripcion;
  const cobertura = contrato.cancelar_al_final
    ? contrato.periodo_actual_fin
    : (contrato.gracia_hasta ?? contrato.periodo_actual_fin);
  const limite =
    suscripcion.plan.clave !== 'gratis' && cobertura
      ? Math.min(limiteLocal, Date.parse(cobertura))
      : limiteLocal;
  return new Date(limite).toISOString();
}

export function crearLecturaSesion(
  perfil: PerfilSesion,
  suscripcion: EmpresaSuscripcionRespuesta,
  epoca: string,
  huella: string,
): string {
  const verificada = Date.now();
  return JSON.stringify(
    guardadaSchema.parse({
      usuario: { id: perfil.usuario.id },
      empresa: { id: perfil.empresa.id, moneda: perfil.empresa.moneda },
      membresia: perfil.membresia,
      permisos: perfil.permisos,
      capacidades: suscripcion.capacidades,
      modo: suscripcion.modo,
      verificada_en: new Date(verificada).toISOString(),
      captura_hasta: limiteCaptura(suscripcion, verificada),
      epoca,
      huella,
    }),
  );
}

export function leerSesionGuardada(valor: string | null | undefined) {
  try {
    const guardada = guardadaSchema.parse(JSON.parse(valor ?? 'null'));
    const ahora = Date.now();
    const antiguedad = ahora - Date.parse(guardada.verificada_en);
    // Un reloj anterior a la comprobación tampoco prolonga el acceso local.
    if (antiguedad < 0 || antiguedad >= VIGENCIA_LECTURA_MS) return null;
    const { epoca, huella, ...lectura } = guardada;
    if (
      lectura.modo === 'escritura' &&
      (!lectura.captura_hasta ||
        antiguedad >= VIGENCIA_CAPTURA_MS ||
        Date.parse(lectura.captura_hasta) <= ahora)
    )
      lectura.modo = 'lectura';
    return { epoca, huella, lectura: lectura satisfies LecturaSesionLocal };
  } catch {
    return null;
  }
}
