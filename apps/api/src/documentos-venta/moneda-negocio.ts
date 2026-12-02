import { monedaNegocioSchema } from 'shared';
import type { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';

export async function monedaDelNegocio(tenant: TenantContext) {
  const empresa = await tenant.db.empresa.findUniqueOrThrow({
    where: { id: tenant.sesion.empresa_id },
    select: { moneda: true },
  });
  return monedaNegocioSchema.parse(empresa.moneda);
}

export async function monedaDeDocumentoNuevo(tenant: TenantContext, capturada?: string) {
  const moneda = await monedaDelNegocio(tenant);
  comprobarMonedaDocumento(moneda, capturada);
  return moneda;
}

export function comprobarMonedaDocumento(moneda: string, capturada?: string) {
  if (capturada !== undefined && capturada !== moneda)
    throw new ProblemException(
      409,
      'ESTADO_INVALIDO',
      'La moneda de la captura no coincide con la del documento. Revisa el importe.',
    );
}
