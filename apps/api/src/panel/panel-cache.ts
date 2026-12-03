import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { panelResumenSchema, type PanelResumen } from 'shared';
import type { ContextoPanel } from './panel-acceso.js';
@Injectable()
export class PanelCache {
  private readonly entradas = new Map<string, PanelResumen>();
  leer(clave: string, ahora: Date): PanelResumen | null {
    for (const [k, v] of this.entradas)
      if (Date.parse(v.vigente_hasta) <= ahora.getTime()) this.entradas.delete(k);
    const copia = this.entradas.get(clave);
    return copia ? panelResumenSchema.parse(copia) : null;
  }
  guardar(clave: string, resumen: PanelResumen) {
    const copia = panelResumenSchema.parse(resumen);
    this.entradas.delete(clave);
    while (this.entradas.size >= 200) this.entradas.delete(this.entradas.keys().next().value!);
    this.entradas.set(clave, copia);
  }
}
/** Invalida cambios comerciales y de privacidad aunque los derechos del rol no hayan cambiado. */
export async function clavePanel(c: ContextoPanel) {
  const [r] = await c.db.$queryRaw<Array<{ revision: string }>>`
    SELECT md5(string_agg(v,'|' ORDER BY tabla)) revision FROM (
      SELECT 1 tabla,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') v FROM cliente WHERE empresa_id=${c.empresa_id}::uuid
      UNION ALL SELECT 2,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') FROM nota_venta WHERE empresa_id=${c.empresa_id}::uuid
      UNION ALL SELECT 3,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') FROM cotizacion WHERE empresa_id=${c.empresa_id}::uuid
      UNION ALL SELECT 4,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') FROM tarea WHERE empresa_id=${c.empresa_id}::uuid
      UNION ALL SELECT 5,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') FROM producto WHERE empresa_id=${c.empresa_id}::uuid
      UNION ALL SELECT 6,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') FROM almacen WHERE empresa_id=${c.empresa_id}::uuid
      UNION ALL SELECT 7,COALESCE(string_agg(id::text||':'||version::text,',' ORDER BY id),'') FROM existencia WHERE empresa_id=${c.empresa_id}::uuid
    ) revisiones`;
  if (!r) throw new Error('No se pudo comprobar la revisión del panel.');
  return createHash('sha256')
    .update(
      JSON.stringify({
        empresa: c.empresa_id,
        usuario: c.usuario_id,
        membresia: c.membresia_id,
        rol: c.rol,
        alcance: c.alcance,
        permisos: c.permisos,
        capacidades: [...c.capacidades].sort(),
        modo: c.modo,
        zona: c.zona_horaria,
        moneda: c.moneda,
        hoy: c.calendario.fecha_corte,
        revision: r.revision,
      }),
    )
    .digest('hex');
}
