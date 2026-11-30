import { Body, Controller, Header, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import type { Request } from 'express';
import { recuperarTitularFacturacionSchema } from 'shared';
import { OperadorPlanesGuard } from '../admin/admin.guard.js';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

class RecuperarTitularFacturacionDto extends createZodDto(recuperarTitularFacturacionSchema) {}

@ApiTags('admin')
@Autenticado()
@UseGuards(OperadorPlanesGuard)
@Controller('admin')
export class FacturacionAdminController {
  constructor(private readonly titulares: TitularFacturacionService) {}

  @Post('recuperar-titular-facturacion')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  recuperar(@Body() entrada: RecuperarTitularFacturacionDto, @Req() peticion: Request) {
    return this.titulares.recuperar(entrada, datosAuditoria(peticion));
  }
}
