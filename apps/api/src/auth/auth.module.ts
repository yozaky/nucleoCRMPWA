import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller.js';
import { LocalMailer, Mailer, SmtpMailer } from './mailer.js';
import { RegistroService } from './registro.service.js';
import { AccessTokenService, PasswordService } from './seguridad.js';
import { SesionesService } from './sesiones.service.js';
import { RecuperacionService } from './recuperacion.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { MeController } from './me.controller.js';
import { TenantGuard } from './tenant.guard.js';
import { AutorizacionService } from './autorizacion.service.js';
import { PermisosGuard } from './permisos.guard.js';
import { GoogleAuthService, GoogleTokenVerifier } from './google-auth.service.js';
import type { EntornoApi } from '../config/entorno.js';
import { PlanesModule } from '../planes/planes.module.js';

@Module({
  imports: [PlanesModule],
  controllers: [AuthController, MeController],
  providers: [
    JwtAuthGuard,
    TenantGuard,
    AutorizacionService,
    PermisosGuard,
    RecuperacionService,
    SesionesService,
    RegistroService,
    GoogleAuthService,
    GoogleTokenVerifier,
    PasswordService,
    AccessTokenService,
    {
      provide: Mailer,
      useFactory: (entorno: ConfigService<EntornoApi, true>) =>
        entorno.get('SMTP_URL', { infer: true })
          ? new SmtpMailer(entorno)
          : new LocalMailer(entorno),
      inject: [ConfigService],
    },
  ],
  exports: [
    Mailer,
    RegistroService,
    GoogleAuthService,
    GoogleTokenVerifier,
    AccessTokenService,
    PasswordService,
    JwtAuthGuard,
    TenantGuard,
    AutorizacionService,
    PermisosGuard,
  ],
})
export class AuthModule {}
