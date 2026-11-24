import { Body, Controller, Get, Header, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import {
  confirmarFacturacionSchema,
  enlaceCheckoutSchema,
  estadoFacturacionSchema,
  idSchema,
} from 'shared';
import { Autenticado, Publico } from '../auth/jwt-auth.guard.js';
import { SESION_TOKEN_ID, type PeticionConSesion } from '../common/tenant-context.js';
import { FacturacionService } from './facturacion.service.js';

class ConfirmarDto extends createZodDto(confirmarFacturacionSchema) {}
class EstadoDto extends createZodDto(estadoFacturacionSchema) {}
class EnlaceDto extends createZodDto(enlaceCheckoutSchema) {}

@ApiTags('facturación')
@Autenticado()
@Controller('empresa/suscripcion/pago')
export class FacturacionController {
  constructor(private readonly facturacion: FacturacionService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EstadoDto, status: 200 })
  estado(@Headers('x-client') cliente: string | undefined) {
    return this.facturacion.estado(cliente);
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
