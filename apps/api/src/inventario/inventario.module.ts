import { Module } from '@nestjs/common';
import { InventarioService } from './inventario.service.js';

@Module({ providers: [InventarioService], exports: [InventarioService] })
export class InventarioModule {}
