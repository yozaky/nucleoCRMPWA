import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  InternalServerErrorException,
  NotFoundException,
  Patch,
  Put,
  StreamableFile,
  UploadedFile,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiProduces, ApiTags } from '@nestjs/swagger';
import { createHash } from 'node:crypto';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { negocioEditarSchema, negocioPerfilSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { ProblemException } from '../common/problem-details.filter.js';
import { TenantContext } from '../common/tenant-context.js';
import { DerechosService } from '../planes/derechos.service.js';
import { LimitesService } from '../planes/limites.service.js';
import { ProcesadorImagenProducto } from '../archivos/imagen-producto.service.js';
import { ErrorStorage, StorageService } from '../archivos/storage.service.js';
import { ImagenProductoMultipart } from '../productos/imagen-multipart.interceptor.js';

class NegocioEditarDto extends createZodDto(negocioEditarSchema) {}
class NegocioPerfilDto extends createZodDto(negocioPerfilSchema) {}
const CAMPOS = {
  id: true,
  nombre_comercial: true,
  razon_social: true,
  correo: true,
  telefono: true,
  logo_archivo_id: true,
  moneda: true,
  actualizado_en: true,
} as const;

@ApiTags('negocio')
@Autenticado()
@Controller('empresa/perfil')
export class NegocioController {
  constructor(
    private readonly tenant: TenantContext,
    private readonly derechos: DerechosService,
    private readonly limites: LimitesService,
    private readonly almacenamiento: StorageService,
    private readonly procesador: ProcesadorImagenProducto,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: NegocioPerfilDto, status: 200 })
  perfil() {
    return this.leer();
  }

  @Patch()
  @Permisos('usuarios.administrar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'empresa' })
  @ZodResponse({ type: NegocioPerfilDto, status: 200 })
  async editar(@Body() entrada: NegocioEditarDto) {
    const { actualizado_en, moneda, ...datos } = entrada;
    const actual = await this.bloquear();
    if (Date.parse(actual.actualizado_en) !== Date.parse(actualizado_en))
      throw new ProblemException(
        409,
        'VERSION_CONFLICT',
        'El perfil cambió. Vuelve a cargar los datos.',
      );
    await this.tenant.db.empresa.update({
      where: { id: actual.id },
      data: { ...datos, ...(moneda ? { moneda } : {}), actualizado_en: new Date() },
    });
    if (moneda && moneda !== actual.moneda) {
      await this.tenant.db.$executeRaw`
        WITH importes AS (
          SELECT cliente_id, saldo AS importe FROM nota_venta
          WHERE empresa_id=${actual.id}::uuid AND moneda=${moneda} AND estado='emitida' AND eliminado_en IS NULL
          UNION ALL
          SELECT cliente_id, monto_aplicado-monto FROM pago
          WHERE empresa_id=${actual.id}::uuid AND moneda=${moneda} AND estado='aplicado' AND eliminado_en IS NULL
        ), saldos AS (
          SELECT cliente_id,sum(importe) saldo FROM importes GROUP BY cliente_id
        )
        UPDATE cliente c SET saldo_cache=origen.saldo, actualizado_por=${this.tenant.sesion.membresia_id}::uuid
        FROM (SELECT cl.id,COALESCE(s.saldo,0) saldo FROM cliente cl LEFT JOIN saldos s ON s.cliente_id=cl.id
          WHERE cl.empresa_id=${actual.id}::uuid AND cl.eliminado_en IS NULL) origen
        WHERE c.empresa_id=${actual.id}::uuid AND c.id=origen.id AND c.saldo_cache IS DISTINCT FROM origen.saldo`;
    }
    return this.leer();
  }

  @Get('logo')
  @Header('Cache-Control', 'private, no-store')
  @ApiProduces('image/webp')
  async logo() {
    const empresa = await this.leer();
    if (!empresa.logo_archivo_id) throw new NotFoundException();
    const archivo = await this.tenant.db.archivo.findFirst({
      where: {
        id: empresa.logo_archivo_id,
        empresa_id: empresa.id,
        categoria: 'logo',
        mime: 'image/webp',
        eliminado_en: null,
      },
    });
    if (!archivo) throw new NotFoundException();
    try {
      const contenido = await this.almacenamiento.leer(empresa.id, archivo.ruta_storage);
      if (
        BigInt(contenido.length) !== archivo.tamano_bytes ||
        createHash('sha256').update(contenido).digest('hex') !== archivo.sha256
      )
        throw new InternalServerErrorException();
      return new StreamableFile(contenido, { type: 'image/webp', length: contenido.length });
    } catch (error: unknown) {
      if (error instanceof ErrorStorage && error.codigo === 'NO_ENCONTRADO')
        throw new NotFoundException();
      throw new InternalServerErrorException();
    }
  }

  @Put('logo')
  @Permisos('usuarios.administrar')
  @ImagenProductoMultipart()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['imagen'],
      properties: { imagen: { type: 'string', format: 'binary' } },
    },
  })
  @Auditar({ accion: 'actualizar', entidad_tipo: 'empresa' })
  @ZodResponse({ type: NegocioPerfilDto, status: 200 })
  async guardarLogo(@UploadedFile() archivo: { buffer: Buffer } | undefined) {
    if (!archivo?.buffer) throw new BadRequestException('Elige una imagen para el logo.');
    const actual = await this.bloquear();
    const { miniatura } = await this.procesador.procesar(archivo.buffer);
    await this.retirarLogo(actual);
    return this.limites.ejecutar('archivos_mb', BigInt(miniatura.length), async () => {
      const { membresia_id } = this.tenant.sesion;
      const objeto = await this.almacenamiento.guardar(actual.id, miniatura);
      const logo = await this.tenant.db.archivo.create({
        data: {
          empresa_id: actual.id,
          categoria: 'logo',
          nombre_original: 'logo.webp',
          mime: 'image/webp',
          ruta_storage: objeto.clave,
          tamano_bytes: objeto.tamano_bytes,
          sha256: objeto.sha256,
          creado_por: membresia_id,
          actualizado_por: membresia_id,
          subido_por: membresia_id,
        },
      });
      await this.tenant.db.empresa.update({
        where: { id: actual.id },
        data: { logo_archivo_id: logo.id },
      });
      return this.leer();
    });
  }

  @Delete('logo')
  @Permisos('usuarios.administrar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'empresa' })
  @ZodResponse({ type: NegocioPerfilDto, status: 200 })
  async quitarLogo() {
    await this.retirarLogo(await this.bloquear());
    return this.leer();
  }

  private async leer() {
    const empresa = await this.tenant.db.empresa.findUniqueOrThrow({
      where: { id: this.tenant.sesion.empresa_id },
      select: CAMPOS,
    });
    return negocioPerfilSchema.parse({
      ...empresa,
      actualizado_en: empresa.actualizado_en.toISOString(),
    });
  }

  private async bloquear() {
    await this.limites.bloquearEmpresa();
    if ((await this.derechos.vigentes()).modo !== 'escritura')
      throw new ProblemException(403, 'SIN_PERMISO', 'El plan está en modo de solo lectura.');
    return this.leer();
  }

  private async retirarLogo({ id, logo_archivo_id }: NegocioPerfilDto) {
    if (!logo_archivo_id) return;
    await this.tenant.db.empresa.update({ where: { id }, data: { logo_archivo_id: null } });
    await this.tenant.db.archivo.updateMany({
      where: { id: logo_archivo_id, empresa_id: id, categoria: 'logo', eliminado_en: null },
      data: { eliminado_en: new Date(), actualizado_por: this.tenant.sesion.membresia_id },
    });
  }
}
