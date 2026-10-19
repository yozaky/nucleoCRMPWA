import { Injectable, NotFoundException } from '@nestjs/common';
import {
  clienteEtiquetaSchema,
  clienteEtiquetaSyncAsignarSchema,
  clienteEtiquetaSyncReactivarSchema,
  clienteEtiquetaSyncEliminarSchema,
  type OperacionPush,
  type ResultadoSync,
} from 'shared';
import type { ClienteEtiqueta } from '../generated/prisma/client.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteEtiquetaReglasService } from '../clientes/cliente-etiqueta-reglas.service.js';
import { datosClienteEtiqueta } from '../clientes/cliente-etiqueta-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

@Injectable()
export class ClienteEtiquetaSyncService implements ManejadorSync {
  readonly entidad = 'cliente_etiqueta' as const;

  constructor(
    private readonly reglas: ClienteEtiquetaReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  async autorizarRepeticion(op: OperacionPush, resultado: ResultadoSync): Promise<void> {
    if (!('datos' in resultado))
      throw new Error('La respuesta anterior debe incluir la asociación.');
    // La copia guardada identifica el par oficial; nunca se confía en los datos reenviados.
    const fila = clienteEtiquetaSchema.parse(resultado.datos);
    try {
      await this.reglas.localizar(fila.id, op.tipo !== 'cliente_etiqueta.eliminar');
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
    const asignar = op.tipo === 'cliente_etiqueta.asignar';
    const reactivar = op.tipo === 'cliente_etiqueta.reactivar';
    const eliminar = op.tipo === 'cliente_etiqueta.eliminar';
    if (!asignar && !reactivar && !eliminar)
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La operación de etiquetas del cliente no está disponible.',
      );
    if (asignar !== (op.base_version === null))
      throw new ProblemException(400, 'VALIDACION', 'Revisa la versión de origen de la operación.');
    const esquema = asignar
      ? clienteEtiquetaSyncAsignarSchema
      : reactivar
        ? clienteEtiquetaSyncReactivarSchema
        : clienteEtiquetaSyncEliminarSchema;
    const validacion = esquema.safeParse(op.datos);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa los campos de la operación de etiquetas del cliente.',
      );

    let final: ClienteEtiqueta;
    let accion: 'crear' | 'actualizar' | 'eliminar';
    if (asignar) {
      const { cliente_id, etiqueta_id } = clienteEtiquetaSyncAsignarSchema.parse(validacion.data);
      await this.reglas.autorizar(cliente_id, etiqueta_id);
      await this.reglas.comprobarIdentidad(op.entidad_id, cliente_id, etiqueta_id);
      const existente = await this.reglas.buscarPar(cliente_id, etiqueta_id);
      // Dos altas del mismo par convergen al id oficial. Una baja requiere reactivación explícita.
      if (existente) return this.resultado(op, existente, existente.eliminado_en !== null);
      final = await this.reglas.crear(cliente_id, etiqueta_id, op.entidad_id);
      accion = 'crear';
    } else {
      const fila = await this.reglas.localizar(op.entidad_id, reactivar);
      const base = op.base_version;
      if (base === null) throw new Error('La versión se validó antes de consultar la asociación.');
      if (base > fila.version || (reactivar && base !== fila.version))
        return this.resultado(op, fila, true);
      if (reactivar) {
        if (!fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.reglas.cambiarEstado(fila, null);
        accion = 'actualizar';
      } else {
        // Una baja prevalece sobre estados anteriores y repetirla no agrega otra versión.
        if (fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.reglas.cambiarEstado(fila, new Date());
        accion = 'eliminar';
      }
    }
    await this.bitacora.registrar(
      { accion, entidad_tipo: this.entidad, entidad_id: final.id },
      contexto.auditoria,
      contexto.dispositivo_id,
    );
    return this.resultado(op, final, false);
  }

  private resultado(op: OperacionPush, fila: ClienteEtiqueta, conflicto: boolean): ResultadoSync {
    const referencia = {
      op_id: op.op_id,
      entidad: this.entidad,
      entidad_id: op.entidad_id,
      version: fila.version,
      datos: datosClienteEtiqueta(fila),
    };
    return conflicto
      ? { ...referencia, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...referencia, estado: 'ok' };
  }
}
