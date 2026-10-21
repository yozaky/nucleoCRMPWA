import { NotFoundException } from '@nestjs/common';
import type { TenantContext } from '../common/tenant-context.js';
import type { CotizacionPartida } from 'shared';
export async function contactosPdf(tenant: TenantContext, cliente_id: string) {
  const empresa_id = tenant.sesion.empresa_id;
  const empresa = await tenant.db.empresa.findUnique({
    where: { id: empresa_id },
    select: {
      nombre_comercial: true,
      razon_social: true,
      rfc: true,
      telefono: true,
      correo: true,
    },
  });
  const cliente = await tenant.db.cliente.findUnique({
    where: { empresa_id_id: { empresa_id, id: cliente_id } },
    select: {
      nombre: true,
      ...(tenant.sesion.rol === 'caja_almacen' ? {} : { razon_social: true, rfc: true }),
    },
  });
  if (!empresa || !cliente) throw new NotFoundException();

  return {
    empresa: {
      nombre: empresa.nombre_comercial,
      razon_social: empresa.razon_social,
      rfc: empresa.rfc,
      telefono: empresa.telefono,
      correo: empresa.correo,
    },
    cliente,
  };
}
export function partidasPdf(
  partidas: Pick<
    CotizacionPartida,
    | 'descripcion'
    | 'unidad'
    | 'cantidad'
    | 'precio_unitario'
    | 'precio_incluye_iva'
    | 'descuento_pct'
    | 'tasa_impuesto'
    | 'exento'
    | 'importe'
    | 'impuesto_monto'
    | 'total_partida'
  >[],
) {
  return partidas.map(
    ({
      descripcion,
      unidad,
      cantidad,
      precio_unitario,
      precio_incluye_iva,
      descuento_pct,
      tasa_impuesto,
      exento,
      importe,
      impuesto_monto,
      total_partida,
    }) => ({
      descripcion,
      unidad,
      cantidad,
      precio_unitario,
      precio_incluye_iva,
      descuento_pct,
      tasa_impuesto,
      exento,
      importe,
      impuesto_monto,
      total_partida,
    }),
  );
}
