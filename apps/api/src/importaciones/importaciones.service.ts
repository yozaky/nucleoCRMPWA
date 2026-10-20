import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import {
  importacionSchema,
  importacionValidarEntradaSchema,
  importacionColumnasRespuestaSchema,
  type ImportacionValidarEntrada,
} from 'shared';
import { StorageService } from '../archivos/storage.service.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import type { Prisma, Importacion } from '../generated/prisma/client.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { LectorImportacion } from './lector-importacion.js';
import { ColaJobsService } from '../jobs/cola-jobs.service.js';
import { plantillaImportacion } from './plantillas-importacion.js';

const seleccionPublica = {
  id: true,
  empresa_id: true,
  creado_en: true,
  actualizado_en: true,
  eliminado_en: true,
  creado_por: true,
  actualizado_por: true,
  version: true,
  tipo: true,
  archivo_id: true,
  estado: true,
  total_filas: true,
  filas_ok: true,
  filas_error: true,
  mapeo_columnas: true,
  creada_por: true,
} satisfies Prisma.ImportacionSelect;

function representar(fila: Importacion) {
  return importacionSchema.parse({
    ...fila,
    creado_en: fila.creado_en.toISOString(),
    actualizado_en: fila.actualizado_en.toISOString(),
    eliminado_en: fila.eliminado_en?.toISOString() ?? null,
  });
}

