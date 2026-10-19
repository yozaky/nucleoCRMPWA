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
  contactosConsultaSchema,
  contactoCrearEntradaSchema,
  contactoActualizarEntradaSchema,
  contactoEliminarEntradaSchema,
  contactoRespuestaSchema,
  contactosListaRespuestaSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { Auditar } from '../common/bitacora.interceptor.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { ContactosService } from './contactos.service.js';

class ContactosConsultaDto extends createZodDto(contactosConsultaSchema) {}
class ContactoClienteIdDto extends createZodDto(z.strictObject({ cliente_id: idSchema })) {}
class ContactoIdDto extends createZodDto(z.strictObject({ cliente_id: idSchema, id: idSchema })) {}
class ContactoRespuestaDto extends createZodDto(contactoRespuestaSchema) {}
class ContactosListaDto extends createZodDto(contactosListaRespuestaSchema) {}
class ContactoCrearDto extends createZodDto(contactoCrearEntradaSchema) {}
class ContactoActualizarDto extends createZodDto(contactoActualizarEntradaSchema) {}
class ContactoEliminarDto extends createZodDto(contactoEliminarEntradaSchema) {}

@ApiTags('clientes')
@Permisos('clientes.ver')
@RequiereCapacidad('crm')
@Controller('clientes/:cliente_id/contactos')
export class ContactosController {
  constructor(private readonly contactos: ContactosService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ContactosListaDto, status: 200 })
  listar(@Param() padre: ContactoClienteIdDto, @Query() consulta: ContactosConsultaDto) {
    return this.contactos.listar(padre.cliente_id, consulta);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ContactoRespuestaDto, status: 200 })
  consultar(@Param() parametros: ContactoIdDto) {
    return this.contactos.consultar(parametros.cliente_id, parametros.id);
  }

  @Post()
  @Permisos('clientes.editar')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ContactoRespuestaDto, status: 201 })
  crear(
    @Param() padre: ContactoClienteIdDto,
    @Body() entrada: ContactoCrearDto,
    @Req() peticion: Request,
  ) {
    return this.contactos.crear(padre.cliente_id, entrada, datosAuditoria(peticion));
  }

  @Patch(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'actualizar', entidad_tipo: 'contacto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ContactoRespuestaDto, status: 200 })
  actualizar(@Param() parametros: ContactoIdDto, @Body() entrada: ContactoActualizarDto) {
    return this.contactos.actualizar(parametros.cliente_id, parametros.id, entrada);
  }

  @Delete(':id')
  @Permisos('clientes.editar')
  @Auditar({ accion: 'eliminar', entidad_tipo: 'contacto', parametro_id: 'id' })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ContactoRespuestaDto, status: 200 })
  eliminar(@Param() parametros: ContactoIdDto, @Body() entrada: ContactoEliminarDto) {
    return this.contactos.eliminar(parametros.cliente_id, parametros.id, entrada.version);
  }
}
