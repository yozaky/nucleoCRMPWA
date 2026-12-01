import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { correoSchema } from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { conexionAplicacionSchema } from '../config/entorno.js';
import { ErrorDemo } from './demo-contexto.js';
import { sembrarDemoProduccion } from './sembrar-demo.js';

const uso = 'Uso: node /app/dist/demo/cargar-produccion.js --correo cuenta@example.test';

async function cargar() {
  const { values } = parseArgs({
    options: {
      correo: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(uso);
    return;
  }
  const correo = correoSchema.safeParse(values.correo);
  if (!correo.success) throw new ErrorDemo('Indica un correo válido con --correo.');
  if (process.env.NODE_ENV !== 'production') {
    throw new ErrorDemo('Ejecuta este comando desde el contenedor de la API de producción.');
  }
  const conexion = conexionAplicacionSchema.safeParse(process.env.DATABASE_URL);
  if (!conexion.success) throw new ErrorDemo('Revisa DATABASE_URL de la API y el rol nucleo_app.');
  if (!['/nucleo_prod', '/postgres'].includes(new URL(conexion.data).pathname)) {
    throw new ErrorDemo('DATABASE_URL debe señalar nucleo_prod o la base postgres de Supabase.');
  }

  console.log(`Correo destinatario: ${correo.data}`);
  const { AppModule } = await import('../app.module.js');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const demo = await sembrarDemoProduccion(app, correo.data);
    console.log(`Negocio: ${demo.nombre_comercial} (${demo.id})`);
    console.log(`Artículos con foto agregada: ${demo.fotos}.`);
    console.log(`Cotizaciones vinculadas en Posibles ventas: ${demo.vinculos}.`);
    console.log(
      demo.nueva
        ? 'Carga completa. Abre el negocio de demostración desde el selector de negocios.'
        : demo.ampliada
          ? 'Datos recientes agregados al negocio de demostración.'
          : demo.fotos || demo.vinculos
            ? 'Se actualizó el negocio de demostración.'
            : 'Este correo ya tiene una demostración. Se conservaron sus registros.',
    );
  } finally {
    await app.close();
  }
}

void cargar().catch((error: unknown) => {
  if (error instanceof ErrorDemo) {
    console.error(error.message);
  } else if (error instanceof ProblemException) {
    console.error(`Núcleo rechazó un registro de demostración. ${error.detalleConfiable}`);
  } else if (
    error instanceof Error &&
    'code' in error &&
    /^ERR_PARSE_ARGS_/.test(String(error.code))
  ) {
    console.error(uso);
  } else {
    const codigo =
      error instanceof Error && 'code' in error && /^P\d{4}$/.test(String(error.code))
        ? ` (${error.code})`
        : '';
    console.error(
      `No se pudo cargar la demostración${codigo}. Revisa la configuración y las migraciones de la API.`,
    );
  }
  process.exitCode = 1;
});
