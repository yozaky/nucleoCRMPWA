import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.js';
import { ANTIGUEDAD_LIMPIEZA_MS, StorageService } from './storage.service.js';

@Injectable()
export class LimpiezaArchivosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Mantenimiento separado de las peticiones: nunca adivina si un COMMIT fallido confirmó. */
  async ejecutar(aplicar = false) {
    const resumen = { examinados: 0, conservados: 0, candidatos: 0, eliminados: 0 };
    const corte = new Date(Date.now() - ANTIGUEDAD_LIMPIEZA_MS);
    for await (const objeto of this.storage.candidatosParaLimpieza(corte)) {
      resumen.examinados++;
      await this.prisma.cliente.$transaction(
        async (db) => {
          await db.$queryRaw`SELECT set_config('app.empresa_id', ${objeto.empresa_id}, true)`;
          const bloqueo = `nucleo:cupos:${objeto.empresa_id}`;
          await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${bloqueo}::text,0))::text`;
          // Conserva también filas retiradas si alguna relación todavía las referencia.
          const referencias = await db.archivo.count({
            where: {
              empresa_id: objeto.empresa_id,
              AND: [
                { OR: [{ ruta_storage: objeto.clave }, { miniatura_ruta_storage: objeto.clave }] },
                {
                  OR: [
                    { eliminado_en: null },
                    { productos_imagen: { some: {} } },
                    { empresa_logo: { some: {} } },
                    { importaciones: { some: {} } },
                    { pagos_comprobante: { some: {} } },
                    { cotizaciones_pdf: { some: {} } },
                  ],
                },
              ],
            },
          });
          if (referencias) resumen.conservados++;
          else {
            resumen.candidatos++;
            if (aplicar) {
              await this.storage.eliminar(objeto.empresa_id, objeto.clave);
              resumen.eliminados++;
            }
          }
        },
        { maxWait: 5000, timeout: 15_000, isolationLevel: 'ReadCommitted' },
      );
    }
    return resumen;
  }
}
