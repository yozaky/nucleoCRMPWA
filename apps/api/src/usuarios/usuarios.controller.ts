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

class ConsultaDto extends createZodDto(usuariosConsultaSchema) {}
class IdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
class ActualizarDto extends createZodDto(usuarioMembresiaActualizarEntradaSchema) {}
class ListaDto extends createZodDto(usuariosListaRespuestaSchema) {}
class MembresiaDto extends createZodDto(usuarioMembresiaRespuestaSchema) {}

@ApiTags('usuarios')
@Permisos('usuarios.administrar')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  @Auditar({ accion: 'consultar', entidad_tipo: 'membresia' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ListaDto, status: 200 })
  listar(@Query() consulta: ConsultaDto) {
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
  @ZodResponse({ type: MembresiaDto, status: 200 })
  actualizar(@Param() parametros: IdDto, @Body() entrada: ActualizarDto) {
    return this.usuarios.actualizar(parametros.id, entrada);
  }
}
