import { Injectable } from '@nestjs/common';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { COLA_ANONIMIZAR } from './anonimizar-cliente.service.js';
import {
  conservacionRespuestaSchema,
  fechaCalendarioEmpresa,
  type ConservacionEntrada,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PrivacidadAccesoService } from './privacidad-acceso.service.js';
type Programacion = {
  id: string;
  version: number;
  fecha: Date;
  motivo: string;
  estado: string;
  revisada_en: Date;
  ejecutada_en: Date | null;
};
@Injectable()
export class ConservacionService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PrivacidadAccesoService,
    private readonly bitacora: BitacoraService,
    private readonly colas: ColaJobsService,
  ) {}
  private async cliente(id: string) {
    const c = await this.tenant.db.cliente.findFirst({
      where: { id, empresa_id: this.tenant.sesion.empresa_id, eliminado_en: null },
      select: { id: true, nombre: true, version: true, bloqueado_en: true, anonimizado_en: true },
    });
    if (!c) throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró el cliente.');
    return c;
  }
  private async fila(id: string) {
    const filas = await this.tenant.db.$queryRaw<
      Programacion[]
    >`SELECT id,version,fecha,motivo,estado,revisada_en,ejecutada_en FROM conservacion_cliente WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND cliente_id=${id}::uuid`;
    return filas[0] ?? null;
  }
  async consultar(id: string) {
    await this.acceso.exigir();
    const c = await this.cliente(id),
      p = await this.fila(id);
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: this.tenant.sesion.empresa_id },
      select: { zona_horaria: true },
    });
    return conservacionRespuestaSchema.parse({
      cliente: {
        ...c,
        bloqueado_en: c.bloqueado_en?.toISOString() ?? null,
        anonimizado_en: c.anonimizado_en?.toISOString() ?? null,
      },
      zona_horaria: empresa.zona_horaria,
      programacion: p
        ? {
            ...p,
            fecha: p.fecha.toISOString().slice(0, 10),
            revisada_en: p.revisada_en.toISOString(),
            ejecutada_en: p.ejecutada_en?.toISOString() ?? null,
          }
        : null,
    });
  }
  async programar(id: string, e: ConservacionEntrada, a: DatosAuditoria) {
    await this.acceso.exigir(true);
    const c = await this.cliente(id),
      p = await this.fila(id);
    if (c.version !== e.cliente_version || (p?.version ?? null) !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El cliente o su programación cambió. Consulta antes de continuar.',
      );
    if (!c.bloqueado_en || c.anonimizado_en || p?.estado === 'ejecutada')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Primero bloquea al cliente. Un cliente anonimizado no admite programación.',
      );
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: this.tenant.sesion.empresa_id },
      select: { zona_horaria: true },
    });
    if (e.fecha < fechaCalendarioEmpresa(new Date(), empresa.zona_horaria))
      throw new ProblemException(
        400,
        'VALIDACION',
        'La fecha no puede ser anterior a hoy en el negocio.',
      );
    await this.tenant.db
      .$executeRaw`INSERT INTO conservacion_cliente(empresa_id,cliente_id,creado_por,fecha,motivo) VALUES(${this.tenant.sesion.empresa_id}::uuid,${id}::uuid,${this.tenant.sesion.membresia_id}::uuid,${e.fecha}::date,${e.motivo}) ON CONFLICT(empresa_id,cliente_id) DO UPDATE SET fecha=EXCLUDED.fecha,motivo=EXCLUDED.motivo,estado='programada',revisada_en=now(),creado_por=EXCLUDED.creado_por`;
    const fechaTrabajo = await this.tenant.db.$queryRaw<
      Array<{ instante: Date }>
    >`SELECT ${e.fecha}::date::timestamp AT TIME ZONE ${empresa.zona_horaria} instante`;
    const cola = await this.colas.obtener(),
      { fromPrisma } = await import('pg-boss');
    const instante = fechaTrabajo[0]?.instante;
    if (!instante) throw Error('No se pudo calcular la fecha de conservación.');
    const trabajo = await cola.send(
      COLA_ANONIMIZAR,
      { empresa_id: this.tenant.sesion.empresa_id, cliente_id: id },
      { startAfter: instante, db: fromPrisma(this.tenant.db) },
    );
    if (!trabajo) throw Error('No se pudo programar la conservación.');
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cliente_conservacion', entidad_id: id },
      a,
    );
    return this.consultar(id);
  }
  async cancelar(id: string, version: number, a: DatosAuditoria) {
    await this.acceso.exigir(true);
    await this.cliente(id);
    const p = await this.fila(id);
    if (!p) throw new ProblemException(404, 'NO_ENCONTRADO', 'No hay una programación.');
    if (p.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La programación cambió. Consulta antes de continuar.',
      );
    if (p.estado !== 'programada')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Solo se puede cancelar una programación pendiente.',
      );
    await this.tenant.db
      .$executeRaw`UPDATE conservacion_cliente SET estado='cancelada' WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND cliente_id=${id}::uuid`;
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'cliente_conservacion_cancelada', entidad_id: id },
      a,
    );
    return this.consultar(id);
  }
}
