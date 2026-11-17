import { Injectable } from '@nestjs/common';
import {
  avisoBandejaSchema,
  avisosListaSchema,
  crearId,
  TEXTOS_AVISO,
  tipoAvisoSchema,
  type AvisosConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { DerechosService } from '../planes/derechos.service.js';
import type { Notificacion } from '../generated/prisma/client.js';
/** Omite texto libre, destinatarios y referencias internas incluso si el productor los guardó. */
function publicar(f: Notificacion) {
  const tipo = tipoAvisoSchema.parse(f.tipo);
  return avisoBandejaSchema.parse({
    id: f.id,
    version: f.version,
    tipo,
    creado_en: f.creado_en.toISOString(),
    leida_en: f.leida_en?.toISOString() ?? null,
    ...TEXTOS_AVISO[tipo],
  });
}
@Injectable()
export class AvisosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly derechos: DerechosService,
  ) {}
  private async consultar() {
    if ((await this.derechos.vigentes()).modo === 'exportacion')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción solo permite exportar datos.');
  }
  async listar(q: AvisosConsulta) {
    await this.consultar();
    const { empresa_id, usuario_id } = this.tenant.sesion;
    const filas = await this.tenant.db.notificacion.findMany({
      where: {
        empresa_id,
        usuario_id,
        eliminado_en: null,
        ...(q.estado === 'no_leidas' ? { leida_en: null } : {}),
        ...(q.cursor ? { id: { lt: q.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
    });
    return avisosListaSchema.parse({
      datos: filas.slice(0, q.limit).map(publicar),
      siguiente_cursor: filas.length > q.limit ? filas[q.limit - 1]!.id : null,
    });
  }
  async leer(id: string, version: number) {
    await this.consultar();
    const { empresa_id, usuario_id } = this.tenant.sesion,
      db = this.tenant.db;
    const filtro = { empresa_id, usuario_id, id, eliminado_en: null };
    const fila = await db.notificacion.findFirst({ where: filtro });
    if (!fila) throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró el aviso.');
    if (fila.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El aviso cambió. Actualiza la bandeja y vuelve a intentar.',
      );
    if (!fila.leida_en) {
      const r = await db.notificacion.updateMany({
        where: { ...filtro, version },
        data: { leida_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
      });
      if (!r.count)
        throw new ProblemException(
          409,
          'VERSION_CONFLICT',
          'El aviso cambió. Actualiza la bandeja y vuelve a intentar.',
        );
    }
    return publicar(await db.notificacion.findFirstOrThrow({ where: filtro }));
  }
  async probar() {
    await this.consultar();
    const { empresa_id, usuario_id, membresia_id } = this.tenant.sesion,
      db = this.tenant.db;
    const notificacion = await db.notificacion.create({
      data: {
        empresa_id,
        usuario_id,
        creado_por: membresia_id,
        tipo: 'sistema',
        titulo: 'Aviso de Núcleo',
        cuerpo: 'Hay información pendiente por revisar.',
        ref_tipo: 'prueba',
        ref_id: crearId(),
      },
    });
    return publicar(notificacion);
  }
}
