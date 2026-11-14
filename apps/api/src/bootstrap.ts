import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { versionBuild } from './version-build.js';
import { AppModule, WorkerModule } from './app.module.js';
import { configurarHttp } from './common/configurar-http.js';

export async function crearApi() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  // pino JSON en stdout: la revisión del build queda visible en el arranque.
  process.stdout.write(
    `${JSON.stringify({ level: 30, servicio: 'nucleo-api', msg: 'API compilada con esta revisión.', revision: versionBuild().revision })}\n`,
  );
  configurarHttp(app);
  app.enableShutdownHooks();
  return app;
}

export async function crearWorker() {
  const worker = await NestFactory.createApplicationContext(WorkerModule, {
    logger: false,
    abortOnError: false,
  });
  worker.useLogger(worker.get(Logger));
  worker.enableShutdownHooks();
  return worker;
}
