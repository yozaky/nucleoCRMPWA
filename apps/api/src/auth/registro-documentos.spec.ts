import { ConfigService } from '@nestjs/config';
import type { EntornoApi } from '../config/entorno.js';
import { validarEntorno } from '../config/entorno.js';
import { PrismaService } from '../common/prisma.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { Mailer } from './mailer.js';
import { PasswordService } from './seguridad.js';
import { RegistroService } from './registro.service.js';

function servicio(entorno: Record<string, string>) {
  const avisos = [
    { tipo: 'integral', contenido: 'Aviso integral borrador sintético.' },
    { tipo: 'simplificado', contenido: 'Aviso simplificado borrador sintético.' },
  ];
  const prisma = {
    cliente: {
      avisoPrivacidadVersion: { findMany: async () => avisos },
    },
  } as unknown as PrismaService;
  return new RegistroService(
    prisma,
    {} as PasswordService,
    {} as Mailer,
    new ConfigService<EntornoApi, true>(
      validarEntorno({ JWT_ACCESS_SECRET: 'ab'.repeat(32), ...entorno }),
    ),
    {} as BitacoraService,
  );
}

describe('documentos de registro por entorno', () => {
  it('en producción sin la decisión explícita se rechaza el registro con borrador', async () => {
    const servicioProduccion = servicio({
      NODE_ENV: 'production',
      SMTP_URL: 'smtps://demo:clave@smtp.ejemplo.mx:465',
      MAIL_FROM: 'demo@ejemplo.mx',
    });
    await expect(servicioProduccion.documentos()).rejects.toThrow('DOCUMENTOS_BORRADOR=1');
  });

  it('con DOCUMENTOS_BORRADOR=1 la producción entrega los documentos marcados como borrador', async () => {
    const demo = servicio({
      NODE_ENV: 'production',
      DOCUMENTOS_BORRADOR: '1',
      SMTP_URL: 'smtps://demo:clave@smtp.ejemplo.mx:465',
      MAIL_FROM: 'demo@ejemplo.mx',
    });
    const documentos = await demo.documentos();
    expect(documentos).toMatchObject({
      borrador: true,
      aviso_privacidad: {
        integral: 'Aviso integral borrador sintético.',
        simplificado: 'Aviso simplificado borrador sintético.',
      },
    });
    expect(documentos.terminos.contenido).toContain('BORRADOR: requiere revisión de un abogado');
  });

  it('en desarrollo los documentos entregan sin decisión adicional', async () => {
    const desarrollo = servicio({ NODE_ENV: 'development' });
    await expect(desarrollo.documentos()).resolves.toMatchObject({ borrador: true });
  });

  it.each(['true', '2', 'sí'])('rechaza un valor de DOCUMENTOS_BORRADOR ajeno: %p', (valor) => {
    expect(() =>
      validarEntorno({
        JWT_ACCESS_SECRET: 'ab'.repeat(32),
        NODE_ENV: 'production',
        DOCUMENTOS_BORRADOR: valor,
        SMTP_URL: 'smtps://demo:clave@smtp.ejemplo.mx:465',
        MAIL_FROM: 'demo@ejemplo.mx',
      }),
    ).toThrow();
  });

  it('DOCUMENTOS_BORRADOR=0 mantiene la decisión en falso', () => {
    const valores = validarEntorno({
      JWT_ACCESS_SECRET: 'ab'.repeat(32),
      NODE_ENV: 'production',
      DOCUMENTOS_BORRADOR: '0',
      SMTP_URL: 'smtps://demo:clave@smtp.ejemplo.mx:465',
      MAIL_FROM: 'demo@ejemplo.mx',
    });
    expect(valores.DOCUMENTOS_BORRADOR).toBe(false);
  });

  it('sin la variable la decisión queda en falso y el entorno valida', () => {
    const valores = validarEntorno({
      JWT_ACCESS_SECRET: 'ab'.repeat(32),
      NODE_ENV: 'production',
      SMTP_URL: 'smtps://demo:clave@smtp.ejemplo.mx:465',
      MAIL_FROM: 'demo@ejemplo.mx',
    });
    expect(valores.DOCUMENTOS_BORRADOR).toBe(false);
  });
});
