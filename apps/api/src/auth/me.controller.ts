import { Controller, Get, Header, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { authMeRespuestaSchema } from 'shared';
import { TenantContext } from '../common/tenant-context.js';
import { Autenticado } from './jwt-auth.guard.js';

class MeRespuestaDto extends createZodDto(authMeRespuestaSchema) {}

@ApiTags('auth')
@Autenticado()
@Controller('me')
export class MeController {
  constructor(private readonly tenant: TenantContext) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: MeRespuestaDto, status: 200 })
  async obtener() {
    const sesion = this.tenant.sesion;
    const db = this.tenant.db;
    const membresia = await db.membresia.findFirst({
      where: {
        id: sesion.membresia_id,
        usuario_id: sesion.usuario_id,
        empresa_id: sesion.empresa_id,
        rol: { is: { clave: sesion.rol } },
      },
      select: {
        id: true,
        alcance_datos: true,
        rol_id: true,
      },
    });
    if (!membresia) throw new UnauthorizedException();
    // Consultas secuenciales: la transacción usa una sola conexión PostgreSQL.
    const usuario = await db.usuario.findUnique({
      where: { id: sesion.usuario_id },
      select: { id: true, nombre: true, correo: true, telefono: true, idioma: true },
    });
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
    const permisos = await db.rolPermiso.findMany({
      where: { rol_id: membresia.rol_id },
      select: { permiso_clave: true, alcance: true },
      orderBy: { permiso_clave: 'asc' },
    });
    return authMeRespuestaSchema.parse({
      usuario,
      empresa,
      membresia: {
        id: membresia.id,
        rol: sesion.rol,
        alcance_datos: membresia.alcance_datos,
      },
      permisos: permisos
        .map((p) => ({ clave: p.permiso_clave, alcance: p.alcance }))
        .sort((a, b) => a.clave.localeCompare(b.clave)),
    });
  }
}
