import { NotFoundException } from '@nestjs/common';
import { calendarioPanel, monedaNegocioSchema, type Capacidad, type Permiso } from 'shared';
import type { TenantContext } from '../common/tenant-context.js';
import type { AutorizacionService } from '../auth/autorizacion.service.js';
import type { DerechosService } from '../planes/derechos.service.js';
import { ProblemException } from '../common/problem-details.filter.js';

/** Solo recibe identidad autenticada y servicios que ya están en la transacción RLS. */
export async function prepararPanel(
  tenant: TenantContext,
  autorizacion: AutorizacionService,
  derechos: DerechosService,
) {
  const perfil = await autorizacion.perfil();
  const permiso = perfil.permisos.find((p) => p.clave === 'panel.ver');
  if (!permiso)
    throw new ProblemException(403, 'SIN_PERMISO', 'No tienes permiso para consultar el panel.');
  const d = await derechos.vigentes();
  if (!d.capacidades.includes('panel'))
    throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye el panel.');
  if (d.modo === 'exportacion')
    throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar.');
  const empresa = tenant.sesion.empresa_id;
  // Comparte el bloqueo con las lecturas financieras y evita ver una escritura monetaria parcial.
  const [reloj] = await tenant.db.$queryRaw<
    Array<{ ahora: Date; zona_horaria: string; moneda: string }>
  >`
    SELECT clock_timestamp() ahora,zona_horaria,moneda FROM empresa WHERE id=${empresa}::uuid FOR SHARE`;
  if (!reloj) throw new NotFoundException();
  return {
    db: tenant.db,
    empresa_id: empresa,
    membresia_id: tenant.sesion.membresia_id,
    usuario_id: tenant.sesion.usuario_id,
    rol: tenant.sesion.rol,
    permisos: perfil.permisos,
    capacidades: d.capacidades,
    modo: d.modo,
    alcance: permiso.alcance,
    ahora: reloj.ahora,
    zona_horaria: reloj.zona_horaria,
    moneda: monedaNegocioSchema.parse(reloj.moneda),
    calendario: calendarioPanel(reloj.ahora, reloj.zona_horaria),
  };
}
export type ContextoPanel = Awaited<ReturnType<typeof prepararPanel>>;
export function permitePanel(c: ContextoPanel, capacidad: Capacidad, ...permisos: Permiso[]) {
  return (
    c.capacidades.includes(capacidad) &&
    permisos.every((k) => c.permisos.some((p) => p.clave === k))
  );
}
export function propioPanel(c: ContextoPanel, permiso: Permiso) {
  return c.permisos.find((p) => p.clave === permiso)?.alcance === 'propios';
}
