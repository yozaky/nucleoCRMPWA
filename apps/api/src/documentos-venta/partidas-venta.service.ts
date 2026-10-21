import { Injectable, NotFoundException } from '@nestjs/common';
import { calcularPartida, type CotizacionCrearEntrada } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
@Injectable()
export class PartidasVentaService {
  constructor(private readonly tenant: TenantContext) {}
  async preparar(entradas: CotizacionCrearEntrada['partidas']) {
    const resultado = [];
    for (const e of entradas) {
      let descripcion = e.descripcion,
        unidad = e.unidad,
        impuesto_id = e.impuesto_id ?? null;
      if (e.producto_id) {
        const filas = await this.tenant.db.$queryRaw<
          Array<{ nombre: string; unidad: string; impuesto_id: string }>
        >`SELECT p.nombre,u.abreviatura unidad,p.impuesto_id FROM producto p JOIN unidad_medida u ON u.id=p.unidad_id WHERE p.empresa_id=${this.tenant.sesion.empresa_id}::uuid AND p.id=${e.producto_id}::uuid AND p.activo AND p.eliminado_en IS NULL FOR SHARE OF p`;
        const p = filas[0];
        if (!p) throw new NotFoundException();
        descripcion = p.nombre;
        unidad = p.unidad;
        if (e.impuesto_id === undefined) impuesto_id = p.impuesto_id;
      }
      let tasa = e.tasa_impuesto,
        exento = e.exento ?? false;
      if (impuesto_id) {
        // Las filas del sistema son de solo consulta; FOR SHARE también exige la política UPDATE.
        let filas = await this.tenant.db.$queryRaw<
          Array<{ clave: string; tipo: string; tasa: string | null }>
        >`SELECT clave,tipo,tasa::text FROM impuesto WHERE id=${impuesto_id}::uuid AND empresa_id IS NULL AND eliminado_en IS NULL`;
        if (!filas.length)
          filas = await this.tenant.db.$queryRaw<
            Array<{ clave: string; tipo: string; tasa: string | null }>
          >`SELECT clave,tipo,tasa::text FROM impuesto WHERE id=${impuesto_id}::uuid AND empresa_id=${this.tenant.sesion.empresa_id}::uuid AND eliminado_en IS NULL FOR SHARE`;
        const i = filas[0];
        if (!i) throw new NotFoundException();
        tasa = i.tasa ?? '0.0000';
        exento = i.clave === 'exento';
        if (
          i.tipo !== 'IVA' ||
          calcularPartida({ ...e, exento: e.exento ?? false }).tasa_impuesto !== tasa ||
          (e.exento !== undefined && e.exento !== exento)
        )
          throw new ProblemException(
            400,
            'VALIDACION',
            'La tasa y condición exenta deben coincidir con el impuesto seleccionado.',
          );
      }
      const calculada = calcularPartida({ ...e, tasa_impuesto: tasa, exento });
      resultado.push({
        orden: e.orden,
        producto_id: e.producto_id ?? null,
        descripcion,
        unidad,
        impuesto_id,
        exento,
        cantidad: calculada.cantidad,
        precio_unitario: calculada.precio_unitario,
        precio_incluye_iva: calculada.precio_incluye_iva,
        descuento_pct: calculada.descuento_pct,
        tasa_impuesto: calculada.tasa_impuesto,
        importe: calculada.importe,
        impuesto_monto: calculada.impuesto_monto,
        total_partida: calculada.total_partida,
      });
    }
    return resultado;
  }
}
