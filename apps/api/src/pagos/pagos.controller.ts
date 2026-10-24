import { Body, Controller, Get, Header, Headers, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  pagoIdSchema,
  pagosConsultaSchema,
  pagosListaSchema,
  pagoDetalleSchema,
  clientesCobranzaConsultaSchema,
  clientesCobranzaListaSchema,
  metodosPagoListaSchema,
  pagoRegistrarEntradaSchema,
  pagoCancelarComandoSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { PagosConsultaService } from './pagos-consulta.service.js';
import { PagosService } from './pagos.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';
class PagoRegistrarDto extends createZodDto(pagoRegistrarEntradaSchema) {}
class PagoCancelarDto extends createZodDto(pagoCancelarComandoSchema) {}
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
  constructor(
    private readonly consulta: PagosConsultaService,
    private readonly pagos: PagosService,
  ) {}
  @Get('comprobar')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave del intento que se quiere consultar; esta operación no registra dinero.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: PagoDetalleDto, status: 200 })
  comprobar(@Headers('idempotency-key') clave: string | undefined) {
    return this.consulta.comprobar(clave);
  }
  @Post(':id/cancelar')
  @Permisos('cobranza.cancelar')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: PagoDetalleDto, status: 200 })
  cancelar(@Param() p: PagoIdDto, @Body() e: PagoCancelarDto, @Req() r: Request) {
    return this.pagos.cancelar(p.id, e, datosAuditoria(r));
  }
  @Post()
  @Permisos('cobranza.cobrar')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave estable de esta captura de pago; reutilizarla al reintentar.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: PagoDetalleDto, status: 201 })
  registrar(
    @Body() e: PagoRegistrarDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.pagos.registrar(e, clave, datosAuditoria(r));
  }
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
