import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { importacionValidarEntradaSchema } from 'shared';
import { ErrorStorage, StorageService } from '../archivos/storage.service.js';
import { TenantContext } from '../common/tenant-context.js';
import type { Importacion } from '../generated/prisma/client.js';
import { ProcesadorImportacion } from './procesador-importacion.js';

@Injectable()
export class ImportacionDatosService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly storage: StorageService,
    private readonly procesador: ProcesadorImportacion,
  ) {}

  opciones(fila: Importacion) {
    const r = importacionValidarEntradaSchema.safeParse({
      tipo: fila.tipo,
      mapeo_columnas: fila.mapeo_columnas,
    });
    if (!r.success) throw new BadRequestException('Revisa el mapeo de la importación.');
    return r.data;
  }

  async leerContenido(fila: Importacion): Promise<Buffer> {
    const db = this.tenant.db;
    const empresa_id = this.tenant.sesion.empresa_id;
    const archivo = await db.archivo.findFirst({
      where: { empresa_id, id: fila.archivo_id, categoria: 'importacion', eliminado_en: null },
    });
    if (!archivo) throw new BadRequestException('El archivo de la importación no está disponible.');
    let contenido: Buffer;
    try {
      contenido = await this.storage.leer(empresa_id, archivo.ruta_storage);
    } catch (error: unknown) {
      if (error instanceof ErrorStorage && error.codigo === 'NO_ENCONTRADO')
        throw new BadRequestException('El archivo de la importación no está disponible.');
      throw error;
    }
    if (
      BigInt(contenido.length) !== archivo.tamano_bytes ||
      createHash('sha256').update(contenido).digest('hex') !== archivo.sha256
    )
      throw new BadRequestException('El archivo cambió o está incompleto. Carga una copia nueva.');
    return contenido;
  }

  async validar(fila: Importacion) {
    const db = this.tenant.db;
    const empresa_id = this.tenant.sesion.empresa_id;
    const contenido = await this.leerContenido(fila);
    const unidades = await db.unidadMedida.findMany({ select: { id: true, clave_sat: true } });
    const impuestos = await db.impuesto.findMany({
      where: { eliminado_en: null, OR: [{ empresa_id: null }, { empresa_id }] },
      select: { id: true, clave: true },
    });
    const resultado = await this.procesador.validar(contenido, this.opciones(fila), {
      unidades,
      impuestos,
    });
    const categorias = new Set<string>();
    const responsables = new Set<string>();
    for (const f of resultado.filas) {
      if (f.datos && 'categoria_id' in f.datos && f.datos.categoria_id)
        categorias.add(f.datos.categoria_id);
      if (f.datos && 'responsable_id' in f.datos && f.datos.responsable_id)
        responsables.add(f.datos.responsable_id);
    }
    const categoriasValidas = new Set(
      (
        await db.categoriaProducto.findMany({
          where: { empresa_id, id: { in: [...categorias] }, eliminado_en: null },
          select: { id: true },
        })
      ).map((c) => c.id),
    );
    const ahora = new Date();
    const responsablesValidos = new Set(
      (
        await db.membresia.findMany({
          where: {
            empresa_id,
            id: { in: [...responsables] },
            estado: 'activa',
            eliminado_en: null,
            desde: { lte: ahora },
            OR: [{ hasta: null }, { hasta: { gt: ahora } }],
          },
          select: { id: true },
        })
      ).map((m) => m.id),
    );
    for (const f of resultado.filas) {
      const datos = f.datos;
      if (!datos) continue;
      if (
        'categoria_id' in datos &&
        datos.categoria_id &&
        !categoriasValidas.has(datos.categoria_id)
      )
        f.errores.push({
          fila: f.fila,
          campo: 'categoria_id',
          mensaje: 'Selecciona una categoría vigente del negocio.',
        });
      if (
        'responsable_id' in datos &&
        datos.responsable_id &&
        !responsablesValidos.has(datos.responsable_id)
      )
        f.errores.push({
          fila: f.fila,
          campo: 'responsable_id',
          mensaje: 'Selecciona una persona activa del negocio.',
        });
      if (f.errores.length) f.datos = null;
    }
    resultado.filas_error = resultado.filas.filter((f) => f.datos === null).length;
    resultado.filas_ok = resultado.total_filas - resultado.filas_error;
    return resultado;
  }
}
