import { Body, Controller, Get, Header, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiBody, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createZodDto, ZodResponse, ZodValidationPipe } from 'nestjs-zod';
import type { Request } from 'express';
import type { z } from 'zod';
import {
  aceptarTitularSchema,
  autorizarFacturacionSchema,
  cambioPlanFacturacionSchema,
  confirmarFacturacionSchema,
  designarTitularSchema,
  enlaceCheckoutSchema,
  enlacePortalStripeSchema,
  estadoFacturacionSchema,
  estadoCambioPlanSchema,
  idSchema,
  ofertasFacturacionSchema,
  prepararCambioPlanSchema,
  programarCambioPlanSchema,
  retoFacturacionSchema,
  solicitarCodigoFacturacionSchema,
  titularFacturacionSchema,
  type AccionFacturacion,
  type AutorizarFacturacion,
  type ConfirmacionFacturacion,
  type PrepararCambioPlan,
  type ProgramarCambioPlan,
} from 'shared';
import { Autenticado, Publico } from '../auth/jwt-auth.guard.js';
import { SESION_TOKEN_ID, type PeticionConSesion } from '../common/tenant-context.js';
import { TransaccionLenta } from '../common/transaccion-lenta.decorator.js';
import { CambioPlanService } from './cambio-plan.service.js';
import { ConfirmacionFacturacionService } from './confirmacion-facturacion.service.js';
import { FacturacionService } from './facturacion.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

const ConfirmarDto = createZodDto(confirmarFacturacionSchema);
const AutorizarDto = createZodDto(autorizarFacturacionSchema);
const PrepararCambioDto = createZodDto(prepararCambioPlanSchema);
const DesignarTitularDto = createZodDto(designarTitularSchema);
const AceptarTitularDto = createZodDto(aceptarTitularSchema);
const SolicitarCodigoDto = createZodDto(solicitarCodigoFacturacionSchema);
Object.defineProperty(ConfirmarDto, 'name', { value: 'ConfirmarPagoDto' });
Object.defineProperty(AutorizarDto, 'name', { value: 'AutorizarPagoDto' });
Object.defineProperty(PrepararCambioDto, 'name', { value: 'PrepararCambioPlanDto' });
Object.defineProperty(DesignarTitularDto, 'name', { value: 'DesignarTitularDto' });
Object.defineProperty(AceptarTitularDto, 'name', { value: 'AceptarTitularDto' });
Object.defineProperty(SolicitarCodigoDto, 'name', { value: 'SolicitarCodigoFacturacionDto' });
class EstadoDto extends createZodDto(estadoFacturacionSchema) {}
class OfertasDto extends createZodDto(ofertasFacturacionSchema) {}
class CambioPlanDto extends createZodDto(cambioPlanFacturacionSchema) {}
class ProgramarCambioDto extends createZodDto(programarCambioPlanSchema) {}
class EstadoCambioDto extends createZodDto(estadoCambioPlanSchema) {}
class EnlaceDto extends createZodDto(enlaceCheckoutSchema) {}
class PortalDto extends createZodDto(enlacePortalStripeSchema) {}
class TitularDto extends createZodDto(titularFacturacionSchema) {}
class RetoDto extends createZodDto(retoFacturacionSchema) {}

