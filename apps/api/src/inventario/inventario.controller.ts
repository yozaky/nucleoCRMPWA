import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  existenciasConsultaSchema,
  existenciasListaSchema,
  movimientosConsultaSchema,
  movimientosListaSchema,
  inventarioEntradaSchema,
  inventarioSalidaSchema,
  inventarioAjusteSchema,
  inventarioMermaSchema,
  inventarioReversoSchema,
  movimientoRespuestaSchema,
  movimientoKardexSchema,
  inventarioMovimientoIdSchema,
  inventarioComprobarEntradaSchema,
  inventarioComprobacionSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { OperacionDeConsulta, RequiereCapacidad } from '../planes/capacidad.guard.js';
import { InventarioConsultaService } from './inventario-consulta.service.js';
import { InventarioManualService } from './inventario-manual.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';
class ExistenciasConsultaDto extends createZodDto(existenciasConsultaSchema) {}
class ExistenciasListaDto extends createZodDto(existenciasListaSchema) {}
class MovimientosConsultaDto extends createZodDto(movimientosConsultaSchema) {}
class MovimientosListaDto extends createZodDto(movimientosListaSchema) {}
class InventarioEntradaDto extends createZodDto(inventarioEntradaSchema) {}
class InventarioSalidaDto extends createZodDto(inventarioSalidaSchema) {}
class InventarioAjusteDto extends createZodDto(inventarioAjusteSchema) {}
class InventarioMermaDto extends createZodDto(inventarioMermaSchema) {}
class InventarioReversoDto extends createZodDto(inventarioReversoSchema) {}
class MovimientoDto extends createZodDto(movimientoRespuestaSchema) {}
class MovimientoKardexDto extends createZodDto(movimientoKardexSchema) {}
class MovimientoIdDto extends createZodDto(inventarioMovimientoIdSchema) {}
class InventarioComandoDto extends createZodDto(inventarioComprobarEntradaSchema) {}
class InventarioComprobacionDto extends createZodDto(inventarioComprobacionSchema) {}
@ApiTags('inventario')
@Controller('inventario')
@Permisos('inventario.ver')
@RequiereCapacidad('inventario')
export class InventarioController {
  constructor(
    private readonly consulta: InventarioConsultaService,
    private readonly manual: InventarioManualService,
  ) {}
  @Post('comprobar')
  @OperacionDeConsulta()
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave persistida de la captura que se consulta.',
  })
  @ZodResponse({ type: InventarioComprobacionDto, status: 200 })
  comprobar(
    @Body() e: InventarioComandoDto,
    @Headers('idempotency-key') clave: string | undefined,
  ) {
    return this.manual.comprobar(e.comando, clave);
  }
  @Post('reversos')
  @Permisos('inventario.mover')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave estable del reverso autorizado.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientoDto, status: 201 })
  reverso(
    @Body() e: InventarioReversoDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.manual.reverso(e, clave, datosAuditoria(r));
  }
  @Post('mermas')
  @Permisos('inventario.mover')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'Clave estable de la merma.' })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientoDto, status: 201 })
  merma(
    @Body() e: InventarioMermaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.manual.merma(e, clave, datosAuditoria(r));
  }
  @Post('ajustes')
  @Permisos('inventario.mover')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave estable del conteo físico.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientoDto, status: 201 })
  ajuste(
    @Body() e: InventarioAjusteDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.manual.ajuste(e, clave, datosAuditoria(r));
  }
  @Post('salidas')
  @Permisos('inventario.mover')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave estable de esta salida manual.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientoDto, status: 201 })
  salida(
    @Body() e: InventarioSalidaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.manual.salida(e, clave, datosAuditoria(r));
  }
  @Post('entradas')
  @Permisos('inventario.mover')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clave estable de la captura manual; conservar al reintentar.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientoDto, status: 201 })
  entrada(
    @Body() e: InventarioEntradaDto,
    @Headers('idempotency-key') clave: string | undefined,
    @Req() r: Request,
  ) {
    return this.manual.entrada(e, clave, datosAuditoria(r));
  }
  @Get('movimientos/:id')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientoKardexDto, status: 200 })
  movimiento(@Param() p: MovimientoIdDto) {
    return this.consulta.movimiento(p.id);
  }
  @Get('movimientos')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: MovimientosListaDto, status: 200 })
  movimientos(@Query() q: MovimientosConsultaDto) {
    return this.consulta.movimientos(q);
  }
  @Get('alertas')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ExistenciasListaDto, status: 200 })
  alertas(@Query() q: ExistenciasConsultaDto) {
    return this.consulta.existencias(q, true);
  }
  @Get('existencias')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ExistenciasListaDto, status: 200 })
  existencias(@Query() q: ExistenciasConsultaDto) {
    return this.consulta.existencias(q);
  }
}
