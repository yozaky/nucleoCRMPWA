import { Controller, Get, Header, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { authMeRespuestaSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { Autenticado } from './jwt-auth.guard.js';
import { AutorizacionService } from './autorizacion.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';

class MeRespuestaDto extends createZodDto(authMeRespuestaSchema) {}

@ApiTags('auth')
@Autenticado()
@Controller('me')
export class MeController {
  constructor(
    private readonly tenant: TenantContext,
    private readonly autorizacion: AutorizacionService,
  ) {}

  @Get()
  @Auditar({ accion: 'consultar', entidad_tipo: 'cuenta' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: MeRespuestaDto, status: 200 })
  async obtener() {
    const sesion = this.tenant.sesion;
    const db = this.tenant.db;
    const perfil = await this.autorizacion.perfil();
    // Consultas secuenciales: la transacción usa una sola conexión PostgreSQL.
    // Durante el despliegue la columna opcional puede no estar aplicada todavía.
    const [usuario] = await db.$queryRaw<MeRespuestaDto['usuario'][]>`
      SELECT u.id, u.nombre, u.correo::text AS correo, u.telefono, u.idioma,
        to_jsonb(u)->>'foto_google_url' AS foto_google_url
      FROM public.usuario AS u
      WHERE u.id = ${sesion.usuario_id}::uuid
    `;
    const empresa = await db.empresa.findUnique({
      where: { id: sesion.empresa_id },
      select: {
        id: true,
        nombre_comercial: true,
        zona_horaria: true,
        moneda: true,
        permite_stock_negativo: true,
      },
    });
    if (!usuario || !empresa) throw new UnauthorizedException();
    return authMeRespuestaSchema.parse({
      usuario,
      empresa,
      ...perfil,
    });
  }
}
