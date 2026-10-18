import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import {
  clienteActualizarSchema,
  clienteCrearSchema,
  clienteSchema,
  compararImportes,
} from 'shared';
import type { OperacionPush, ResultadoSync } from 'shared';
import type { Cliente, Prisma } from '../generated/prisma/client.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import type { ContextoPush, ManejadorSync } from './manejadores-sync.js';

const editarSchema = clienteActualizarSchema
  .omit({ version: true })
  .refine((datos) => Object.keys(datos).length > 0, 'Indica al menos un campo para guardar.');
const borrarSchema = z.strictObject({});
type CamposEdicion = {
  [K in keyof z.infer<typeof editarSchema>]?: Exclude<z.infer<typeof editarSchema>[K], undefined>;
};

function definidos<T extends object>(datos: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}

/** Ningún dato del sobre decide la empresa, la autoría, el saldo o las marcas del servidor. */
@Injectable()
export class ClienteSyncService implements ManejadorSync {
  readonly entidad = 'cliente' as const;

  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly bitacora: BitacoraService,
  ) {}

  private async autorizar(): Promise<'todos' | 'propios'> {
    await this.autorizacion.exigir('clientes.editar', 'clientes.ver');
    const derechos = await this.derechos.vigentes();
    if (!derechos.capacidades.includes('crm'))
      throw new ProblemException(403, 'CAPACIDAD_NO_DISPONIBLE', 'El plan no incluye clientes.');
    if (derechos.modo !== 'escritura')
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite guardar cambios.');
    return this.autorizacion.alcance('clientes.editar');
  }

  private async recuperar(id: string, alcance: 'todos' | 'propios'): Promise<Cliente | null> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    const db = this.tenant.db;
    // Se bloquea solo una fila que la persona puede consultar, siempre con RLS y parámetros.
    if (alcance === 'propios')
      await db.$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid
        AND id=${id}::uuid AND responsable_id=${membresia_id}::uuid FOR UPDATE`;
    else
      await db.$queryRaw`SELECT id FROM cliente WHERE empresa_id=${empresa_id}::uuid
        AND id=${id}::uuid FOR UPDATE`;
    return db.cliente.findFirst({
      where: { empresa_id, id, ...(alcance === 'propios' ? { responsable_id: membresia_id } : {}) },
    });
  }

  async autorizarRepeticion(operacion: OperacionPush): Promise<void> {
    const alcance = await this.autorizar();
    const fila = await this.recuperar(operacion.entidad_id, alcance);
    if (!fila || fila.bloqueado_en || fila.anonimizado_en)
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La respuesta anterior ya no está disponible para esta sesión.',
      );
  }

  private async responsable(id: string | null, alcance: 'todos' | 'propios'): Promise<void> {
    const { empresa_id, membresia_id } = this.tenant.sesion;
    if (alcance === 'propios' && id !== membresia_id)
      throw new ProblemException(403, 'SIN_PERMISO', 'Solo puedes asignarte tus propios clientes.');
    if (id === null) return;
    const ahora = new Date();
    const miembro = await this.tenant.db.membresia.findFirst({
      where: {
        empresa_id,
        id,
        estado: 'activa',
        eliminado_en: null,
        desde: { lte: ahora },
        OR: [{ hasta: null }, { hasta: { gt: ahora } }],
      },
      select: { id: true },
    });
    if (!miembro)
      throw new ProblemException(400, 'VALIDACION', 'Selecciona una persona activa del negocio.');
  }

  async aplicar(op: OperacionPush, contexto: ContextoPush): Promise<ResultadoSync> {
    const alcance = await this.autorizar();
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
    const fila = await this.recuperar(op.entidad_id, alcance);
    if (fila?.bloqueado_en || fila?.anonimizado_en)
      throw new ProblemException(409, 'ESTADO_INVALIDO', 'El cliente no admite cambios.');
    const { empresa_id, membresia_id } = this.tenant.sesion;
    let final: Cliente;
    let conflicto = false;
    let accion: 'crear' | 'actualizar' | 'eliminar' | undefined;
    if (op.tipo === 'cliente.crear') {
      if (fila) return this.resultado(op, fila, true);
      const datos = definidos(clienteCrearSchema.parse(validacion.data));
      const responsable_id =
        datos.responsable_id === undefined ? membresia_id : datos.responsable_id;
      await this.responsable(responsable_id, alcance);
      final = await this.limites.ejecutar('clientes', 1n, async () => {
        const creada = await this.tenant.db.cliente.createMany({
          data: {
            ...datos,
            id: op.entidad_id,
            empresa_id,
            responsable_id,
            creado_por: membresia_id,
            actualizado_por: membresia_id,
          },
          skipDuplicates: true,
        });
        // Una clave ya usada fuera del alcance no debe revelar otra empresa ni abortar el lote.
        if (creada.count !== 1) throw new NotFoundException();
        return this.tenant.db.cliente.findUniqueOrThrow({
          where: { empresa_id_id: { empresa_id, id: op.entidad_id } },
        });
      });
      accion = 'crear';
    } else {
      if (!fila) throw new NotFoundException();
      const base = op.base_version;
      if (base === null) throw new Error('La versión se validó antes de consultar el cliente.');
      if (base > fila.version) return this.resultado(op, fila, true);
      if (op.tipo === 'cliente.eliminar') {
        // El borrado prevalece aunque otra persona haya editado desde base_version.
        if (fila.eliminado_en) return this.resultado(op, fila, false);
        final = await this.tenant.db.cliente.update({
          where: { empresa_id_id: { empresa_id, id: fila.id } },
          data: { eliminado_en: new Date(), actualizado_por: membresia_id },
        });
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
        if (cambios.responsable_id !== undefined)
          await this.responsable(cambios.responsable_id, alcance);
        if (Object.keys(cambios).length === 0) return this.resultado(op, fila, conflicto);
        const data: Prisma.ClienteUncheckedUpdateInput = {
          ...cambios,
          actualizado_por: membresia_id,
        };
        final = await this.tenant.db.cliente.update({
          where: { empresa_id_id: { empresa_id, id: fila.id } },
          data,
        });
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

export function datosClienteSync(fila: Cliente) {
  return clienteSchema.parse({
    id: fila.id,
    empresa_id: fila.empresa_id,
    version: fila.version,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
    creado_por: fila.creado_por,
    actualizado_por: fila.actualizado_por,
    tipo: fila.tipo,
    nombre: fila.nombre,
    razon_social: fila.razon_social,
    rfc: fila.rfc,
    regimen_fiscal: fila.regimen_fiscal,
    cp_fiscal: fila.cp_fiscal,
    uso_cfdi_defecto: fila.uso_cfdi_defecto,
    correo: fila.correo,
    telefono: fila.telefono,
    whatsapp: fila.whatsapp,
    origen: fila.origen,
    ciclo: fila.ciclo,
    responsable_id: fila.responsable_id,
    limite_credito: fila.limite_credito?.toFixed(2) ?? null,
    dias_credito: fila.dias_credito,
    saldo_cache: fila.saldo_cache.toFixed(2),
    acepta_contacto: fila.acepta_contacto,
    aviso_entregado_en: fila.aviso_entregado_en?.toISOString() ?? null,
    bloqueado_en: fila.bloqueado_en?.toISOString() ?? null,
    anonimizado_en: fila.anonimizado_en?.toISOString() ?? null,
  });
}
