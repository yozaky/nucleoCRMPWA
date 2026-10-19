import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  direccionSyncCrearSchema,
  direccionSyncActualizarSchema,
  direccionSyncEliminarSchema,
  type OperacionPush,
  type ResultadoSync,
} from 'shared';
import type { Direccion } from '../generated/prisma/client.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import {
  DireccionReglasService,
  type CamposDireccionEdicion,
} from '../clientes/direccion-reglas.service.js';
import { datosDireccion } from '../clientes/direccion-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class DireccionSyncService implements ManejadorSync {
  readonly entidad = 'direccion' as const;

  constructor(
    private readonly reglas: DireccionReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  async autorizarRepeticion(op: OperacionPush): Promise<void> {
    try {
      // Los datos reenviados pueden diferir: solo la fila persistida decide su padre.
      await this.reglas.localizar(op.entidad_id);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La respuesta anterior ya no está disponible para esta sesión.',
      );
    }
  }

  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    const crear = op.tipo === 'direccion.crear';
    const actualizar = op.tipo === 'direccion.actualizar';
    const eliminar = op.tipo === 'direccion.eliminar';
    if (!crear && !actualizar && !eliminar)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La operación de direcciones no está disponible.',
      );
    if (crear !== (op.base_version === null))
      throw new ProblemException(400, 'VALIDACION', 'Revisa la versión de origen de la operación.');
    const esquema = crear
      ? direccionSyncCrearSchema
      : actualizar
        ? direccionSyncActualizarSchema
        : direccionSyncEliminarSchema;
    const validacion = esquema.safeParse(op.datos);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa los campos de la operación de direcciones.',
      );

    let final: Direccion;
    let conflicto = false;
    let accion: 'crear' | 'actualizar' | 'eliminar';
    if (crear) {
      const { cliente_id, ...datos } = direccionSyncCrearSchema.parse(validacion.data);
      await this.reglas.autorizar(cliente_id);
      const existente = await this.reglas.recuperar(cliente_id, op.entidad_id);
      if (existente) return this.resultado(op, existente, true);
      final = await this.reglas.crear(cliente_id, op.entidad_id, datos);
      accion = 'crear';
    } else {
      const cliente_id = await this.reglas.localizar(op.entidad_id);
      const fila = await this.reglas.recuperar(cliente_id, op.entidad_id);
      if (!fila) throw new NotFoundException();
      const base = op.base_version;
      if (base === null) throw new Error('La versión se validó antes de consultar la dirección.');
      if (base > fila.version) return this.resultado(op, fila, true);
      if (eliminar) {
        // Una baja prevalece sobre ediciones posteriores; nunca se resucita una dirección.
        if (fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.reglas.retirar(fila);
        accion = 'eliminar';
      } else {
        if (fila.eliminado_en) return this.resultado(op, fila, true);
        const datos = direccionSyncActualizarSchema.parse(validacion.data);
        const marcas = z.record(z.string(), z.int().positive()).parse(fila.versiones_campos);
        const cambios: CamposDireccionEdicion = {};
        for (const campo of Object.keys(datos) as Array<keyof CamposDireccionEdicion>) {
          const valor = datos[campo];
          if (valor === undefined || valor === fila[campo]) continue;
          if ((marcas[campo] ?? fila.version) > base) conflicto = true;
          else Object.assign(cambios, { [campo]: valor });
        }
        if (Object.keys(cambios).length === 0) return this.resultado(op, fila, conflicto);
        final = await this.reglas.actualizar(fila, cambios);
        accion = 'actualizar';
      }
    }
    await this.bitacora.registrar(
      { accion, entidad_tipo: 'direccion', entidad_id: final.id },
      contexto.auditoria,
      contexto.dispositivo_id,
    );
    return this.resultado(op, final, conflicto);
  }

  private resultado(op: OperacionPush, fila: Direccion, conflicto: boolean): ResultadoSync {
    const referencia = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: fila.version,
      datos: datosDireccion(fila),
    };
    return conflicto
      ? { ...referencia, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...referencia, estado: 'ok' };
  }
}