@Injectable()
export class ImportacionesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly storage: StorageService,
    private readonly lector: LectorImportacion,
    private readonly bitacora: BitacoraService,
    private readonly cola: ColaJobsService,
  ) {}

  async autorizarEscritura(entrada: ImportacionValidarEntrada): Promise<void> {
    return this.autorizar(entrada, true);
  }
  /** Inspección efímera para mapear; no conserva archivo, filas ni crea trabajo. */
  async columnas(tipo: 'clientes' | 'productos', contenido: Buffer | undefined) {
    const opciones =
      tipo === 'clientes'
        ? ({ tipo, mapeo_columnas: { nombre: 'nombre' } } as const)
        : ({ tipo, mapeo_columnas: { nombre: 'nombre', precio_venta: 'precio_venta' } } as const);
    await this.autorizarEscritura(opciones);
    if (!contenido) throw new BadRequestException('Elige un archivo CSV UTF-8 o xlsx.');
    const archivo = await this.lector.leer(contenido);
    await this.autorizarEscritura(opciones);
    return importacionColumnasRespuestaSchema.parse({
      formato: archivo.formato,
      columnas: archivo.columnas,
      total_filas: archivo.filas.length,
    });
  }

  async autorizarConsulta(entrada: ImportacionValidarEntrada): Promise<void> {
    return this.autorizar(entrada, false);
  }

  async plantilla(tipo: 'clientes' | 'productos') {
    await this.autorizarConsulta(
      tipo === 'clientes'
        ? { tipo, mapeo_columnas: { nombre: 'nombre' } }
        : { tipo, mapeo_columnas: { nombre: 'nombre', precio_venta: 'precio_venta' } },
    );
    const derechos = await this.derechos.vigentes();
    const perfil = await this.autorizacion.perfil();
    const plantilla = plantillaImportacion(tipo, {
      datos_cfdi: derechos.capacidades.includes('datos_cfdi'),
      costos: perfil.permisos.some((p) => p.clave === 'costos.ver'),
    });
    return new StreamableFile(plantilla.contenido, {
      type: plantilla.mime,
      disposition: `attachment; filename="${plantilla.nombre}"`,
      length: plantilla.contenido.length,
    });
  }

  private async autorizar(entrada: ImportacionValidarEntrada, escritura: boolean): Promise<void> {
    await this.membresias.canActivate();
    await this.autorizacion.exigir('importar.ejecutar');
    const derechos = await this.derechos.vigentes();
    if (derechos.modo === 'exportacion' || (escritura && derechos.modo !== 'escritura'))
      throw new ProblemException(403, 'SIN_PERMISO', 'La suscripción no permite guardar cambios.');
    const moduloDisponible =
      entrada.tipo === 'clientes'
        ? derechos.capacidades.includes('crm')
        : derechos.capacidades.some((c) => ['crm', 'ventas', 'inventario'].includes(c));
    const fiscales = [
      'rfc',
      'regimen_fiscal',
      'cp_fiscal',
      'uso_cfdi_defecto',
      'clave_prod_serv_sat',
    ];
    if (
      !derechos.capacidades.includes('importar_excel') ||
      !moduloDisponible ||
      (Object.values(entrada.mapeo_columnas).some((campo) => fiscales.includes(campo)) &&
        !derechos.capacidades.includes('datos_cfdi'))
    )
      throw new ProblemException(
        403,
        'CAPACIDAD_NO_DISPONIBLE',
        'El plan no incluye alguna de las funciones que requiere esta importación.',
      );
    if (Object.values(entrada.mapeo_columnas).includes('costo'))
      await this.autorizacion.exigir('costos.ver');
    if (entrada.tipo === 'clientes')
      await this.autorizacion.exigir('clientes.ver', 'clientes.editar');
    else await this.autorizacion.exigir('inventario.ver', 'inventario.mover');
  }

  async cargar(entrada: unknown, contenido: Buffer | undefined, auditoria: DatosAuditoria) {
    if (!contenido || !Buffer.isBuffer(contenido))
      throw new BadRequestException('Elige un archivo CSV UTF-8 o xlsx.');
    const opciones = importacionValidarEntradaSchema.safeParse(entrada);
    if (!opciones.success) throw new BadRequestException('Revisa el tipo y el mapeo de columnas.');
    const { empresa_id, membresia_id, usuario_id } = this.tenant.sesion;
    await this.autorizarEscritura(opciones.data);
    // Solo estructura y tipo real; los datos de cada fila los valida el worker en T4.3c2.
    const archivoLeido = await this.lector.leer(contenido);
    if (Object.keys(opciones.data.mapeo_columnas).some((c) => !archivoLeido.columnas.includes(c)))
      throw new BadRequestException('El mapeo contiene columnas que no existen en el archivo.');
    // Mismo orden que administración y sync: usuario, cupos y escritura.
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${usuario_id}::uuid FOR KEY SHARE`;
    return this.limites.ejecutar('archivos_mb', BigInt(contenido.length), async () => {
      // Los derechos pudieron cambiar mientras se esperaba el bloqueo de cupos.
      await this.autorizarEscritura(opciones.data);
      const objeto = await this.storage.guardar(empresa_id, contenido);
      const formato = archivoLeido.formato;
      const archivo = await this.tenant.db.archivo.create({
        data: {
          empresa_id,
          categoria: 'importacion',
          nombre_original: `importacion.${formato}`,
          mime:
            formato === 'csv'
              ? 'text/csv'
              : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          tamano_bytes: objeto.tamano_bytes,
          sha256: objeto.sha256,
          ruta_storage: objeto.clave,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
          subido_por: membresia_id,
        },
        select: { id: true },
      });
      const fila = await this.tenant.db.importacion.create({
        data: {
          empresa_id,
          archivo_id: archivo.id,
          tipo: opciones.data.tipo,
          mapeo_columnas: opciones.data.mapeo_columnas,
          total_filas: archivoLeido.filas.length,
          creada_por: membresia_id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        },
        select: seleccionPublica,
      });
      await this.bitacora.registrar(
        { accion: 'crear', entidad_tipo: 'importacion', entidad_id: fila.id },
        auditoria,
      );
      await this.cola.publicarValidacion(fila.id);
      // Ante rollback se conserva solo el objeto huérfano; el mantenimiento lo retira tras 24 h.
      return representar(fila);
    });
  }

  async consultar(id: string) {
    const fila = await this.tenant.db.importacion.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, id, eliminado_en: null },
      select: seleccionPublica,
    });
    if (!fila) throw new NotFoundException();
    return representar(fila);
  }
}
