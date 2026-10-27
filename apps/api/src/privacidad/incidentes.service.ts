import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  incidenteDetalleSchema,
  incidenteListaSchema,
  type IncidenteCrear,
  type IncidenteActualizar,
  type IncidenteConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { PrivacidadAccesoService } from './privacidad-acceso.service.js';
type Fila = {
  id: string;
  version: number;
  severidad: string;
  estado: string;
  descripcion: string;
  acciones: string | null;
  detectado_en: Date;
  creado_en: Date;
  notificado_en: Date | null;
  huella_creacion: string;
};
@Injectable()
export class IncidentesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PrivacidadAccesoService,
    private readonly bitacora: BitacoraService,
  ) {}
  private dto(f: Fila) {
    return incidenteDetalleSchema.parse({
      id: f.id,
      version: f.version,
      severidad: f.severidad,
      estado: f.estado,
      descripcion: f.descripcion,
      acciones: f.acciones,
      detectado_en: f.detectado_en.toISOString(),
      creado_en: f.creado_en.toISOString(),
      notificado_en: f.notificado_en?.toISOString() ?? null,
    });
  }
  private async fila(id: string) {
    const filas = await this.tenant.db.$queryRaw<
      Fila[]
    >`SELECT id,version,severidad,estado,descripcion,acciones,detectado_en,creado_en,notificado_en,huella_creacion FROM incidente_seguridad WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND id=${id}::uuid`;
    const f = filas[0];
    if (!f) throw new ProblemException(404, 'NO_ENCONTRADO', 'No se encontró el incidente.');
    return f;
  }
  async consultar(id: string) {
    await this.acceso.exigir();
    return this.dto(await this.fila(id));
  }
  async listar(q: IncidenteConsulta) {
    await this.acceso.exigir();
    const filas = await this.tenant.db.$queryRaw<
      Array<Pick<Fila, 'id' | 'version' | 'severidad' | 'estado' | 'detectado_en' | 'creado_en'>>
    >`SELECT id,version,severidad,estado,detectado_en,creado_en FROM incidente_seguridad WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND (${q.cursor ?? null}::uuid IS NULL OR id<${q.cursor ?? null}::uuid) AND (${q.estado ?? null}::text IS NULL OR estado=${q.estado ?? null}) ORDER BY id DESC LIMIT ${q.limit + 1}`;
    const datos = filas.slice(0, q.limit).map((f) => ({
      id: f.id,
      version: f.version,
      severidad: f.severidad,
      estado: f.estado,
      detectado_en: f.detectado_en.toISOString(),
      creado_en: f.creado_en.toISOString(),
    }));
    return incidenteListaSchema.parse({
      datos,
      siguiente_cursor: filas.length > q.limit ? (datos.at(-1)?.id ?? null) : null,
    });
  }
  async crear(e: IncidenteCrear, a: DatosAuditoria) {
    await this.acceso.exigir(true);
    if (Date.parse(e.detectado_en) > Date.now())
      throw new ProblemException(400, 'VALIDACION', 'La detección no puede estar en el futuro.');
    const huella = createHash('sha256')
      .update(JSON.stringify([e.descripcion, e.severidad, e.detectado_en]))
      .digest('hex');
    const cantidad = await this.tenant.db
      .$executeRaw`INSERT INTO incidente_seguridad(id,empresa_id,creado_por,descripcion,severidad,detectado_en,huella_creacion) VALUES(${e.id}::uuid,${this.tenant.sesion.empresa_id}::uuid,${this.tenant.sesion.membresia_id}::uuid,${e.descripcion},${e.severidad},${e.detectado_en}::timestamptz,${huella}) ON CONFLICT(id) DO NOTHING`;
    const f = await this.fila(e.id);
    if (f.huella_creacion !== huella)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El identificador corresponde a otra captura.',
      );
    if (cantidad)
      await this.bitacora.registrar(
        { accion: 'crear', entidad_tipo: 'incidente_seguridad', entidad_id: e.id },
        a,
      );
    return this.dto(f);
  }
  async actualizar(id: string, e: IncidenteActualizar, a: DatosAuditoria) {
    await this.acceso.exigir(true);
    const f = await this.fila(id);
    if (f.version !== e.version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El incidente cambió. Consulta antes de continuar.',
      );
    const estados = ['abierto', 'contenido', 'cerrado'];
    if (f.estado === 'cerrado' || estados.indexOf(e.estado) < estados.indexOf(f.estado))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'El incidente no admite este cambio de estado.',
      );
    if (
      e.notificado_en &&
      (Date.parse(e.notificado_en) > Date.now() ||
        Date.parse(e.notificado_en) < f.detectado_en.getTime())
    )
      throw new ProblemException(400, 'VALIDACION', 'Revisa la fecha de notificación realizada.');
    if (
      f.notificado_en &&
      (!e.notificado_en || Date.parse(e.notificado_en) !== f.notificado_en.getTime())
    )
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La fecha de notificación registrada se conserva.',
      );
    await this.tenant.db
      .$executeRaw`UPDATE incidente_seguridad SET estado=${e.estado},severidad=${e.severidad},acciones=${e.acciones},notificado_en=${e.notificado_en}::timestamptz WHERE empresa_id=${this.tenant.sesion.empresa_id}::uuid AND id=${id}::uuid`;
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'incidente_seguridad', entidad_id: id },
      a,
    );
    return this.dto(await this.fila(id));
  }
}
