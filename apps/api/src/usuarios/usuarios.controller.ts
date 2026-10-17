import { Body, Controller, Get, Header, Param, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  idSchema,
  usuariosConsultaSchema,
  usuariosListaRespuestaSchema,
  usuarioMembresiaActualizarEntradaSchema,
  usuarioMembresiaRespuestaSchema,
} from 'shared';
import { z } from 'zod';
import { Permisos } from '../auth/permisos.guard.js';
import { UsuariosService } from './usuarios.service.js';
import { Auditar } from '../common/bitacora.interceptor.js';

class UsuariosConsultaDto extends createZodDto(usuariosConsultaSchema) {}
class UsuarioIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class UsuarioActualizarDto extends createZodDto(usuarioMembresiaActualizarEntradaSchema) {}
class UsuariosListaDto extends createZodDto(usuariosListaRespuestaSchema) {}
class UsuarioMembresiaDto extends createZodDto(usuarioMembresiaRespuestaSchema) {}

@ApiTags('usuarios')
@Permisos('usuarios.administrar')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  @Auditar({ accion: 'consultar', entidad_tipo: 'membresia' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: UsuariosListaDto, status: 200 })
  listar(@Query() consulta: UsuariosConsultaDto) {
    return this.usuarios.listar(consulta);
  }

  @Patch(':id')
  @Auditar({
    accion: 'actualizar',
    entidad_tipo: 'membresia',
    parametro_id: 'id',
    estado_membresia: true,
  })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: UsuarioMembresiaDto, status: 200 })
  actualizar(@Param() parametros: UsuarioIdDto, @Body() entrada: UsuarioActualizarDto) {
    return this.usuarios.actualizar(parametros.id, entrada);
  }
}
