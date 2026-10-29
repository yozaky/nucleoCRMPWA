import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
import { RolSistemaGuard, RolSistemaInterceptor } from './admin.guard.js';

@Module({
  imports: [AuthModule, PlanesModule],
  controllers: [AdminController],
  providers: [AdminService, RolSistemaGuard, RolSistemaInterceptor],
  exports: [AdminService, RolSistemaGuard, RolSistemaInterceptor],
})
export class AdminModule {}
