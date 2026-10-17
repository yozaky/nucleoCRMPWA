import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { UsuariosController } from './usuarios.controller.js';
import { UsuariosService } from './usuarios.service.js';
import { InvitacionesService } from './invitaciones.service.js';
import { InvitacionesController, AceptarInvitacionController } from './invitaciones.controller.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [UsuariosController, InvitacionesController, AceptarInvitacionController],
  providers: [UsuariosService, InvitacionesService],
})
export class UsuariosModule {}
