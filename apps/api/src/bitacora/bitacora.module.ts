import { Module } from '@nestjs/common';
import { BitacoraController } from './bitacora.controller.js';

@Module({ controllers: [BitacoraController] })
export class BitacoraModule {}
