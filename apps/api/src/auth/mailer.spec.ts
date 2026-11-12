import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { SendMailOptions } from 'nodemailer';
import { validarEntorno, type EntornoApi } from '../config/entorno.js';
import { DIRECTORIO_CORREOS, LocalMailer, SmtpMailer } from './mailer.js';

class SmtpDePrueba extends SmtpMailer {
  readonly mensajes: SendMailOptions[] = [];

  protected override async entregar(mensaje: SendMailOptions): Promise<{ messageId?: string }> {
    this.mensajes.push(mensaje);
    return { messageId: 'id-sintetico' };
  }
}

function smtpDePrueba(): SmtpDePrueba {
  return new SmtpDePrueba(
    new ConfigService<EntornoApi, true>(
      validarEntorno({
        SMTP_URL: 'smtp://usuario:secreto@smtp.example.invalid:587',
        MAIL_FROM: 'noreply@example.invalid',
      }),
    ),
  );
}

describe('correo local de desarrollo', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('guarda el contenido en tmp y solo registra un identificador sin datos personales', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const mailer = new LocalMailer(
      new ConfigService<EntornoApi, true>(validarEntorno({ NODE_ENV: 'test' })),
    );
    const correo = {
      destinatario: 'persona-sintetica@example.invalid',
      asunto: 'Verifica tu correo',
      texto: 'Enlace de prueba: https://app.example.invalid/verificar#token-sintetico',
    };
    const { id } = await mailer.enviar(correo);
    const ruta = resolve(DIRECTORIO_CORREOS, `${id}.json`);
    try {
      expect(JSON.parse(await readFile(ruta, 'utf8'))).toEqual(correo);
      expect(log).toHaveBeenCalledWith({
        mensaje: 'Correo de desarrollo guardado en tmp/correos.',
        id,
      });
      expect(JSON.stringify(log.mock.calls)).not.toContain(correo.destinatario);
      expect(JSON.stringify(log.mock.calls)).not.toContain('token-sintetico');
    } finally {
      await unlink(ruta);
    }
  });

  it('impide usar el adaptador local en producción y rechaza cabeceras inyectadas', async () => {
    const entrada = {
      destinatario: 'persona@example.invalid',
      asunto: 'Prueba',
      texto: 'Contenido sintético',
    };
    const prod = new LocalMailer(
      new ConfigService<EntornoApi, true>(
        validarEntorno({
          NODE_ENV: 'production',
          SMTP_URL: 'smtp://usuario:secreto@smtp.example.invalid:587',
          MAIL_FROM: 'noreply@example.invalid',
        }),
      ),
    );
    await expect(prod.enviar(entrada)).rejects.toThrow('no está habilitado en producción');
    const local = new LocalMailer(new ConfigService<EntornoApi, true>(validarEntorno({})));
    await expect(
      local.enviar({ ...entrada, asunto: 'Asunto\r\nBcc: otra@example.invalid' }),
    ).rejects.toThrow();
  });
});

describe('correo por SMTP', () => {
  it('entrega con remitente configurado y contenido exacto', async () => {
    const mailer = smtpDePrueba();
    const correo = {
      destinatario: 'persona-sintetica@example.invalid',
      asunto: 'Verifica tu correo',
      texto: 'Enlace de prueba: https://app.example.invalid/verificar#token-sintetico',
    };
    const { id } = await mailer.enviar(correo);
    expect(id).toBe('id-sintetico');
    expect(mailer.mensajes).toEqual([
      {
        from: 'noreply@example.invalid',
        to: correo.destinatario,
        subject: correo.asunto,
        text: correo.texto,
      },
    ]);
  });

  it('rechaza construir el adaptador sin las variables completas y propaga fallos de envío', async () => {
    expect(() => new SmtpMailer(new ConfigService<EntornoApi, true>(validarEntorno({})))).toThrow(
      'Falta la configuración SMTP_URL o MAIL_FROM',
    );
    class SmtpQueFalla extends SmtpMailer {
      protected override async entregar(): Promise<{ messageId?: string }> {
        throw new Error('autenticación rechazada por el servidor de correo');
      }
    }
    const falla = new SmtpQueFalla(
      new ConfigService<EntornoApi, true>(
        validarEntorno({
          SMTP_URL: 'smtp://usuario:secreto@smtp.example.invalid:587',
          MAIL_FROM: 'noreply@example.invalid',
        }),
      ),
    );
    await expect(
      falla.enviar({
        destinatario: 'persona-sintetica@example.invalid',
        asunto: 'Invitación',
        texto: 'Contenido sintético',
      }),
    ).rejects.toThrow('autenticación rechazada');
  });
});
