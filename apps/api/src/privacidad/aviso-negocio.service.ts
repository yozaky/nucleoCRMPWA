import { Injectable } from '@nestjs/common';
import {
  avisoNegocioRespuestaSchema,
  configuracionAvisoNegocioSchema,
  generarAvisoNegocio,
  publicacionAvisoNegocioSchema,
  type ConfiguracionAvisoNegocio,
} from 'shared';
import { Prisma } from '../generated/prisma/client.js';
import type { AvisoNegocio } from '../generated/prisma/client.js';
import { TenantContext } from '../common/tenant-context.js';
import { PrismaService } from '../common/prisma.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { LimitesService } from '../planes/limites.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { BitacoraService, type DatosAuditoria } from '../common/bitacora.service.js';
import { ProblemException } from '../common/problem-details.filter.js';

@Injectable()
export class AvisoNegocioService {
  constructor(
    private readonly tenant: TenantContext,
    private readonly prisma: PrismaService,
    private readonly autorizacion: AutorizacionService,
    private readonly membresias: TenantGuard,
    private readonly limites: LimitesService,
    private readonly derechos: DerechosService,
    private readonly bitacora: BitacoraService,
  ) {}

  private async acceso(escritura = false) {
    if (escritura) {
      await this.tenant.db
        .$queryRaw`SELECT id FROM usuario WHERE id=${this.tenant.sesion.usuario_id}::uuid FOR KEY SHARE`;
      await this.limites.bloquearEmpresa();
      await this.membresias.canActivate();
    }
    await this.autorizacion.exigir('privacidad.administrar');
    const d = await this.derechos.vigentes();
    if (d.modo === 'exportacion' || (escritura && d.modo !== 'escritura'))
      throw new ProblemException(
        403,
        'SIN_PERMISO',
        'La suscripción no permite esta operación de privacidad.',
      );
  }
  private async actual() {
    return this.tenant.db.avisoNegocio.findFirst({
      where: { empresa_id: this.tenant.sesion.empresa_id, eliminado_en: null },
    });
  }
  private respuesta(fila: AvisoNegocio) {
    return avisoNegocioRespuestaSchema.parse({
      id: fila.id,
      version: fila.version,
      actualizado_en: fila.actualizado_en.toISOString(),
      configuracion: fila.configuracion,
      previsualizacion: generarAvisoNegocio(fila.configuracion),
      publicacion: fila.publicacion,
    });
  }
  async consultar() {
    await this.acceso();
    const fila = await this.actual();
    return { aviso: fila ? this.respuesta(fila) : null };
  }
  private conflicto(): never {
    throw new ProblemException(
      409,
      'VERSION_CONFLICT',
      'El aviso cambió. Actualiza la vista antes de continuar.',
    );
  }
  async guardar(
    entrada: { version?: number | undefined; configuracion: ConfiguracionAvisoNegocio },
    auditoria: DatosAuditoria,
  ) {
    await this.acceso(true);
    const actual = await this.actual(),
      s = this.tenant.sesion;
    if (
      (actual && entrada.version !== actual.version) ||
      (!actual && entrada.version !== undefined)
    )
      this.conflicto();
    const configuracion = configuracionAvisoNegocioSchema.parse(entrada.configuracion);
    const fila = actual
      ? await this.tenant.db.avisoNegocio.update({
          where: { empresa_id: s.empresa_id },
          data: { configuracion, actualizado_por: s.membresia_id },
        })
      : await this.tenant.db.avisoNegocio.create({
          data: {
            empresa_id: s.empresa_id,
            configuracion,
            creado_por: s.membresia_id,
            actualizado_por: s.membresia_id,
          },
        });
    await this.bitacora.registrar(
      {
        accion: actual ? 'actualizar' : 'crear',
        entidad_tipo: 'aviso_negocio',
        entidad_id: fila.id,
      },
      auditoria,
    );
    return this.respuesta(fila);
  }
  async publicar(version: number, auditoria: DatosAuditoria) {
    await this.acceso(true);
    const actual = await this.actual();
    if (!actual || actual.version !== version) this.conflicto();
    const configuracion = configuracionAvisoNegocioSchema.parse(actual.configuracion),
      ahora = new Date();
    const textos = generarAvisoNegocio(configuracion);
    const copia = publicacionAvisoNegocioSchema.parse({
      ...textos,
      id: actual.id,
      version,
      responsable: configuracion.responsable,
      publicado_en: ahora.toISOString(),
    });
    // Las versiones ya entregadas siguen existiendo aunque se retire la página pública.
    await this.tenant.db.avisoPrivacidadVersion.updateMany({
      where: {
        empresa_id: this.tenant.sesion.empresa_id,
        version: { startsWith: `negocio-${actual.id}-` },
        vigente_hasta: null,
      },
      data: { vigente_hasta: ahora },
    });
    await this.tenant.db.avisoPrivacidadVersion.createMany({
      data: (['integral', 'simplificado'] as const).map((tipo) => ({
        empresa_id: this.tenant.sesion.empresa_id,
        tipo,
        version: `negocio-${actual.id}-${version}`,
        contenido: textos[tipo],
        vigente_desde: ahora,
      })),
    });
    const fila = await this.tenant.db.avisoNegocio.update({
      where: { empresa_id: this.tenant.sesion.empresa_id },
      data: { publicacion: copia, actualizado_por: this.tenant.sesion.membresia_id },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'aviso_negocio_publicacion', entidad_id: actual.id },
      auditoria,
    );
    return this.respuesta(fila);
  }
  async retirar(version: number, auditoria: DatosAuditoria) {
    await this.acceso(true);
    const actual = await this.actual();
    if (!actual || actual.version !== version) this.conflicto();
    const fila = await this.tenant.db.avisoNegocio.update({
      where: { empresa_id: this.tenant.sesion.empresa_id },
      data: { publicacion: Prisma.DbNull, actualizado_por: this.tenant.sesion.membresia_id },
    });
    await this.bitacora.registrar(
      { accion: 'actualizar', entidad_tipo: 'aviso_negocio_retiro', entidad_id: actual.id },
      auditoria,
    );
    return this.respuesta(fila);
  }
  async publico(id: string) {
    const acceso = await this.prisma.cliente.accesoAvisoPublico.findUnique({
      where: { aviso_id: id },
    });
    const noEncontrado = () =>
      new ProblemException(404, 'NO_ENCONTRADO', 'El aviso no está publicado o fue retirado.');
    if (!acceso) throw noEncontrado();
    return this.prisma.cliente.$transaction(async (db) => {
      // El ámbito sale del localizador de publicaciones, nunca de una empresa elegida por la petición.
      await db.$queryRaw`SELECT set_config('app.empresa_id',${acceso.empresa_id},true)`;
      const fila = await db.avisoNegocio.findFirst({
        where: { empresa_id: acceso.empresa_id, id, eliminado_en: null },
        select: { publicacion: true },
      });
      if (!fila?.publicacion) throw noEncontrado();
      const copia = publicacionAvisoNegocioSchema.parse(fila.publicacion);
      if (copia.id !== id) throw noEncontrado();
      return copia;
    });
  }
}
