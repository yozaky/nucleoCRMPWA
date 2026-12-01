import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { correoSchema } from '../packages/shared/dist/index.js';
import { cargarEntornoLocal, ErrorConfiguracionLocal, validarUrlLocal } from './db-local.mjs';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const ayuda = `Uso: pnpm db:seed:demo --correo cuenta@example.test [--crear-cuenta]

Agrega Suministros Horizonte (demo) a la cuenta indicada en nucleo_dev.
Usa --crear-cuenta para dar de alta una cuenta @example.test con una clave generada.
`;

async function main() {
  const { values } = parseArgs({
    options: {
      correo: { type: 'string' },
      'crear-cuenta': { type: 'boolean', default: false },
      ayuda: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.ayuda || values.help) {
    console.log(ayuda);
    return;
  }
  const correo = correoSchema.safeParse(values.correo);
  if (!correo.success) throw new ErrorConfiguracionLocal('Indica un correo válido con --correo.');
  if (values['crear-cuenta'] && !correo.data.endsWith('@example.test')) {
    throw new ErrorConfiguracionLocal('La opción --crear-cuenta requiere un correo @example.test.');
  }
  console.log(`Correo destinatario: ${correo.data}`);
  console.log('Base local: nucleo_dev');
  const entorno = await cargarEntornoLocal();
  const url = validarUrlLocal(entorno.DATABASE_URL, 'nucleo_app', 'nucleo_dev');

  // Arranca el contexto sin leer proveedores externos del archivo .env.
  process.env.NODE_ENV = 'test';
  delete process.env.DATABASE_URL;
  if (entorno.STORAGE_DIR) process.env.STORAGE_DIR = entorno.STORAGE_DIR;

  const { NestFactory } = requireApi('@nestjs/core');
  const { ConfigService } = requireApi('@nestjs/config');
  const { AppModule } = requireApi('./dist/app.module.js');
  /** @type {typeof import('../apps/api/src/demo/demo-contexto.js')} */
  const { ErrorDemo } = requireApi('./dist/demo/demo-contexto.js');
  /** @type {typeof import('../apps/api/src/demo/sembrar-demo.js')} */
  const { sembrarDemo } = requireApi('./dist/demo/sembrar-demo.js');
  /** @type {typeof import('../apps/api/src/common/problem-details.filter.js')} */
  const { ProblemException } = requireApi('./dist/common/problem-details.filter.js');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    app.get(ConfigService).set('DATABASE_URL', url.href);
    const demo = await sembrarDemo(app, correo.data, values['crear-cuenta'] ?? false);
    console.log(`Negocio: ${demo.nombre_comercial} (${demo.id})`);
    console.log(`Artículos con foto agregada: ${demo.fotos}.`);
    console.log(`Cotizaciones vinculadas en Posibles ventas: ${demo.vinculos}.`);
    if (!demo.nueva) {
      console.log(
        demo.ampliada
          ? 'Datos recientes agregados al negocio de demostración.'
          : demo.fotos || demo.vinculos
            ? 'Se actualizó el negocio de demostración.'
            : 'Este correo ya tiene una demostración. Se conservaron sus registros.',
      );
      return;
    }
    console.log('Carga completa. Selecciona el negocio de demostración al entrar a la app.');
    const panel = demo.panel;
    console.log(
      `Resumen al ${panel.fecha_corte} · ventas del mes $${panel.ventas?.mes_actual ?? '0.00'} · saldo pendiente $${panel.cobranza?.pendiente ?? '0.00'} · productos bajo mínimo ${panel.inventario?.bajo_minimo ?? 0}.`,
    );
    if (demo.clave)
      console.log(`Clave de la nueva cuenta local (se muestra una vez): ${demo.clave}`);
  } catch (error) {
    if (error instanceof ErrorDemo) throw new ErrorConfiguracionLocal(error.message);
    if (error instanceof ProblemException)
      throw new ErrorConfiguracionLocal(
        `Núcleo rechazó un registro de la demostración. ${error.detalleConfiable}`,
      );
    throw error;
  } finally {
    await app.close();
  }
}

try {
  await main();
} catch (error) {
  if (error instanceof ErrorConfiguracionLocal) {
    console.error(error.message);
  } else if (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    /^ERR_PARSE_ARGS_/.test(error.code)
  ) {
    console.error(ayuda);
  } else {
    const codigo =
      error instanceof Error && 'code' in error && /^P\d{4}$/.test(String(error.code))
        ? ` (${error.code})`
        : '';
    console.error(
      `No se pudo cargar la demostración${codigo}. Revisa el servicio local, pnpm db:migrate y pnpm db:seed.`,
    );
  }
  process.exitCode = 1;
}
