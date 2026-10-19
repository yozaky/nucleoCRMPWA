import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  importacionReporteRespuestaSchema,
  importacionVistaPreviaSchema,
  MAXIMO_MUESTRA_IMPORTACION,
  type ImportacionReporteConsulta,
} from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { ImportacionesService } from './importaciones.service.js';
import { ImportacionDatosService } from './importacion-datos.service.js';
import { LectorImportacion } from './lector-importacion.js';

@Injectable()
export class ImportacionReporteService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly importaciones: ImportacionesService,
    private readonly datos: ImportacionDatosService,
    private readonly lector: LectorImportacion,
  ) {}

  private async recuperar(id: string) {
    const fila = await this.tenant.db.importacion.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
    });
    if (!fila) throw new NotFoundException();
    await this.importaciones.autorizarConsulta(this.datos.opciones(fila));
    return fila;
  }

  async reporte(id: string, consulta: ImportacionReporteConsulta) {
    const fila = await this.recuperar(id);
    const empresa_id = this.tenant.sesion.empresa_id;
    const db = this.tenant.db;
    const cursor = consulta.cursor
      ? await db.importacionError.findFirst({
          where: { empresa_id, importacion_id: id, id: consulta.cursor, eliminado_en: null },
          select: { id: true, fila: true },
        })
      : null;
    if (consulta.cursor && !cursor)
      throw new BadRequestException('Vuelve a consultar el reporte desde la primera página.');
    const errores = await db.importacionError.findMany({
      where: {
        empresa_id,
        importacion_id: id,
        eliminado_en: null,
        ...(cursor
          ? { OR: [{ fila: { gt: cursor.fila } }, { fila: cursor.fila, id: { gt: cursor.id } }] }
          : {}),
      },
      orderBy: [{ fila: 'asc' }, { id: 'asc' }],
      take: consulta.limit + 1,
      select: { id: true, fila: true, campo: true, mensaje: true },
    });
    const jobs = await db.$queryRaw<
      { state: string }[]
    >`SELECT state::text FROM nucleo_jobs.job WHERE id=${id}::uuid AND data->>'empresa_id'=${empresa_id} AND data->>'importacion_id'=${id} LIMIT 1`;
    const estado = jobs[0]?.state;
    const trabajo =
      fila.estado === 'fallida'
        ? 'fallido'
        : fila.estado !== 'cargada'
          ? 'terminado'
          : ['failed', 'cancelled'].includes(estado ?? '')
            ? 'fallido'
            : estado === 'active'
              ? 'procesando'
              : ['created', 'retry'].includes(estado ?? '')
                ? 'pendiente'
                : 'no_disponible';
    return importacionReporteRespuestaSchema.parse({
      importacion: await this.importaciones.consultar(id),
      trabajo,
      errores: errores.slice(0, consulta.limit),
      siguiente_cursor:
        errores.length > consulta.limit ? (errores[consulta.limit - 1]?.id ?? null) : null,
    });
  }

  async vistaPrevia(id: string) {
    const fila = await this.recuperar(id);
    if (!['validada', 'aplicada'].includes(fila.estado))
      throw new ProblemException(
        409,
        'ESTADO_INVALIDO',
        'Espera la validación del archivo antes de revisar la vista previa.',
      );
    const opciones = this.datos.opciones(fila);
    const archivo = await this.lector.leer(await this.datos.leerContenido(fila));
    const primeras = archivo.filas.slice(0, MAXIMO_MUESTRA_IMPORTACION);
    const errores = await this.tenant.db.importacionError.findMany({
      where: {
        empresa_id: fila.empresa_id,
        importacion_id: id,
        eliminado_en: null,
        fila: { in: primeras.map((f) => f.fila) },
      },
      select: { fila: true },
    });
    const invalidas = new Set(errores.map((e) => e.fila));
    const muestra = [];
    let muestra_recortada = archivo.filas.length > primeras.length;
    let bytes = 0;
    for (const f of primeras) {
      const valores: Record<string, string> = {};
      const campos_recortados: string[] = [];
      if (!invalidas.has(f.fila))
        for (const [cabecera, campo] of Object.entries(opciones.mapeo_columnas)) {
          const valor = f.celdas[archivo.columnas.indexOf(cabecera)]?.valor.trim() ?? '';
          valores[campo] = valor.slice(0, 200).replace(/[\uD800-\uDBFF]$/, '');
          if (valores[campo] !== valor) campos_recortados.push(campo);
        }
      const dato = {
        fila: f.fila,
        valores: invalidas.has(f.fila) ? null : valores,
        tiene_errores: invalidas.has(f.fila),
        campos_recortados,
      };
      const tamano = Buffer.byteLength(JSON.stringify(dato), 'utf8');
      if (bytes + tamano > 16_000) {
        muestra_recortada = true;
        break;
      }
      muestra.push(dato);
      bytes += tamano;
      if (campos_recortados.length) muestra_recortada = true;
    }
    return importacionVistaPreviaSchema.parse({ importacion_id: id, muestra, muestra_recortada });
  }
}
