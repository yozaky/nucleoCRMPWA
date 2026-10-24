import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  pagoIdSchema,
  pagosConsultaSchema,
  pagosListaSchema,
  pagoDetalleSchema,
  clientesCobranzaConsultaSchema,
  clientesCobranzaListaSchema,
  metodosPagoListaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
class PagoIdDto extends createZodDto(pagoIdSchema) {}
class PagosConsultaDto extends createZodDto(pagosConsultaSchema) {}
class PagosListaDto extends createZodDto(pagosListaSchema) {}
class PagoDetalleDto extends createZodDto(pagoDetalleSchema) {}
class ClientesCobranzaConsultaDto extends createZodDto(clientesCobranzaConsultaSchema) {}
class ClientesCobranzaListaDto extends createZodDto(clientesCobranzaListaSchema) {}
class MetodosPagoListaDto extends createZodDto(metodosPagoListaSchema) {}
@ApiTags('pagos')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('pagos')
export class PagosController {
  constructor(private readonly consulta: PagosConsultaService) {}
  @Get('clientes')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ClientesCobranzaListaDto, status: 200 })
  clientes(@Query() q: ClientesCobranzaConsultaDto) {
    return this.consulta.clientes(q);
  }
  @Get('metodos')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MetodosPagoListaDto, status: 200 })
  metodos() {
    return this.consulta.metodos();
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: PagosListaDto, status: 200 })
  listar(@Query() q: PagosConsultaDto) {
    return this.consulta.listar(q);
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: PagoDetalleDto, status: 200 })
  consultar(@Param() p: PagoIdDto) {
    return this.consulta.consultar(p.id);
  }
}
