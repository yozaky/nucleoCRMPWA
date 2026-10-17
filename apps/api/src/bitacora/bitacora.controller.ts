import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { bitacoraConsultaSchema, bitacoraListaRespuestaSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { BitacoraService } from '../common/bitacora.service.js';

class ConsultaDto extends createZodDto(bitacoraConsultaSchema) {}
class ListaDto extends createZodDto(bitacoraListaRespuestaSchema) {}

@ApiTags('bitacora')
@Permisos('bitacora.ver')
@Controller('bitacora')
export class BitacoraController {
  constructor(private readonly bitacora: BitacoraService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Auditar({ accion: 'consultar', entidad_tipo: 'bitacora' })
  @ZodResponse({ type: ListaDto, status: 200 })
  listar(@Query() consulta: ConsultaDto) {
    return this.bitacora.listar(consulta);
  }
}
