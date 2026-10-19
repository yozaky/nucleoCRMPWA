import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  contactoSyncCrearSchema,
  contactoSyncActualizarSchema,
  contactoSyncEliminarSchema,
  type OperacionPush,
  type ResultadoSync,
} from 'shared';
import type { Contacto } from '../generated/prisma/client.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import {
  ContactoReglasService,
  type CamposContactoEdicion,
} from '../clientes/contacto-reglas.service.js';
import { datosContacto } from '../clientes/contacto-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class ContactoSyncService implements ManejadorSync {
  readonly entidad = 'contacto' as const;

  constructor(
    private readonly reglas: ContactoReglasService,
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
    const crear = op.tipo === 'contacto.crear';
    const actualizar = op.tipo === 'contacto.actualizar';
    const eliminar = op.tipo === 'contacto.eliminar';
    if (!crear && !actualizar && !eliminar)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La operación de contactos no está disponible.',
      );
    if (crear !== (op.base_version === null))
      throw new ProblemException(400, 'VALIDACION', 'Revisa la versión de origen de la operación.');
    const esquema = crear
      ? contactoSyncCrearSchema
      : actualizar
        ? contactoSyncActualizarSchema
        : contactoSyncEliminarSchema;
    const validacion = esquema.safeParse(op.datos);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa los campos de la operación de contactos.',
      );

    let final: Contacto;
    let conflicto = false;
    let accion: 'crear' | 'actualizar' | 'eliminar';
    if (crear) {
      const { cliente_id, ...datos } = contactoSyncCrearSchema.parse(validacion.data);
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
      if (base === null) throw new Error('La versión se validó antes de consultar el contacto.');
      if (base > fila.version) return this.resultado(op, fila, true);
      if (eliminar) {
        // Una baja prevalece sobre ediciones posteriores; nunca se resucita un contacto.
        if (fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.reglas.retirar(fila);
        accion = 'eliminar';
      } else {
        if (fila.eliminado_en) return this.resultado(op, fila, true);
        const datos = contactoSyncActualizarSchema.parse(validacion.data);
        const marcas = z.record(z.string(), z.int().positive()).parse(fila.versiones_campos);
        const cambios: CamposContactoEdicion = {};
        for (const campo of Object.keys(datos) as Array<keyof CamposContactoEdicion>) {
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
      { accion, entidad_tipo: 'contacto', entidad_id: final.id },
      contexto.auditoria,
      contexto.dispositivo_id,
    );
    return this.resultado(op, final, conflicto);
  }

  private resultado(op: OperacionPush, fila: Contacto, conflicto: boolean): ResultadoSync {
    const referencia = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: fila.version,
      datos: datosContacto(fila),
    };
    return conflicto
      ? { ...referencia, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...referencia, estado: 'ok' };
  }
}
