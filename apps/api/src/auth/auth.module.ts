import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { LocalMailer, Mailer } from './mailer.js';
import { RegistroService } from './registro.service.js';
import { AccessTokenService, PasswordService } from './seguridad.js';

@Module({
  controllers: [AuthController],
  providers: [
    RegistroService,
    PasswordService,
    AccessTokenService,
    { provide: Mailer, useClass: LocalMailer },
  ],
  exports: [AccessTokenService, PasswordService],
})
export class AuthModule {}
