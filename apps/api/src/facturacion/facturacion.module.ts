import { Module } from '@nestjs/common';
import { OperadorPlanesGuard } from '../admin/admin.guard.js';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { BandejaStripeService } from './bandeja-stripe.service.js';
import { CambioPlanService } from './cambio-plan.service.js';
import { ConciliacionCheckoutService } from './conciliacion-checkout.service.js';
import { ConfirmacionFacturacionService } from './confirmacion-facturacion.service.js';
import { FacturacionAdminController } from './facturacion-admin.controller.js';
import { FacturacionController, StripeWebhooksController } from './facturacion.controller.js';
import { FacturacionService } from './facturacion.service.js';
import { OfertasFacturacionService } from './ofertas-facturacion.service.js';
import { RevisionReversionesService } from './revision-reversiones.service.js';
import { StripeService } from './stripe.service.js';
import { TitularFacturacionService } from './titular-facturacion.service.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [FacturacionController, StripeWebhooksController, FacturacionAdminController],
  providers: [
    FacturacionService,
    StripeService,
    BandejaStripeService,
    CambioPlanService,
    TitularFacturacionService,
    ConfirmacionFacturacionService,
    ConciliacionCheckoutService,
    RevisionReversionesService,
    OfertasFacturacionService,
    OperadorPlanesGuard,
  ],
  exports: [FacturacionService, StripeService],
})
export class FacturacionModule {}
