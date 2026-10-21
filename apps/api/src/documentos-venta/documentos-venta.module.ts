import { Module } from '@nestjs/common';
import { PartidasVentaService } from './partidas-venta.service.js';
@Module({ providers: [PartidasVentaService], exports: [PartidasVentaService] })
export class DocumentosVentaModule {}
