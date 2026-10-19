import { Injectable, NotFoundException } from '@nestjs/common';
import { clienteCrearSchema, crearId, productoCrearSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { LimitesService } from '../planes/limites.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ImportacionesService } from './importaciones.service.js';
import { ImportacionDatosService } from './importacion-datos.service.js';

function definidos<T extends object>(datos: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}

@Injectable()
export class AplicarImportacionService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly limites: LimitesService,
    private readonly importaciones: ImportacionesService,
    private readonly datos: ImportacionDatosService,
    private readonly bitacora: BitacoraService,
  ) {}

  async aplicar(id: string, version: number, auditoria: DatosAuditoria) {
    const { empresa_id, membresia_id, usuario_id } = this.tenant.sesion;
    const db = this.tenant.db;
    await db.$queryRaw`SELECT id FROM usuario WHERE id=${usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await db.$queryRaw`SELECT id FROM importacion WHERE empresa_id=${empresa_id}::uuid AND id=${id}::uuid FOR UPDATE`;
    const fila = await db.importacion.findFirst({ where: { empresa_id, id, eliminado_en: null } });
    if (!fila) throw new NotFoundException();
    await this.importaciones.autorizarEscritura(this.datos.opciones(fila));
    // El identificador de la importación representa una sola aplicación inmutable.
    if (fila.estado === 'aplicada') return this.importaciones.consultar(id);
    if (fila.estado !== 'validada')
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Espera la validación de la importación antes de aplicarla.',
      );
    if (fila.version !== version)
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'La importación cambió. Actualiza el reporte antes de aplicar.',
      );
    if (fila.tipo === 'productos') {
      // Mismo orden que el catálogo: inventario, categorías e impuestos propios.
      for (const clave of [
        `nucleo:inventario:${empresa_id}`,
        `nucleo:categorias:${empresa_id}`,
        `nucleo:impuestos:${empresa_id}`,
      ])
        await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}::text,0))::text`;
    } else {
      // Las administraciones de membresía toman cupos antes de escribir; sostener referencias.
      await db.$queryRaw`SELECT id FROM membresia WHERE empresa_id=${empresa_id}::uuid AND eliminado_en IS NULL AND estado='activa' ORDER BY id FOR SHARE`;
    }
    const resultado = await this.datos.validar(fila);
    await this.importaciones.autorizarEscritura(this.datos.opciones(fila));
    const guardar = async () => {
      const clientes: Prisma.ClienteCreateManyInput[] = [];
      const productos: Prisma.ProductoCreateManyInput[] = [];
      const ids: string[] = [];
      for (const f of resultado.filas) {
        if (!f.datos) continue;
        const nuevoId = crearId();
        ids.push(nuevoId);
        const comunes = {
          id: nuevoId,
          empresa_id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        };
        if (resultado.tipo === 'clientes') {
          const datos = definidos(clienteCrearSchema.parse(f.datos));
          clientes.push({
            ...datos,
            ...comunes,
            responsable_id:
              datos.responsable_id === undefined ? membresia_id : datos.responsable_id,
            origen: 'importacion',
          });
        } else productos.push({ ...definidos(productoCrearSchema.parse(f.datos)), ...comunes });
      }
      for (let i = 0; i < clientes.length; i += 200)
        await db.cliente.createMany({ data: clientes.slice(i, i + 200) });
      for (let i = 0; i < productos.length; i += 200)
        await db.producto.createMany({ data: productos.slice(i, i + 200) });
      await this.bitacora.registrarCreaciones(
        resultado.tipo === 'clientes' ? 'cliente' : 'producto',
        ids,
        auditoria,
      );
      // El catálogo pudo cambiar desde el worker; el reporte final refleja esta validación.
      await db.importacionError.updateMany({
        where: { empresa_id, importacion_id: id, eliminado_en: null },
        data: { eliminado_en: new Date(), actualizado_por: membresia_id },
      });
      const errores = resultado.filas
        .flatMap((f) => f.errores)
        .map((e) => ({
          ...e,
          empresa_id,
          importacion_id: id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        }));
      for (let i = 0; i < errores.length; i += 200)
        await db.importacionError.createMany({ data: errores.slice(i, i + 200) });
      await db.importacion.update({
        where: { empresa_id_id: { empresa_id, id } },
        data: {
          estado: 'aplicada',
          total_filas: resultado.total_filas,
          filas_ok: resultado.filas_ok,
          filas_error: resultado.filas_error,
          actualizado_por: membresia_id,
        },
      });
      await this.bitacora.registrar(
        { accion: 'actualizar', entidad_tipo: 'importacion', entidad_id: id },
        auditoria,
      );
      return this.importaciones.consultar(id);
    };
    return resultado.filas_ok
      ? this.limites.ejecutar(resultado.tipo, BigInt(resultado.filas_ok), guardar)
      : guardar();
  }
}
