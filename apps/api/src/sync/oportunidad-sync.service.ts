import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  compararImportes,
  oportunidadCrearEntradaSchema,
  oportunidadSyncActualizarSchema,
  oportunidadSyncMoverSchema,
  oportunidadSyncEliminarSchema,
  type OperacionPush,
  type ResultadoSync,
  type OportunidadActualizarEntrada,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { OportunidadesService } from '../crm/oportunidades.service.js';
import { CrmAccesoService } from '../crm/crm-acceso.service.js';
import { datosOportunidad } from '../crm/oportunidad-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';
type Publica = ReturnType<typeof datosOportunidad>;
@Injectable()
export class OportunidadSyncService implements ManejadorSync {
  readonly entidad = 'oportunidad' as const;
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: CrmAccesoService,
    private readonly oportunidades: OportunidadesService,
    private readonly bitacora: BitacoraService,
  ) {}
  async autorizarRepeticion(op: OperacionPush) {
    try {
      const f = await this.oportunidades.recuperar(op.entidad_id, true);
      if (f.eliminado_en && op.tipo !== 'oportunidad.eliminar') throw new NotFoundException();
    } catch (e) {
      if (e instanceof NotFoundException)
        throw new ProblemException(
          403,
          'SIN_PERMISO',
          'La respuesta anterior ya no está disponible.',
        );
      throw e;
    }
  }
  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    const crear = op.tipo === 'oportunidad.crear';
    const editar = op.tipo === 'oportunidad.actualizar';
    const mover = op.tipo === 'oportunidad.mover';
    const eliminar = op.tipo === 'oportunidad.eliminar';
    if (!crear && !editar && !mover && !eliminar)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La operación de oportunidades no está disponible.',
      );
    if (crear !== (op.base_version === null))
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa la versión de origen de la oportunidad.',
      );
    const schema = crear
      ? oportunidadCrearEntradaSchema
      : editar
        ? oportunidadSyncActualizarSchema
        : mover
          ? oportunidadSyncMoverSchema
          : oportunidadSyncEliminarSchema;
    if (!schema.safeParse(op.datos).success)
      throw new ProblemException(400, 'VALIDACION', 'Revisa los campos de la oportunidad.');
    await this.acceso.autorizar('crm.oportunidades', true);
    if (crear) {
      const e = oportunidadCrearEntradaSchema.parse(op.datos);
      await this.acceso.cliente(e.cliente_id);
      const referencia = await this.tenant.db.oportunidad.findFirst({
        where: { empresa_id: this.tenant.sesion.empresa_id, id: op.entidad_id },
        select: { cliente_id: true },
      });
      if (referencia) {
        if (referencia.cliente_id !== e.cliente_id) throw new NotFoundException();
        const fila = await this.oportunidades.recuperar(op.entidad_id, true);
        return this.resultado(op, datosOportunidad(fila), true);
      }
      return this.resultado(
        op,
        await this.oportunidades.crear(
          e,
          contexto.auditoria,
          op.entidad_id,
          contexto.dispositivo_id,
        ),
        false,
      );
    }
    const fila = await this.oportunidades.recuperar(op.entidad_id, true);
    const canon = datosOportunidad(fila);
    const base = op.base_version;
    if (base === null) throw new Error('La versión de origen ya se comprobó.');
    if (base > fila.version) return this.resultado(op, canon, true);
    if (eliminar) {
      if (fila.eliminado_en) return this.resultado(op, canon, false);
      const f = await this.oportunidades.retirarSync(fila);
      await this.auditar(op, contexto, 'eliminar');
      return this.resultado(op, f, false);
    }
    if (fila.eliminado_en) return this.resultado(op, canon, true);
    const marcas = z.record(z.string(), z.int().positive()).parse(fila.versiones_campos);
    if (mover) {
      const e = oportunidadSyncMoverSchema.parse(op.datos);
      if (
        (marcas['etapa_id'] ?? fila.version) > base ||
        (marcas['motivo_perdida'] ?? fila.version) > base
      )
        return this.resultado(op, canon, true);
      if (e.etapa_id === fila.etapa_id)
        return this.resultado(op, canon, (e.motivo_perdida ?? null) !== fila.motivo_perdida);
      const f = await this.oportunidades.mover(fila.id, { ...e, version: fila.version });
      await this.auditar(op, contexto, 'actualizar');
      return this.resultado(op, f, false);
    }
    const datos = oportunidadSyncActualizarSchema.parse(op.datos);
    const cambios: Omit<OportunidadActualizarEntrada, 'version'> = {};
    let conflicto = false;
    for (const campo of Object.keys(datos) as Array<keyof typeof datos>) {
      const valor = datos[campo];
      const anterior = canon[campo];
      if (valor === undefined || valor === anterior) continue;
      if (
        campo === 'monto_estimado' &&
        typeof valor === 'string' &&
        typeof anterior === 'string' &&
        compararImportes(valor, anterior) === 0
      )
        continue;
      if ((marcas[campo] ?? fila.version) > base) conflicto = true;
      else Object.assign(cambios, { [campo]: valor });
    }
    if (!Object.keys(cambios).length) return this.resultado(op, canon, conflicto);
    const final = await this.oportunidades.actualizar(fila.id, {
      ...cambios,
      version: fila.version,
    });
    await this.auditar(op, contexto, 'actualizar');
    return this.resultado(op, final, conflicto);
  }
  private auditar(op: OperacionPush, c: ContextoPush, accion: 'actualizar' | 'eliminar') {
    return this.bitacora.registrar(
      { accion, entidad_tipo: 'oportunidad', entidad_id: op.entidad_id },
      c.auditoria,
      c.dispositivo_id,
    );
  }
  private resultado(op: OperacionPush, datos: Publica, conflicto: boolean): ResultadoSync {
    const r = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: datos.version,
      datos,
    };
    return conflicto
      ? { ...r, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...r, estado: 'ok' };
  }
}
