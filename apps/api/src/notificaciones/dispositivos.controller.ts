import { Body, Controller, Delete, Get, Header, Param, Post, Req } from '@nestjs/common';
import { ApiBody, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse, ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import {
  idSchema,
  dispositivoRegistrarSchema,
  dispositivoPublicoSchema,
  pushRegistrarSchema,
  pushEstadoSchema,
  type PushRegistrar,
} from 'shared';
import { Autenticado } from '../auth/jwt-auth.guard.js';
import { SESION_TOKEN_ID, type PeticionConSesion } from '../common/tenant-context.js';
import { DispositivosService } from './dispositivos.service.js';
class DispositivoIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class RegistroDto extends createZodDto(dispositivoRegistrarSchema) {}
class DispositivoDto extends createZodDto(dispositivoPublicoSchema) {}
// Esquema de unión: no se puede subclasear; se renombra para el esquema OpenAPI.
const PushDto = createZodDto(pushRegistrarSchema);
Object.defineProperty(PushDto, 'name', { value: 'PushDto' });
class EstadoDto extends createZodDto(pushEstadoSchema) {}
@ApiTags('dispositivos')
@Autenticado()
@Controller('dispositivos')
export class DispositivosController {
  constructor(private readonly dispositivos: DispositivosService) {}
  @Post()
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: DispositivoDto, status: 201 })
  registrar(@Body() e: RegistroDto, @Req() r: PeticionConSesion) {
    return this.dispositivos.registrar(e, r[SESION_TOKEN_ID]);
  }
  @Get(':id/push')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: EstadoDto, status: 200 })
  estado(@Param() p: DispositivoIdDto) {
    return this.dispositivos.estado(p.id);
  }
  @Post(':id/push')
  @ApiBody({ type: PushDto })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: EstadoDto, status: 201 })
  activar(@Param() p: DispositivoIdDto, @Body(new ZodValidationPipe(PushDto)) e: PushRegistrar) {
    return this.dispositivos.activar(p.id, e);
  }
  @Delete(':id')
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: EstadoDto, status: 200 })
  retirar(@Param() p: DispositivoIdDto) {
    return this.dispositivos.retirar(p.id);
  }
}
