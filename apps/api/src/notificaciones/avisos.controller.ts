import { Body, Controller, Get, Header, Param, Patch, Query } from '@nestjs/common';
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
class IdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ConsultaDto extends createZodDto(avisosConsultaSchema) {}
class ListaDto extends createZodDto(avisosListaSchema) {}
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
  @ZodResponse({ type: ListaDto, status: 200 })
  listar(@Query() q: ConsultaDto) {
    return this.avisos.listar(q);
  }
  @Patch(':id/leer')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisoDto, status: 200 })
  leer(@Param() p: IdDto, @Body() cuerpo: LeerDto) {
    return this.avisos.leer(p.id, cuerpo.version);
  }
}
