import { HttpException, Injectable } from '@nestjs/common';
import { idSchema } from 'shared';
import { z } from 'zod';
import { PrismaService } from '../common/prisma.js';
import { TenantContext } from '../common/tenant-context.js';
import { LimitesService } from '../planes/limites.service.js';
import { ImportacionesService } from './importaciones.service.js';
import { ImportacionDatosService } from './importacion-datos.service.js';
import { BitacoraService } from '../common/bitacora.service.js';
import type { ResultadoValidacionImportacion } from './procesador-importacion.js';

const trabajoSchema = z.strictObject({ empresa_id: idSchema, importacion_id: idSchema });

@Injectable()
export class ValidarImportacionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly limites: LimitesService,
    private readonly importaciones: ImportacionesService,
    private readonly datos: ImportacionDatosService,
    private readonly bitacora: BitacoraService,
  ) {}

  async procesar(entrada: unknown, intentoFinal = false): Promise<void> {
    const trabajo = trabajoSchema.safeParse(entrada);
    if (!trabajo.success) return;
    const { empresa_id, importacion_id } = trabajo.data;
    // Localización mínima bajo RLS: la cola nunca aporta usuario, rol o membresía.
    const referencia = await this.prisma.cliente.$transaction(async (db) => {
      await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
      return db.importacion.findFirst({
        where: { empresa_id, id: importacion_id, eliminado_en: null },
        select: {
          creada_por: true,
          autor: { select: { usuario_id: true, rol: { select: { clave: true } } } },
        },
      });
    });
    if (!referencia) return;
    try {
      await this.tenant.ejecutar(
        {
          empresa_id,
          membresia_id: referencia.creada_por,
          usuario_id: referencia.autor.usuario_id,
          rol: referencia.autor.rol.clave,
        },
        async () => {
          const db = this.tenant.db;
          await db.$queryRaw`SELECT id FROM usuario WHERE id=${referencia.autor.usuario_id}::uuid FOR KEY SHARE`;
          await this.limites.bloquearEmpresa();
          await db.$queryRaw`SELECT id FROM importacion WHERE empresa_id=${empresa_id}::uuid AND id=${importacion_id}::uuid FOR UPDATE`;
          const fila = await db.importacion.findFirst({
            where: { empresa_id, id: importacion_id, eliminado_en: null },
          });
          if (!fila || fila.estado !== 'cargada') return;
          let resultado: ResultadoValidacionImportacion;
          try {
            await this.importaciones.autorizarEscritura(this.datos.opciones(fila));
            resultado = await this.datos.validar(fila);
          } catch (error: unknown) {
            const definitivo =
              error instanceof HttpException &&
              [400, 401, 403, 404, 413, 415].includes(error.getStatus());
            if (!definitivo && !intentoFinal) throw error;
            await db.importacionError.create({
              data: {
                empresa_id,
                importacion_id,
                fila: 1,
                mensaje: definitivo
                  ? 'No se pudo validar el archivo. Revisa su contenido y los permisos actuales del negocio.'
                  : 'No se pudo leer el archivo después de varios intentos. Carga una copia nueva.',
                creado_por: referencia.creada_por,
                actualizado_por: referencia.creada_por,
              },
            });
            await db.importacion.update({
              where: { empresa_id_id: { empresa_id, id: importacion_id } },
              data: { estado: 'fallida', actualizado_por: referencia.creada_por },
            });
            await this.auditar(importacion_id);
            return;
          }
          const errores = resultado.filas
            .flatMap((f) => f.errores)
            .map((e) => ({
              ...e,
              empresa_id,
              importacion_id,
              creado_por: referencia.creada_por,
              actualizado_por: referencia.creada_por,
            }));
          for (let i = 0; i < errores.length; i += 500)
            await db.importacionError.createMany({ data: errores.slice(i, i + 500) });
          await db.importacion.update({
            where: { empresa_id_id: { empresa_id, id: importacion_id } },
            data: {
              estado: 'validada',
              total_filas: resultado.total_filas,
              filas_ok: resultado.filas_ok,
              filas_error: resultado.filas_error,
              actualizado_por: referencia.creada_por,
            },
          });
          await this.auditar(importacion_id);
        },
      );
    } catch {
      // pg-boss serializa los errores del handler: no entregar valores ni errores de bibliotecas.
      throw new Error('No se pudo completar la validación. Se reintentará el trabajo.');
    }
  }

  private auditar(id: string) {
    return this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'importacion', entidad_id: id },
      { ip_truncada: null, request_id: null },
    );
  }
}
