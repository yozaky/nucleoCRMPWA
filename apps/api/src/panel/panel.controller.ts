import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { panelResumenSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { PanelService } from './panel.service.js';
class PanelResumenDto extends createZodDto(panelResumenSchema) {}
@ApiTags('panel')
@Permisos('panel.ver')
@RequiereCapacidad('panel')
@Controller('panel')
export class PanelController {
  constructor(private readonly panel: PanelService) {}
  @Get('resumen')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: PanelResumenDto, status: 200 })
  resumen() {
    return this.panel.resumen();
  }
}
