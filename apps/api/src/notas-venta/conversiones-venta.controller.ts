import { Body, Controller, Header, Param, Post, Req } from '@nestjs/common';
import { ApiBody, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse, ZodValidationPipe } from 'nestjs-zod';
import type { Request } from 'express';
import { z } from 'zod';
import {
  idSchema,
  cotizacionConversionEntradaSchema,
  cotizacionConversionRespuestaSchema,
  origenNotaEntradaSchema,
  notaVentaDetalleSchema,
} from 'shared';
import { Permisos } from '../auth/permisos.guard.js';
import { RequiereCapacidad } from '../planes/capacidad.guard.js';
import { datosAuditoria } from '../common/bitacora.service.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { NotasVentaService } from './notas-venta.service.js';
class ConversionIdDto extends createZodDto(z.strictObject({ id: idSchema })) {}
// Esquema de unión: no se puede subclasear; se renombra para el esquema OpenAPI.
const ConversionCotizacionDto = createZodDto(cotizacionConversionEntradaSchema);
Object.defineProperty(ConversionCotizacionDto, 'name', { value: 'ConversionCotizacionDto' });
type ConversionCotizacionEntrada = z.infer<typeof cotizacionConversionEntradaSchema>;
// Esquema de unión: no se puede subclasear; se renombra para el esquema OpenAPI.
const ConversionCotizacionRespuestaDto = createZodDto(cotizacionConversionRespuestaSchema);
Object.defineProperty(ConversionCotizacionRespuestaDto, 'name', {
  value: 'ConversionCotizacionRespuestaDto',
});
class OrigenNotaDto extends createZodDto(origenNotaEntradaSchema) {}
class NotaDto extends createZodDto(notaVentaDetalleSchema) {}
@ApiTags('ventas')
@Controller()
@Permisos('ventas.ver', 'clientes.ver', 'ventas.cotizar')
@RequiereCapacidad('ventas')
export class ConversionesVentaController {
  constructor(
    private readonly pedidos: PedidosService,
    private readonly notas: NotasVentaService,
  ) {}
  @Post('cotizaciones/:id/convertir')
  @ApiBody({ type: ConversionCotizacionDto })
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: ConversionCotizacionRespuestaDto, status: 201 })
  cotizacion(
    @Param() p: ConversionIdDto,
    @Body(new ZodValidationPipe(ConversionCotizacionDto)) e: ConversionCotizacionEntrada,
    @Req() r: Request,
  ) {
    return e.destino === 'pedido'
      ? this.pedidos.desdeCotizacion(p.id, e, datosAuditoria(r))
      : this.notas.desdeCotizacion(
          p.id,
          { version: e.version, condicion_pago: e.condicion_pago, almacen_id: e.almacen_id },
          datosAuditoria(r),
        );
  }
  @Post('pedidos/:id/convertir-a-nota')
  @Permisos('ventas.emitir')
  @Header('Cache-Control', 'no-store')
  @ZodResponse({ type: NotaDto, status: 201 })
  pedido(@Param() p: ConversionIdDto, @Body() e: OrigenNotaDto, @Req() r: Request) {
    return this.notas.desdePedido(p.id, e, datosAuditoria(r));
  }
}
