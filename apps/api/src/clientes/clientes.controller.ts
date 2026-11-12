import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import {
  idSchema,
  clienteCrearSchema,
  clienteActualizarEntradaSchema,
  clienteEliminarSchema,
  clienteRespuestaSchema,
  clientesConsultaSchema,
  clientesListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ClientesService } from './clientes.service.js';

class ClientesConsultaDto extends createZodDto(clientesConsultaSchema) {}
class ClienteIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
// TypeScript no permite extender una clase cuyo constructor devuelve una unión.
// Esquema de unión: no se puede subclasear; se renombra para el esquema OpenAPI.
const ClienteRespuestaDto = createZodDto(clienteRespuestaSchema);
Object.defineProperty(ClienteRespuestaDto, 'name', { value: 'ClienteRespuestaDto' });
Object.defineProperty(ClienteRespuestaDto, 'name', { value: 'ClienteRespuestaDto' });
class ClientesListaDto extends createZodDto(clientesListaRespuestaSchema) {}
class ClienteCrearDto extends createZodDto(clienteCrearSchema) {}
class ClienteActualizarDto extends createZodDto(clienteActualizarEntradaSchema) {}
class ClienteEliminarDto extends createZodDto(clienteEliminarSchema) {}

@ApiTags('clientes')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClientesListaDto, status: 200 })
  listar(@Query() consulta: ClientesConsultaDto) {
    return this.clientes.listar(consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteRespuestaDto, status: 200 })
  consultar(@Param() parametros: ClienteIdDto) {
    return this.clientes.consultar(parametros.id);
  }

  @Post()
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteRespuestaDto, status: 201 })
  crear(@Body() entrada: ClienteCrearDto, @Req() peticion: Request) {
    return this.clientes.crear(entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'cliente', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteRespuestaDto, status: 200 })
  actualizar(@Param() parametros: ClienteIdDto, @Body() entrada: ClienteActualizarDto) {
    return this.clientes.actualizar(parametros.id, entrada);
  }

  @Delete(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'cliente', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ClienteRespuestaDto, status: 200 })
  eliminar(@Param() parametros: ClienteIdDto, @Body() entrada: ClienteEliminarDto) {
    return this.clientes.eliminar(parametros.id, entrada.version);
  }
}
