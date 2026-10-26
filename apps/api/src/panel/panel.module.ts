import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PlanesModule } from '../planes/planes.module.js';
import { PanelController } from './panel.controller.js';
import { PanelService } from './panel.service.js';
import { PanelCache } from './panel-cache.js';
@Module({
  imports: [AuthModule, PlanesModule],
  providers: [PanelService, PanelCache],
  controllers: [PanelController],
})
export class PanelModule {}
