import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { clienteActualizarSchema, clienteCrearSchema, compararImportes } from 'shared';
import type { OperacionPush, ResultadoSync } from 'shared';
import type { Cliente } from '../generated/prisma/client.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ClienteReglasService } from '../clientes/cliente-reglas.service.js';
import { datosClienteSync } from '../clientes/cliente-respuesta.js';
export { datosClienteSync } from '../clientes/cliente-respuesta.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

const editarSchema = clienteActualizarSchema
  .omit({ version: true })
  .refine((datos) => Object.keys(datos).length > 0, 'Indica al menos un campo para guardar.');
const borrarSchema = z.strictObject({});
type CamposEdicion = {
  [K in keyof z.infer<typeof editarSchema>]?: Exclude<z.infer<typeof editarSchema>[K], undefined>;
};

/** Ningún dato del sobre decide la empresa, la autoría, el saldo o las marcas del servidor. */
@Injectable()
export class ClienteSyncService implements ManejadorSync {
  readonly entidad = 'cliente' as const;

  constructor(
    private readonly reglas: ClienteReglasService,
    private readonly bitacora: BitacoraService,
  ) {}

  async autorizarRepeticion(operacion: OperacionPush): Promise<void> {
    const alcance = await this.reglas.autorizarEscritura();
    const fila = await this.reglas.recuperar(operacion.entidad_id, alcance);
    if (!fila || fila.bloqueado_en || fila.anonimizado_en)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La respuesta anterior ya no está disponible para esta sesión.',
      );
  }

  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    const alcance = await this.reglas.autorizarEscritura();
    if (!['cliente.crear', 'cliente.actualizar', 'cliente.eliminar'].includes(op.tipo))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'La operación de clientes no está disponible.',
      );
    if ((op.tipo === 'cliente.crear') !== (op.base_version === null))
      throw new ProblemException(400, 'VALIDACION', 'Revisa la versión de origen de la operación.');
    const esquema =
      op.tipo === 'cliente.crear'
        ? clienteCrearSchema
        : op.tipo === 'cliente.actualizar'
          ? editarSchema
          : borrarSchema;
    const validacion = esquema.safeParse(op.datos);
    if (!validacion.success)
      throw new ProblemException(
        400,
        'VALIDACION',
        'Revisa los campos de la operación de clientes.',
      );
    const fila = await this.reglas.recuperar(op.entidad_id, alcance);
    if (fila?.bloqueado_en || fila?.anonimizado_en)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El cliente no admite cambios.');
    let final: Cliente;
    let conflicto = false;
    let accion: 'crear' | 'actualizar' | 'eliminar' | undefined;
    if (op.tipo === 'cliente.crear') {
      if (fila) return this.resultado(op, fila, true);
      final = await this.reglas.crear(
        op.entidad_id,
        clienteCrearSchema.parse(validacion.data),
        alcance,
      );
      accion = 'crear';
    } else {
      if (!fila) throw new NotFoundException();
      const base = op.base_version;
      if (base === null) throw new Error('La versión se validó antes de consultar el cliente.');
      if (base > fila.version) return this.resultado(op, fila, true);
      if (op.tipo === 'cliente.eliminar') {
        // El borrado prevalece aunque otra persona haya editado desde base_version.
        if (fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.reglas.retirar(fila);
        accion = 'eliminar';
      } else {
        if (fila.eliminado_en) return this.resultado(op, fila, true);
        const datos = editarSchema.parse(validacion.data);
        const cambios: CamposEdicion = {};
        const marcas = z.record(z.string(), z.int().positive()).parse(fila.versiones_campos);
        for (const campo of Object.keys(datos) as Array<keyof CamposEdicion>) {
          const valor = datos[campo];
          const actual =
            campo === 'limite_credito' ? (fila.limite_credito?.toFixed(2) ?? null) : fila[campo];
          const igual =
            campo === 'limite_credito' && typeof valor === 'string' && typeof actual === 'string'
              ? compararImportes(valor, actual) === 0
              : valor === actual;
          if (igual) continue;
          if ((marcas[campo] ?? fila.version) > base) conflicto = true;
          else Object.assign(cambios, { [campo]: valor });
        }
        if (Object.keys(cambios).length === 0) return this.resultado(op, fila, conflicto);
        final = await this.reglas.actualizar(fila, cambios, alcance);
        accion = 'actualizar';
      }
    }
    await this.bitacora.registrar(
      { accion, entidad_tipo: 'cliente', entidad_id: final.id },
      contexto.auditoria,
      contexto.dispositivo_id,
    );
    return this.resultado(op, final, conflicto);
  }

  private resultado(op: OperacionPush, fila: Cliente, conflicto: boolean): ResultadoSync {
    // Lista pública explícita: nunca serializar metadatos privados de conflicto o modelos enteros.
    const datos = datosClienteSync(fila);
    const referencia = {
      op_id: op.op_id,
      entidad: op.entidad,
      entidad_id: op.entidad_id,
      version: fila.version,
      datos,
    };
    return conflicto
      ? { ...referencia, estado: 'conflicto', code: 'VERSION_CONFLICT' }
      : { ...referencia, estado: 'ok' };
  }
}
