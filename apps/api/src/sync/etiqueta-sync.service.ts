import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  etiquetaSyncCrearSchema,
  etiquetaSyncActualizarSchema,
  etiquetaSyncEliminarSchema,
  type OperacionPush,
  type ResultadoSync,
} from 'shared';
import type { Etiqueta } from '../generated/prisma/client.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import {
  EtiquetaReglasService,
  type CamposEtiquetaEdicion,
} from '../clientes/etiqueta-reglas.service.js';
import { datosEtiqueta } from '../clientes/etiqueta-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class EtiquetaSyncService implements ManejadorSync {
  readonly entidad = 'etiqueta' as const;

  constructor(
    private readonly reglas: EtiquetaReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  async autorizarRepeticion(op: OperacionPush): Promise<void> {
    await this.reglas.autorizarCatalogo();
    if (!(await this.reglas.recuperar(op.entidad_id)))
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La respuesta anterior ya no está disponible para esta sesión.',
      );
  }

  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    await this.reglas.autorizarCatalogo();
    const crear = op.tipo === 'etiqueta.crear';
    const actualizar = op.tipo === 'etiqueta.actualizar';
    const eliminar = op.tipo === 'etiqueta.eliminar';
    if (!crear && !actualizar && !eliminar)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La operación de etiquetas no está disponible.',
      );
    if (crear !== (op.base_version === null))
      throw new ProblemException(400, 'VALIDACION', 'Revisa la versión de origen de la operación.');
    const esquema = crear
      ? etiquetaSyncCrearSchema
      : actualizar
        ? etiquetaSyncActualizarSchema
        : etiquetaSyncEliminarSchema;
    const validacion = esquema.safeParse(op.datos);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa los campos de la operación de etiquetas.',
      );

    const fila = await this.reglas.recuperar(op.entidad_id);
    let final: Etiqueta;
    let conflicto = false;
    let accion: 'crear' | 'actualizar' | 'eliminar';
    if (crear) {
      if (fila) return this.resultado(op, fila, true);
      final = await this.reglas.crear(
        op.entidad_id,
        etiquetaSyncCrearSchema.parse(validacion.data),
      );
      accion = 'crear';
    } else {
      if (!fila) throw new NotFoundException();
      const base = op.base_version;
      if (base === null) throw new Error('La versión se validó antes de consultar la etiqueta.');
      if (base > fila.version) return this.resultado(op, fila, true);
      if (eliminar) {
        // La baja prevalece sobre ediciones atrasadas y no libera el nombre reservado.
        if (fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.reglas.retirar(fila);
        accion = 'eliminar';
      } else {
        if (fila.eliminado_en) return this.resultado(op, fila, true);
        const datos = etiquetaSyncActualizarSchema.parse(validacion.data);
        const marcas = z.record(z.string(), z.int().positive()).parse(fila.versiones_campos);
        const cambios: CamposEtiquetaEdicion = {};
        for (const campo of Object.keys(datos) as Array<keyof CamposEtiquetaEdicion>) {
          const valor = datos[campo];
          if (valor === undefined || valor === fila[campo]) continue;
          if ((marcas[campo] ?? fila.version) > base) conflicto = true;
          else Object.assign(cambios, { [campo]: valor });
        }
        if (Object.keys(cambios).length === 0) return this.resultado(op, fila, conflicto);
        // El nombre se valida antes de escribir cualquier campo; un rechazo no deja mezcla parcial.
        final = await this.reglas.actualizar(fila, cambios);
        accion = 'actualizar';
      }
    }
    await this.bitacora.registrar(
      { accion, entidad_tipo: 'etiqueta', entidad_id: final.id },
      contexto.auditoria,
      contexto.dispositivo_id,
    );
    return this.resultado(op, final, conflicto);
  }

  private resultado(op: OperacionPush, fila: Etiqueta, conflicto: boolean): ResultadoSync {
    const referencia = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: fila.version,
      datos: datosEtiqueta(fila),
    };
    return conflicto
      ? { ...referencia, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...referencia, estado: 'ok' };
  }
}
