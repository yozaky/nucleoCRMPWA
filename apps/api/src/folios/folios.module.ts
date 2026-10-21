import { Module } from '@nestjs/common';
import { FoliosService } from './folios.service.js';
@Module({ providers: [FoliosService], exports: [FoliosService] })
export class FoliosModule {}
