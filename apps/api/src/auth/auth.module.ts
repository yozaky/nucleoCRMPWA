import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { LocalMailer, Mailer } from './mailer.js';
import { RegistroService } from './registro.service.js';
import { AccessTokenService, PasswordService } from './seguridad.js';
import { SesionesService } from './sesiones.service.js';
import { RecuperacionService } from './recuperacion.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { MeController } from './me.controller.js';
import { TenantGuard } from './tenant.guard.js';
import { AutorizacionService } from './autorizacion.service.js';
import { PermisosGuard } from './permisos.guard.js';

@Module({
  controllers: [AuthController, MeController],
  providers: [
    JwtAuthGuard,
    TenantGuard,
    AutorizacionService,
    PermisosGuard,
    RecuperacionService,
    SesionesService,
    RegistroService,
    PasswordService,
    AccessTokenService,
    { provide: Mailer, useClass: LocalMailer },
  ],
  exports: [
    Mailer,
    RegistroService,
    AccessTokenService,
    PasswordService,
    JwtAuthGuard,
    TenantGuard,
    AutorizacionService,
    PermisosGuard,
  ],
})
export class AuthModule {}
