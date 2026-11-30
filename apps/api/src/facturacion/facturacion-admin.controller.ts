import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import {
  conciliarCheckoutSchema,
  consultarReversionesSchema,
  recuperarTitularFacturacionSchema,
  resolverReversionSchema,
  reversionesFacturacionSchema,
} from 'shared';
import { OperadorPlanesGuard } from '../admin/admin.guard.js';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ConciliacionCheckoutService } from './conciliacion-checkout.service.js';
import { RevisionReversionesService } from './revision-reversiones.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

class RecuperarTitularFacturacionDto extends createZodDto(recuperarTitularFacturacionSchema) {}
class ConciliarCheckoutDto extends createZodDto(conciliarCheckoutSchema) {}
class ConsultarReversionesDto extends createZodDto(consultarReversionesSchema) {}
class ResolverReversionDto extends createZodDto(resolverReversionSchema) {}
class ReversionesRespuestaDto extends createZodDto(reversionesFacturacionSchema) {}

@ApiTags('admin')
@Autenticado()
@UseGuards(OperadorPlanesGuard)
@Controller('admin')
export class FacturacionAdminController {
  constructor(
    private readonly titulares: TitularFacturacionService,
    private readonly conciliacion: ConciliacionCheckoutService,
    private readonly revisiones: RevisionReversionesService,
  ) {}

  @Post('recuperar-titular-facturacion')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  recuperar(@Body() entrada: RecuperarTitularFacturacionDto, @Req() peticion: Request) {
    return this.titulares.recuperar(entrada, datosAuditoria(peticion));
  }

  @Post('conciliar-checkout-sin-cobro')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  conciliar(@Body() entrada: ConciliarCheckoutDto, @Req() peticion: Request) {
    return this.conciliacion.cerrar(entrada, datosAuditoria(peticion));
  }

  @Get('reversiones-facturacion')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ReversionesRespuestaDto, status: 200 })
  reversiones(@Query() entrada: ConsultarReversionesDto) {
    return this.revisiones.listar(entrada);
  }

  @Post('resolver-reversion-facturacion')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  resolver(@Body() entrada: ResolverReversionDto, @Req() peticion: Request) {
    return this.revisiones.resolver(entrada, datosAuditoria(peticion));
  }
}
