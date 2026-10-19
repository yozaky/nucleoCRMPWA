import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { ClienteReglasService } from './cliente-reglas.service.js';
import { ClientesController } from './clientes.controller.js';
import { ClientesService } from './clientes.service.js';
import { ClienteRelacionesService } from './cliente-relaciones.service.js';
import { ContactosController } from './contactos.controller.js';
import { ContactosService } from './contactos.service.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [ClientesController, ContactosController],
  providers: [ClienteReglasService, ClientesService, ClienteRelacionesService, ContactosService],
  exports: [ClienteReglasService],
})
export class ClientesModule {}
