import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'node:path';
import { validarEntorno } from './config/entorno.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      skipProcessEnv: true,
      ignoreEnvFile: process.env['NODE_ENV'] === 'production' || process.env['NODE_ENV'] === 'test',
      envFilePath: resolve(__dirname, '../../../.env'),
      validate: validarEntorno,
    }),
  ],
})
class CoreModule {}

@Module({ imports: [CoreModule], controllers: [HealthController] })
export class AppModule {}

@Module({ imports: [CoreModule] })
export class WorkerModule {}
