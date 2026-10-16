import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import type { EntornoApi } from '../config/entorno.js';

const origenesCapacitor = new Set(['https://localhost', 'capacitor://localhost']);

export function configurarHttp(app: NestExpressApplication): void {
  const entorno = app.get(ConfigService<EntornoApi, true>);
  const desarrollo = entorno.get('NODE_ENV', { infer: true }) === 'development';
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
    ) => callback(null, origen === undefined || origenesCapacitor.has(origen)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-App-Version',
      'X-Client',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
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
