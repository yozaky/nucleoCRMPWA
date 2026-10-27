import { Body, Controller, Get, Header, Post, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  avisoNegocioConsultaSchema,
  avisoNegocioGuardarSchema,
  avisoNegocioPublicarSchema,
  avisoNegocioRespuestaSchema,
  avisoPublicoConsultaSchema,
  publicacionAvisoNegocioSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { Publico } from '../auth/jwt-auth.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { AvisoNegocioService } from './aviso-negocio.service.js';
class AvisoNegocioGuardarDto extends createZodDto(avisoNegocioGuardarSchema) {}
class AvisoNegocioVersionDto extends createZodDto(avisoNegocioPublicarSchema) {}
class AvisoNegocioConsultaDto extends createZodDto(avisoNegocioConsultaSchema) {}
class AvisoNegocioRespuestaDto extends createZodDto(avisoNegocioRespuestaSchema) {}
class AvisoPublicoConsultaDto extends createZodDto(avisoPublicoConsultaSchema) {}
class AvisoPublicacionDto extends createZodDto(publicacionAvisoNegocioSchema) {}
@ApiTags('privacidad')
@Permisos('privacidad.administrar')
@Controller('empresa/privacidad/aviso')
export class AvisoNegocioController {
  constructor(private readonly avisos: AvisoNegocioService) {}
  @Get()
  @ApiOperation({ summary: 'Consultar borrador y publicación del aviso del negocio' })
  @Header('Cache-Control', 'private, no-store')
  @Auditar({ accion: 'consultar', entidad_tipo: 'aviso_negocio' })
  @ZodResponse({ type: AvisoNegocioConsultaDto, status: 200 })
  consultar() {
    return this.avisos.consultar();
  }
  @Put()
  @ApiOperation({ summary: 'Guardar configuración sin publicar; requiere versión si ya existe' })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisoNegocioRespuestaDto, status: 200 })
  guardar(@Body() e: AvisoNegocioGuardarDto, @Req() r: Request) {
    return this.avisos.guardar(e, datosAuditoria(r));
  }
  @Post('publicar')
  @ApiOperation({
    summary: 'Publicar explícitamente una copia del aviso como borrador jurídico',
    description:
      'Solo campos declarados; guardar ediciones no cambia la copia pública. No registra entrega ni consentimiento.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisoNegocioRespuestaDto, status: 200 })
  publicar(@Body() e: AvisoNegocioVersionDto, @Req() r: Request) {
    return this.avisos.publicar(e.version, datosAuditoria(r));
  }
  @Post('retirar')
  @ApiOperation({ summary: 'Retirar la página pública conservando las versiones históricas' })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: AvisoNegocioRespuestaDto, status: 200 })
  retirar(@Body() e: AvisoNegocioVersionDto, @Req() r: Request) {
    return this.avisos.retirar(e.version, datosAuditoria(r));
  }
}
@ApiTags('privacidad')
@Publico()
@Controller('privacidad/aviso')
export class AvisoPublicoController {
  constructor(private readonly avisos: AvisoNegocioService) {}
  @Get()
  @ApiOperation({
    summary: 'Leer únicamente el aviso publicado identificado por su enlace público',
  })
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @ZodResponse({ type: AvisoPublicacionDto, status: 200 })
  consultar(@Query() q: AvisoPublicoConsultaDto) {
    return this.avisos.publico(q.aviso);
  }
}
