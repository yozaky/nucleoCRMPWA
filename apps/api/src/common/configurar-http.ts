import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import type { Express } from 'express';
import type { EntornoApi } from '../config/entorno.js';

const origenesCapacitor = new Set(['https://localhost', 'capacitor://localhost']);

export function configurarHttp(app: NestExpressApplication): void {
  const entorno = app.get(ConfigService<EntornoApi, true>);
  const desarrollo = entorno.get('NODE_ENV', { infer: true }) === 'development';
  if (entorno.get('NODE_ENV', { infer: true }) === 'production') {
    // Detrás de cloudflared (túnel de Cloudflare) hay un solo salto de proxy: así el
    // throttler y el registro leen la IP del cliente y no la del túnel local.
    (app.getHttpAdapter().getInstance() as Express).set('trust proxy', 1);
  }
  app.setGlobalPrefix('api/v1');
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          scriptSrc: ["'self'"],
          // Swagger necesita estilos en línea; sus scripts siguen siendo del mismo origen.
          styleSrc: desarrollo ? ["'self'", "'unsafe-inline'"] : ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      },
      strictTransportSecurity:
        entorno.get('NODE_ENV', { infer: true }) === 'production'
          ? { maxAge: 31_536_000, includeSubDomains: true }
          : false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.enableCors({
    origin: (
      origen: string | undefined,
      callback: (error: Error | null, permitido?: boolean) => void,
    ) =>
      callback(
        null,
        origen === undefined ||
          origenesCapacitor.has(origen) ||
          // El frente desplegado (por ejemplo Cloudflare Pages) llega en APP_ORIGIN.
          origen === entorno.get('APP_ORIGIN', { infer: true }),
      ),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-App-Version',
      'X-Client',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'Retry-After', 'X-Sync-Progreso'],
  });
  app.useBodyParser('raw', {
    limit: '128kb',
    type: (peticion) =>
      peticion.url?.split('?')[0] === '/api/v1/facturacion/webhooks/stripe' &&
      peticion.headers['content-type']?.split(';')[0]?.trim().toLowerCase() === 'application/json',
  });
  app.useBodyParser('json', { limit: '256kb', strict: true });

  if (desarrollo) {
    const opciones = new DocumentBuilder()
      .setTitle('API de Núcleo')
      .setDescription('Clientes, ventas, cobranza e inventario.')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const documento = cleanupOpenApiDoc(SwaggerModule.createDocument(app, opciones));
    SwaggerModule.setup('api/docs', app, documento, {
      customSiteTitle: 'API de Núcleo',
      swaggerOptions: { persistAuthorization: false, validatorUrl: null },
    });
  }
}
