import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { cobranzaConsultaSchema, cobranzaResumenSchema, cobranzaVencidasSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { CobranzaService } from './cobranza.service.js';
class CobranzaConsultaDto extends createZodDto(cobranzaConsultaSchema) {}
class CobranzaResumenDto extends createZodDto(cobranzaResumenSchema) {}
class CobranzaVencidasDto extends createZodDto(cobranzaVencidasSchema) {}
@ApiTags('cobranza')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('cobranza')
export class CobranzaController {
  constructor(private readonly cobranza: CobranzaService) {}
  @Get('resumen')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: CobranzaResumenDto, status: 200 })
  resumen(@Query() q: CobranzaConsultaDto) {
    return this.cobranza.resumen(q);
  }
  @Get('vencidas')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: CobranzaVencidasDto, status: 200 })
  vencidas(@Query() q: CobranzaConsultaDto) {
    return this.cobranza.vencidas(q);
  }
}
