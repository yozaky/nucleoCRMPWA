import { Injectable } from '@nestjs/common';
import { EstadoCuentaService } from './estado-cuenta.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { generarPdfEstadoCuenta } from '../documentos-venta/pdf-cotizacion.js';
import type { EstadoCuentaConsulta } from 'shared';
@Injectable()
export class EstadoCuentaPdfService {
  constructor(
    private readonly cuenta: EstadoCuentaService,
    private readonly derechos: DerechosService,
    private readonly tenant: TenantContext,
    private readonly bitacora: BitacoraService,
  ) {}
  async generar(
    id: string,
    periodo: Pick<EstadoCuentaConsulta, 'fecha_desde' | 'fecha_hasta' | 'moneda'>,
    auditoria: DatosAuditoria,
  ) {
    if (!(await this.derechos.vigentes()).capacidades.includes('cotizacion_pdf'))
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El plan no incluye estados de cuenta en PDF.',
      );
    const primera = await this.cuenta.consultar(id, { ...periodo, limit: 50 }),
      notas = [...primera.notas],
      pagos = [...primera.pagos];
    let cn = primera.siguiente_notas,
      cp = primera.siguiente_pagos;
    while (cn || cp) {
      const siguiente = await this.cuenta.consultar(id, {
        ...periodo,
        moneda: primera.moneda,
        limit: 50,
        ...(cn ? { cursor_notas: cn } : {}),
        ...(cp ? { cursor_pagos: cp } : {}),
      });
      if (cn) notas.push(...siguiente.notas);
      if (cp) pagos.push(...siguiente.pagos);
      cn = cn ? siguiente.siguiente_notas : null;
      cp = cp ? siguiente.siguiente_pagos : null;
      if (notas.length > 2000 || pagos.length > 2000)
        throw new ProblemException(
          409,
          'ESTADO_INVALIDO',
          'El periodo supera 2000 notas o pagos. Acota las fechas para descargar el PDF completo.',
        );
    }
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: this.tenant.sesion.empresa_id },
      select: { nombre_comercial: true },
    });
    const contenido = await generarPdfEstadoCuenta({
      empresa: empresa.nombre_comercial,
      cuenta: { ...primera, notas, pagos, siguiente_notas: null, siguiente_pagos: null },
    });
    await this.bitacora.registrar(
      { accion: 'exportar', entidad_tipo: 'estado_cuenta', entidad_id: id },
      auditoria,
    );
    return { contenido, nombre: `estado-cuenta-${primera.fecha_corte}.pdf` };
  }
}