@ApiTags('facturación')
@Autenticado()
@Controller('empresa/suscripcion/pago')
export class FacturacionController {
  constructor(
    private readonly facturacion: FacturacionService,
    private readonly titulares: TitularFacturacionService,
    private readonly confirmacion: ConfirmacionFacturacionService,
    private readonly cambioPlan: CambioPlanService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EstadoDto, status: 200 })
  estado(
    @Headers('x-client') cliente: string | undefined,
    @Query('confirmacion') confirmacion: string | undefined,
    @Query('catalogo') catalogo: string | undefined,
    @Query('mostrar_modo') mostrarModo: string | undefined,
  ) {
    return this.facturacion.estado(
      cliente,
      confirmacion === 'correo',
      catalogo === 'true',
      mostrarModo === 'true',
    );
  }

  @Get('ofertas')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: OfertasDto, status: 200 })
  ofertas(@Headers('x-client') cliente: string | undefined) {
    return this.facturacion.listarOfertas(cliente);
  }

  @Get('cambio-programado')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EstadoCambioDto, status: 200 })
  estadoCambio(@Headers('x-client') cliente: string | undefined) {
    return this.cambioPlan.estado(cliente);
  }

  @Post('preparar-cambio')
  @ApiBody({ type: PrepararCambioDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CambioPlanDto, status: 200 })
  prepararCambio(
    @Body(new ZodValidationPipe(PrepararCambioDto)) entrada: PrepararCambioPlan,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.cambioPlan.preparar(entrada, idSchema.parse(peticion[SESION_TOKEN_ID]), cliente);
  }

  @Post('programar-cambio')
  @ApiBody({ type: ProgramarCambioDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @TransaccionLenta(35_000)
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: CambioPlanDto, status: 200 })
  programarCambio(
    @Body(new ZodValidationPipe(ProgramarCambioDto)) entrada: ProgramarCambioPlan,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.cambioPlan.programar(
      entrada.cambio_id,
      idSchema.parse(peticion[SESION_TOKEN_ID]),
      cliente,
    );
  }

  @Post('confirmacion-correo')
  @ApiBody({ type: SolicitarCodigoDto })
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ZodResponse({ type: RetoDto, status: 200 })
  enviarCodigo(
    @Body(new ZodValidationPipe(SolicitarCodigoDto)) entrada: AccionFacturacion,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.confirmacion.enviar(entrada, idSchema.parse(peticion[SESION_TOKEN_ID]), cliente);
  }

  @Get('titular')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: TitularDto, status: 200 })
  titular(@Headers('x-client') cliente: string | undefined) {
    return this.titulares.estado(cliente);
  }

  @Post('titular/designar')
  @ApiBody({ type: DesignarTitularDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  designar(
    @Body(new ZodValidationPipe(DesignarTitularDto)) entrada: z.infer<typeof designarTitularSchema>,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.titulares.designar(
      entrada.titular_id,
      entrada,
      idSchema.parse(peticion[SESION_TOKEN_ID]),
      cliente,
    );
  }

  @Post('titular/aceptar')
  @ApiBody({ type: AceptarTitularDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  aceptar(
    @Body(new ZodValidationPipe(AceptarTitularDto)) entrada: z.infer<typeof aceptarTitularSchema>,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.titulares.aceptar(
      entrada.propuesta_id,
      entrada,
      idSchema.parse(peticion[SESION_TOKEN_ID]),
      cliente,
    );
  }

  @Post('autorizar')
  @ApiBody({ type: AutorizarDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  autorizar(
    @Body(new ZodValidationPipe(AutorizarDto)) entrada: AutorizarFacturacion,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.facturacion.autorizar(idSchema.parse(peticion[SESION_TOKEN_ID]), entrada, cliente);
  }

  @Post('checkout')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: EnlaceDto, status: 200 })
  checkout(@Req() peticion: PeticionConSesion, @Headers('x-client') cliente: string | undefined) {
    return this.facturacion.checkout(idSchema.parse(peticion[SESION_TOKEN_ID]), cliente);
  }

  @Post('cancelar-renovacion')
  @TransaccionLenta(35_000)
  @ApiBody({ type: ConfirmarDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(204)
  cancelar(
    @Body(new ZodValidationPipe(ConfirmarDto)) entrada: ConfirmacionFacturacion,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.facturacion.cancelarRenovacion(
      idSchema.parse(peticion[SESION_TOKEN_ID]),
      entrada,
      cliente,
    );
  }

  @Post('portal')
  @ApiBody({ type: ConfirmarDto })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @TransaccionLenta(30_000)
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: PortalDto, status: 200 })
  portal(
    @Body(new ZodValidationPipe(ConfirmarDto)) entrada: ConfirmacionFacturacion,
    @Req() peticion: PeticionConSesion,
    @Headers('x-client') cliente: string | undefined,
  ) {
    return this.facturacion.portal(idSchema.parse(peticion[SESION_TOKEN_ID]), entrada, cliente);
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
