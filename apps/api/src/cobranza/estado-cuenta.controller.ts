import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { pagoIdSchema, estadoCuentaConsultaSchema, estadoCuentaRespuestaSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { EstadoCuentaService } from './estado-cuenta.service.js';
class ClienteCuentaIdDto extends createZodDto(pagoIdSchema) {}
class EstadoCuentaConsultaDto extends createZodDto(estadoCuentaConsultaSchema) {}
class EstadoCuentaRespuestaDto extends createZodDto(estadoCuentaRespuestaSchema) {}
@ApiTags('cobranza')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('clientes/:id/estado-de-cuenta')
export class EstadoCuentaController {
  constructor(private readonly cuenta: EstadoCuentaService) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: EstadoCuentaRespuestaDto, status: 200 })
  consultar(@Param() p: ClienteCuentaIdDto, @Query() q: EstadoCuentaConsultaDto) {
    return this.cuenta.consultar(p.id, q);
  }
}
