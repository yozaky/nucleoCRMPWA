import { Body, Controller, Header, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import { RolSistema } from './admin.guard.js';
import { AdminCambiarPlanDto, AdminCambiarPlanRespuestaDto } from './admin.dto.js';
import { AdminService } from './admin.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';

@ApiTags('admin')
@RolSistema()
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Post('cambiar-plan')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: AdminCambiarPlanRespuestaDto, status: 200 })
  cambiarPlan(@Body() body: AdminCambiarPlanDto, @Req() req: Request) {
    return this.admin.cambiarPlan(body, datosAuditoria(req));
  }
}
