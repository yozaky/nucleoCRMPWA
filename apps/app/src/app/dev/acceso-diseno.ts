import { CAPACIDADES, authMeRespuestaSchema, empresaSuscripcionRespuestaSchema } from 'shared';
import semilla from '../../../../api/prisma/semilla.json';
import { AccesoService } from '../core/acceso.service.js';

/** Solo lo importan las rutas de desarrollo, reemplazadas al compilar producción. */
export function crearAccesoDiseno(basico = false): AccesoService {
  let claveRol = 'dueno';
  try {
    claveRol = globalThis.sessionStorage?.getItem('nu_diseno_rol') ?? claveRol;
  } catch {
    // La galería sigue disponible cuando el navegador bloquea el almacenamiento.
  }
  const rol = semilla.roles.find((r) => r.clave === claveRol) ?? semilla.roles[0];
  if (!rol) throw new Error('Faltan los roles sintéticos de la galería.');
  const empresaId = '019a0000-0000-7000-8000-000000000002';
  const acceso = new AccesoService();
  acceso.confirmar(
    authMeRespuestaSchema.parse({
      usuario: {
        id: '019a0000-0000-7000-8000-000000000001',
        nombre: 'Persona de ejemplo',
        correo: 'diseno@example.invalid',
        telefono: null,
        idioma: 'es-MX',
      },
      empresa: {
        id: empresaId,
        nombre_comercial: 'Comercial de ejemplo',
        zona_horaria: 'America/Mexico_City',
        moneda: 'MXN',
        permite_stock_negativo: false,
      },
      membresia: {
        id: '019a0000-0000-7000-8000-000000000003',
        rol: rol.clave,
        alcance_datos: 'todos',
      },
      permisos: Object.entries(rol.permisos).map(([clave, alcance]) => ({ clave, alcance })),
    }),
    empresaSuscripcionRespuestaSchema.parse({
      suscripcion: {
        id: '019a0000-0000-7000-8000-000000000004',
        empresa_id: empresaId,
        estado: 'activa',
        periodicidad: 'mensual',
        inicio_en: '2026-10-01T00:00:00.000Z',
        periodo_actual_fin: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        gracia_hasta: null,
        cancelar_al_final: false,
      },
      estado_efectivo: 'activa',
      modo: 'escritura',
      capacidades: basico ? ['crm'] : [...CAPACIDADES],
      plan: {
        id: '019a0000-0000-7000-8000-000000000005',
        clave: 'negocio',
        nombre: 'Plan de ejemplo',
        precio_mensual_mxn: '0.00',
        precio_anual_mxn: '0.00',
      },
      limites: {
        usuarios: { usado: '1', maximo: null },
        clientes: { usado: '0', maximo: null },
        productos: { usado: '0', maximo: null },
        archivos_mb: { usado: '0', maximo: null },
      },
    }),
  );
  return acceso;
}
