import { writeSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { correoSchema } from 'shared';
import { ProblemException } from '../common/problem-details.filter.js';
import { crearClientePrisma } from '../common/prisma.js';
import { conexionAplicacionSchema, validarEntorno } from '../config/entorno.js';
import {
  ErrorDemo,
  ETAPA_TURNO_DEMO,
  TIEMPO_CARGA_PRODUCCION_MS,
  type ConteoDemo,
} from './demo-contexto.js';
import { sembrarDemoProduccion, verificarDemoProduccion } from './sembrar-demo.js';

const uso =
  'Uso: node /app/dist/demo/cargar-produccion.js --correo cuenta@example.test [--diagnostico]';
let etapa = 'Validando los argumentos';
let porcentaje: number | undefined;
let conteo: ConteoDemo | undefined;

function mensajeAvance(): string {
  const detalle = conteo ? ` (${conteo.procesados} de ${conteo.total} pasos)` : '';
  if (porcentaje === undefined) return `${etapa}.`;
  if (porcentaje === 100) return `100 % completado. ${etapa}.`;
  return `${porcentaje} % de avance estimado. ${etapa}${detalle}.`;
}

function informar(mensaje: string, avance?: number, pasos?: ConteoDemo): void {
  const cambio = mensaje !== etapa;
  etapa = mensaje;
  porcentaje = avance;
  conteo = pasos;
  if (cambio) console.log(mensajeAvance());
}

async function cargar() {
  const { values } = parseArgs({
    options: {
      correo: { type: 'string' },
      diagnostico: { type: 'boolean' },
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

  try {
    validarEntorno(process.env);
  } catch (error) {
    if (error instanceof Error) throw new ErrorDemo(error.message);
    throw error;
  }

  const tiempoMaximo = values.diagnostico ? 30_000 : TIEMPO_CARGA_PRODUCCION_MS + 60_000;
  const limite = setTimeout(() => {
    writeSync(2, `Se agotó el tiempo de espera. Última etapa: ${etapa}.\n`);
    process.exit(1);
  }, tiempoMaximo);
  const inicio = performance.now();
  const seguimiento = values.diagnostico
    ? undefined
    : setInterval(() => {
        const segundos = Math.floor((performance.now() - inicio) / 1000);
        const minutos = Math.floor(segundos / 60);
        console.log(`Tiempo transcurrido ${minutos} min ${segundos % 60} s. ${mensajeAvance()}`);
      }, 15_000);
  try {
    const cliente = crearClientePrisma(conexion.data, 25_000);
    try {
      if (values.diagnostico) {
        informar('Verificando la conexión a PostgreSQL y la cuenta');
        await verificarDemoProduccion(cliente, correo.data);
        console.log('Conexión, rol, RLS, migración de la demo y cuenta verificada.');
        return;
      }

      informar('Iniciando los servicios de Núcleo', 0);
      const { AppModule } = await import('../app.module.js');
      const app = await NestFactory.createApplicationContext(AppModule, {
        logger: false,
        abortOnError: false,
      });
      try {
        informar('Conectando con PostgreSQL y revisando la migración de la demo', 1);
        const demo = await sembrarDemoProduccion(app, cliente, correo.data, informar);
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
        informar('Cerrando los servicios de Núcleo');
      } finally {
        await app.close();
      }
    } finally {
      await cliente.$disconnect();
    }
  } finally {
    clearInterval(seguimiento);
    clearTimeout(limite);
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
        ? String(error.code)
        : '';
    const estadoSql =
      error instanceof Error &&
      'meta' in error &&
      typeof error.meta === 'object' &&
      error.meta &&
      'code' in error.meta
        ? error.meta.code
        : undefined;
    console.error(`Falló el comando${codigo ? ` (${codigo})` : ''}. Última etapa: ${etapa}.`);
    if (estadoSql === '57014' && etapa === ETAPA_TURNO_DEMO) {
      console.error(
        'Se agotó la espera de turno. Si hay otra carga para esta cuenta, espera a que termine y vuelve a intentar.',
      );
    } else if (codigo === 'P2028') {
      console.error(
        'PostgreSQL no pudo completar la transacción en el tiempo previsto. Ejecuta --diagnostico desde el contenedor de la API.',
      );
    } else {
      console.error('Revisa DATABASE_URL y las migraciones desde el contenedor de la API.');
    }
  }
  process.exitCode = 1;
});
