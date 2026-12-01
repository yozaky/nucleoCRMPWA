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
  // pino JSON en stdout para identificar el artefacto al arrancar.
  process.stdout.write(
    `${JSON.stringify({ level: 30, servicio: 'nucleo-api', msg: 'Compilación de la API.', ...versionBuild() })}\n`,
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
