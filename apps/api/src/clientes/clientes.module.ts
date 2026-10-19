import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { ClientesController } from './clientes.controller.js';
import { ClientesService } from './clientes.service.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [ClientesController],
  providers: [ClienteReglasService, ClientesService],
  exports: [ClienteReglasService],
})
export class ClientesModule {}
