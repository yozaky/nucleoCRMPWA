import { Injectable } from '@nestjs/common';
import { panelResumenSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { prepararPanel } from './panel-acceso.js';
import { ventasPanel } from './panel-ventas.js';
import { cobranzaPanel } from './panel-cobranza.js';
import { cotizacionesPanel } from './panel-cotizaciones.js';
import { inventarioPanel } from './panel-inventario.js';
import { tareasPanel } from './panel-tareas.js';
import { PanelCache, clavePanel } from './panel-cache.js';
@Injectable()
export class PanelService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
    private readonly cache: PanelCache,
  ) {}
  async resumen() {
    const c = await prepararPanel(this.tenant, this.autorizacion, this.derechos);
    const clave = await clavePanel(c),
      guardado = this.cache.leer(clave, c.ahora);
    if (guardado) return guardado;
    const [ventas, cobranza, cotizaciones, inventario, tareas] = await Promise.all([
      ventasPanel(c),
      cobranzaPanel(c),
      cotizacionesPanel(c),
      inventarioPanel(c),
      tareasPanel(c),
    ]);
    const resumen = panelResumenSchema.parse({
      generado_en: c.ahora.toISOString(),
      vigente_hasta: new Date(c.ahora.getTime() + 120_000).toISOString(),
      fecha_corte: c.calendario.fecha_corte,
      zona_horaria: c.zona_horaria,
      moneda: c.moneda,
      alcance: c.alcance,
      periodo: c.calendario.periodo,
      ventas,
      cobranza,
      cotizaciones,
      inventario,
      tareas,
    });
    this.cache.guardar(clave, resumen);
    return resumen;
  }
}
