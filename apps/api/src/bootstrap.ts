import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule, WorkerModule } from './app.module.js';

export async function crearApi() {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  return app;
}

export async function crearWorker() {
  const worker = await NestFactory.createApplicationContext(WorkerModule, {
    logger: false,
    abortOnError: false,
  });
  worker.enableShutdownHooks();
  return worker;
}
