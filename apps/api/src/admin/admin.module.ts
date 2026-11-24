import { Module } from '@nestjs/common';
import { PlanesModule } from '../planes/planes.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { OperadorPlanesGuard } from './admin.guard.js';

@Module({
  imports: [PlanesModule],
  controllers: [AdminController],
  providers: [AdminService, OperadorPlanesGuard],
})
export class AdminModule {}
