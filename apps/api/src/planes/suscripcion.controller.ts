import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { empresaSuscripcionRespuestaSchema } from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { DerechosService } from './derechos.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';

class SuscripcionRespuestaDto extends createZodDto(empresaSuscripcionRespuestaSchema) {}

@ApiTags('empresa')
@Autenticado()
@Controller('empresa/suscripcion')
export class SuscripcionController {
  constructor(private readonly derechos: DerechosService) {}

  @Get()
  @Auditar({ accion: 'consultar', entidad_tipo: 'suscripcion' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: SuscripcionRespuestaDto, status: 200 })
  obtener() {
    return this.derechos.consultar();
  }
}
