import { Body, Controller, Get, Put, Header, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import { configuracionCobranzaEntradaSchema, configuracionCobranzaRespuestaSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ConfiguracionCobranzaService } from './configuracion-cobranza.service.js';
class ConfiguracionEntradaDto extends createZodDto(configuracionCobranzaEntradaSchema) {}
class ConfiguracionRespuestaDto extends createZodDto(configuracionCobranzaRespuestaSchema) {}
@ApiTags('cobranza')
@Permisos('plan.administrar')
@RequiereCapacidad('ventas')
@Controller('cobranza/configuracion')
export class ConfiguracionCobranzaController {
  constructor(private readonly configuracion: ConfiguracionCobranzaService) {}
  @Get()
  @ApiOperation({ summary: 'Consultar calendario de cobranza del negocio' })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ConfiguracionRespuestaDto, status: 200 })
  consultar() {
    return this.configuracion.consultar();
  }
  @Put()
  @ApiOperation({
    summary: 'Guardar calendario con versión conocida',
    description:
      'Solo la persona dueña. Días entre -365 y 365 sin duplicados, hasta 32; un arreglo vacío suspende avisos. Hora HH:mm:ss en la zona horaria del negocio. notificar_push prepara la preferencia para T8.2; la notificación interna se crea siempre.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: ConfiguracionRespuestaDto, status: 200 })
  actualizar(@Body() e: ConfiguracionEntradaDto, @Req() r: Request) {
    return this.configuracion.actualizar(e, datosAuditoria(r));
  }
}
