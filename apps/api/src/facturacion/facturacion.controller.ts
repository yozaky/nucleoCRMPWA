import { Body, Controller, Get, Header, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import {
  aceptarTitularSchema,
  confirmarFacturacionSchema,
  designarTitularSchema,
  enlaceCheckoutSchema,
  estadoFacturacionSchema,
  idSchema,
  titularFacturacionSchema,
} from 'shared';
import { Autenticado, Publico } from '../auth/jwt-auth.guard.js';
import { SESION_TOKEN_ID, type PeticionConSesion } from '../common/tenant-context.js';
import { FacturacionService } from './facturacion.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

class ConfirmarDto extends createZodDto(confirmarFacturacionSchema) {}
class EstadoDto extends createZodDto(estadoFacturacionSchema) {}
class EnlaceDto extends createZodDto(enlaceCheckoutSchema) {}
class TitularDto extends createZodDto(titularFacturacionSchema) {}
class DesignarTitularDto extends createZodDto(designarTitularSchema) {}
class AceptarTitularDto extends createZodDto(aceptarTitularSchema) {}

@ApiTags('facturación')
@Autenticado()
@Controller('empresa/suscripcion/pago')
export class FacturacionController {
  constructor(
    private readonly facturacion: FacturacionService,
    private readonly titulares: TitularFacturacionService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EstadoDto, status: 200 })
  estado(@Headers('x-client') cliente: string | undefined) {
    return this.facturacion.estado(cliente);
  }

  @Get('titular')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TitularDto, status: 200 })
  titular(@Headers('x-client') cliente: string | undefined) {
    return this.titulares.estado(cliente);
  }

  @Post('titular/designar')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  designar(@Body() entrada: DesignarTitularDto, @Headers('x-client') cliente: string | undefined) {
    return this.titulares.designar(entrada.titular_id, entrada.password, cliente);
  }

  @Post('titular/aceptar')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  aceptar(@Body() entrada: AceptarTitularDto, @Headers('x-client') cliente: string | undefined) {
    return this.titulares.aceptar(entrada.propuesta_id, entrada.password, cliente);
  }

  @Post('autorizar')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  autorizar(
    @Body() entrada: ConfirmarDto,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.facturacion.autorizar(
      idSchema.parse(peticion[SESION_TOKEN_ID]),
      entrada.password,
      cliente,
    );
  }

  @Post('checkout')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EnlaceDto, status: 200 })
  checkout(@Req() peticion: PeticionConSesion, @Headers('x-client') cliente: string | undefined) {
    return this.facturacion.checkout(idSchema.parse(peticion[SESION_TOKEN_ID]), cliente);
  }

  @Post('cancelar-renovacion')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  cancelar(@Body() entrada: ConfirmarDto, @Headers('x-client') cliente: string | undefined) {
    return this.facturacion.cancelarRenovacion(entrada.password, cliente);
  }
}

@ApiTags('facturación')
@Publico()
@Controller('facturacion/webhooks/stripe')
export class StripeWebhooksController {
  constructor(private readonly facturacion: FacturacionService) {}

  @Post()
  @Throttle({ default: { limit: 1200, ttl: 60_000 } })
  @HttpCode(204)
  evento(@Req() peticion: Request, @Headers('stripe-signature') firma: string | undefined) {
    return this.facturacion.evento(peticion.body as unknown, firma);
  }
}
