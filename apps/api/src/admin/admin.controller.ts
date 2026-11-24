import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import type { Request } from 'express';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { OperadorPlanesGuard } from './admin.guard.js';
import { AdminCambiarPlanDto, AdminCambiarPlanRespuestaDto } from './admin.dto.js';
import { AdminService } from './admin.service.js';
import { datosAuditoria } from '../common/bitacora.service.js';

@ApiTags('admin')
@Autenticado()
@UseGuards(OperadorPlanesGuard)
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
