import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { comprobanteRespuestaSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { ErrorStorage, StorageService } from '../archivos/storage.service.js';
import { ComprobanteProcesador } from '../archivos/comprobante-procesador.service.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
@Injectable()
export class ComprobantesService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly acceso: PagosAccesoService,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly limites: LimitesService,
    private readonly storage: StorageService,
    private readonly procesador: ComprobanteProcesador,
    private readonly bitacora: BitacoraService,
    private readonly consulta: PagosConsultaService,
  ) {}
  async descargar(pago_id: string) {
    const d = await this.consulta.consultar(pago_id),
      id = d.pago.comprobante_archivo_id;
    if (!id) throw new NotFoundException();
    const empresa_id = this.tenant.sesion.empresa_id;
    const f = await this.tenant.db.archivo.findFirst({
      where: { empresa_id, id, categoria: 'comprobante', eliminado_en: null },
    });
    if (!f || !['application/pdf', 'image/webp'].includes(f.mime)) throw new NotFoundException();
    let datos: Buffer;
    try {
      datos = await this.storage.leer(empresa_id, f.ruta_storage);
    } catch (e: unknown) {
      if (e instanceof ErrorStorage && e.codigo === 'NO_ENCONTRADO') throw new NotFoundException();
      throw new InternalServerErrorException();
    }
    if (
      BigInt(datos.length) !== f.tamano_bytes ||
      createHash('sha256').update(datos).digest('hex') !== f.sha256
    )
      throw new InternalServerErrorException();
    return new StreamableFile(datos, {
      type: f.mime,
      disposition: `attachment; filename="comprobante.${f.mime === 'application/pdf' ? 'pdf' : 'webp'}"`,
      length: datos.length,
    });
  }
  async cargar(cliente_id: string, contenido: Buffer | undefined, auditoria: DatosAuditoria) {
    await this.tenant.db
      .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
    await this.limites.bloquearEmpresa();
    await this.membresias.canActivate();
    await this.acceso.consultar();
    await this.autorizacion.exigir('cobranza.cobrar');
    await this.acceso.cliente(cliente_id);
    const procesado = await this.procesador.procesar(contenido),
      { empresa_id, membresia_id } = this.tenant.sesion;
    return this.limites.ejecutar('archivos_mb', BigInt(procesado.contenido.length), async () => {
      const objeto = await this.storage.guardar(empresa_id, procesado.contenido);
      const f = await this.tenant.db.archivo.create({
        data: {
          empresa_id,
          categoria: 'comprobante',
          nombre_original: procesado.nombre,
          mime: procesado.mime,
          tamano_bytes: objeto.tamano_bytes,
          sha256: objeto.sha256,
          ruta_storage: objeto.clave,
          subido_por: membresia_id,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
        },
      });
      await this.bitacora.registrar(
        { accion: 'crear', entidad_tipo: 'archivo', entidad_id: f.id },
        auditoria,
      );
      return comprobanteRespuestaSchema.parse({
        id: f.id,
        empresa_id: f.empresa_id,
        version: f.version,
        creado_en: f.creado_en.toISOString(),
        actualizado_en: f.actualizado_en.toISOString(),
        creado_por: f.creado_por,
        actualizado_por: f.actualizado_por,
        eliminado_en: null,
        categoria: f.categoria,
        nombre_original: f.nombre_original,
        mime: f.mime,
        tamano_bytes: f.tamano_bytes.toString(),
        sha256: f.sha256,
        subido_por: f.subido_por,
      });
    });
  }
}
