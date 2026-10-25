import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { recordatoriosCobroConsultaSchema, recordatoriosCobroListaSchema } from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { RecordatoriosConsultaService } from './recordatorios-consulta.service.js';
class RecordatoriosConsultaDto extends createZodDto(recordatoriosCobroConsultaSchema) {}
class RecordatoriosListaDto extends createZodDto(recordatoriosCobroListaSchema) {}
@ApiTags('cobranza')
@Permisos('cobranza.ver', 'clientes.ver')
@RequiereCapacidad('ventas')
@Controller('recordatorios-cobro')
export class RecordatoriosController {
  constructor(private readonly recordatorios: RecordatoriosConsultaService) {}
  @Get()
  @ApiOperation({
    summary: 'Consultar los recordatorios autorizados del día',
    description:
      'Fecha de la empresa por omisión. Cursor por UUID, hasta 50. Omite clientes sin contacto vigente y notas sin deuda. El mensaje usa saldo y plantilla actuales; solo entrega enlace a quien puede cobrar. No envía mensajes.',
  })
  @Header('Cache-Control', 'private, no-store')
  @ZodResponse({ type: RecordatoriosListaDto, status: 200 })
  listar(@Query() q: RecordatoriosConsultaDto) {
    return this.recordatorios.listar(q);
  }
}
