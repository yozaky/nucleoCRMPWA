import { Body, Controller, Get, Header, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import {
  idSchema,
  avisoBandejaSchema,
  avisoLeerSchema,
  avisosConsultaSchema,
  avisosListaSchema,
} from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { AvisosService } from './avisos.service.js';
class AvisosIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class AvisosConsultaDto extends createZodDto(avisosConsultaSchema) {}
class AvisosListaDto extends createZodDto(avisosListaSchema) {}
class LeerDto extends createZodDto(avisoLeerSchema) {}
class AvisoDto extends createZodDto(avisoBandejaSchema) {}
/** Cuenta personal: todos los roles consultan exclusivamente sus propios avisos. */
@ApiTags('notificaciones')
@Autenticado()
@Controller('notificaciones')
export class AvisosController {
  constructor(private readonly avisos: AvisosService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisosListaDto, status: 200 })
  listar(@Query() q: AvisosConsultaDto) {
    return this.avisos.listar(q);
  }
  @Post('probar')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisoDto, status: 201 })
  probar() {
    return this.avisos.probar();
  }
  @Patch(':id/leer')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisoDto, status: 200 })
  leer(@Param() p: AvisosIdDto, @Body() cuerpo: LeerDto) {
    return this.avisos.leer(p.id, cuerpo.version);
  }
}
