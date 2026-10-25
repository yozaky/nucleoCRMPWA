import { Injectable } from '@nestjs/common';
import { comprobanteRespuestaSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { StorageService } from '../archivos/storage.service.js';
import { ComprobanteProcesador } from '../archivos/comprobante-procesador.service.js';
import { PagosAccesoService } from './pagos-acceso.service.js';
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
  ) {}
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
