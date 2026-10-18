import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from '../app.module.js';
import { ArchivosModule } from './archivos.module.js';
import { LimpiezaArchivosService } from './limpieza-archivos.service.js';

@Module({ imports: [WorkerModule, ArchivosModule], providers: [LimpiezaArchivosService] })
class MantenimientoModule {}

async function iniciar(): Promise<void> {
  const argumentos = process.argv.slice(2);
  if (argumentos.length > 1 || (argumentos[0] !== undefined && argumentos[0] !== '--aplicar')) {
    throw new Error('Usa archivos:limpiar [--aplicar].');
  }
  const contexto = await NestFactory.createApplicationContext(MantenimientoModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const resumen = await contexto
      .get(LimpiezaArchivosService)
      .ejecutar(argumentos[0] === '--aplicar');
    process.stdout.write(
      `${JSON.stringify({ simulacion: argumentos.length === 0, ...resumen })}\n`,
    );
  } finally {
    await contexto.close();
  }
}

void iniciar().catch(() => {
  process.stderr.write(
    'No se pudo completar la limpieza de archivos. Revisa la configuración y vuelve a intentarlo.\n',
  );
  process.exitCode = 1;
});
