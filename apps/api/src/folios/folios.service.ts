import { Injectable } from '@nestjs/common';
import { formatearFolio, TIPOS_DOCUMENTO, type TipoDocumento } from 'shared';
import { z } from 'zod';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';

/** Solo se llama después de autorizar el documento, dentro de su transacción. */
@Injectable()
export class FoliosService {
  constructor(private readonly tenant: TenantContext) {}
  async siguiente(entrada: TipoDocumento): Promise<string> {
    const tipo = z.enum(TIPOS_DOCUMENTO).parse(entrada);
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const referencia = formatearFolio(tipo, 1n);
    const prefijo = referencia.slice(0, referencia.lastIndexOf('-') + 1);
    const filas = await this.tenant.db.$queryRaw<Array<{ ultimo_numero: bigint }>>`
      UPDATE serie_folio SET ultimo_numero=ultimo_numero+1,actualizado_por=${membresia_id}::uuid
      WHERE empresa_id=${empresa_id}::uuid AND tipo_documento=${tipo} AND prefijo=${prefijo}
        AND eliminado_en IS NULL AND ultimo_numero<9223372036854775807
      RETURNING ultimo_numero`;
    const fila = filas[0];
    if (filas.length !== 1 || !fila)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La serie del documento no está disponible. Pide al dueño revisar su configuración.',
      );
    return formatearFolio(tipo, fila.ultimo_numero);
  }
}
