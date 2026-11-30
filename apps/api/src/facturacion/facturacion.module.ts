import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { BandejaStripeService } from './bandeja-stripe.service.js';
import { ConfirmacionFacturacionService } from './confirmacion-facturacion.service.js';
import { FacturacionController, StripeWebhooksController } from './facturacion.controller.js';
import { FacturacionService } from './facturacion.service.js';
import { StripeService } from './stripe.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [FacturacionController, StripeWebhooksController],
  providers: [
    FacturacionService,
    StripeService,
    BandejaStripeService,
    TitularFacturacionService,
    ConfirmacionFacturacionService,
  ],
  exports: [FacturacionService, StripeService],
})
export class FacturacionModule {}
